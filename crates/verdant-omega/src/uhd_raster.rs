//! Sharded `N`-worker Textured `4x4` PBR Atlas `16x16` Tile Rasterizer & 64-Tri Meshlet Culler (`VE-84`).

#![forbid(unsafe_code)]

use verdant_tensor::TensorComputeError;

use crate::pool::OmegaWorkerPool;
use crate::wire::{checked_frame_header, err_ext, err_spec, STATUS_OK, WIRE_MAGIC_VOMR};

/// Wire op: sharded textured `4x4` PBR atlas tile band `[y_start..y_end)`.
pub const OP_UHD_TILE_BAND: u32 = 7;
/// Wire op: 64-triangle meshlet frustum + backface normal-cone + SSE culling batch.
pub const OP_MESHLET_CULL: u32 = 8;

/// Screen-space triangle with Q8.8 UVs and `4x4` PBR atlas material slot (`0..15`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AtlasTriangle {
    /// Vertex 0 `(x, y, z)` in screen pixels / depth units.
    pub p0: [i32; 3],
    /// Vertex 1 `(x, y, z)`.
    pub p1: [i32; 3],
    /// Vertex 2 `(x, y, z)`.
    pub p2: [i32; 3],
    /// Vertex 0 `(u, v)` texel coordinates (`0..15`).
    pub uv0: [i32; 2],
    /// Vertex 1 `(u, v)`.
    pub uv1: [i32; 2],
    /// Vertex 2 `(u, v)`.
    pub uv2: [i32; 2],
    /// Material tile slot (`0..15`) in the `4x4` PBR texture atlas.
    pub material_slot: u32,
}

/// 64-triangle meshlet culling descriptor (bounding sphere + normal cone + SSE).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MeshletCullEntry {
    /// Cluster bounding-sphere center `(cx, cy, cz)`.
    pub center: [i32; 3],
    /// Cluster bounding-sphere radius.
    pub radius: i32,
    /// Outward normal-cone dot product in Q8 (`< -200` culled as backface).
    pub cone_dot_q8: i32,
    /// Projected screen-space error in Q8 pixels.
    pub sse_q8: i32,
}

/// Rendered full-frame RGBA8 buffer assembled in canonical band order across `OmegaWorkerPool`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct UhdAtlasFrame {
    /// Width in pixels (multiple of 16).
    pub width: u32,
    /// Height in pixels (multiple of 16).
    pub height: u32,
    /// Total `16x16` tiles shaded across all parallel worker bands.
    pub tiles_shaded: u32,
    /// Full-frame row-major `RGBA8` pixels (`width * height * 4` bytes).
    pub rgba8: Vec<u8>,
}

/// Renders `(width, height)` by sharding `16`-row tile bands concurrently across all `W` workers in `pool`.
///
/// Reassembles bands in canonical `y_start` order so `W = 1` and `W = N` produce bit-exact RGBA8 frames.
pub fn render_uhd_atlas_parallel(
    pool: &OmegaWorkerPool,
    width: u32,
    height: u32,
    tris: &[AtlasTriangle],
) -> Result<UhdAtlasFrame, TensorComputeError> {
    if width == 0 || height == 0 || !width.is_multiple_of(16) || !height.is_multiple_of(16) {
        return Err(err_ext("uhd_dimensions_must_be_multiple_of_16"));
    }
    let tile_rows = (height / 16) as usize;
    let w_cnt = pool.worker_count().min(tile_rows).max(1);
    let mut bands = Vec::with_capacity(w_cnt);
    for idx in 0..w_cnt {
        let tr0 = (idx * tile_rows) / w_cnt;
        let tr1 = ((idx + 1) * tile_rows) / w_cnt;
        if tr0 < tr1 {
            bands.push(((tr0 * 16) as u32, (tr1 * 16) as u32));
        }
    }
    let band_outputs = pool.execute_sharded(&bands, |worker, _idx, &(y0, y1)| {
        let (hdr, plen) = checked_frame_header(
            WIRE_MAGIC_VOMR,
            OP_UHD_TILE_BAND,
            20,
            &[("triangles", tris.len(), 64)],
        )?;
        let mut payload = Vec::with_capacity(plen);
        payload.extend_from_slice(&width.to_le_bytes());
        payload.extend_from_slice(&height.to_le_bytes());
        payload.extend_from_slice(&y0.to_le_bytes());
        payload.extend_from_slice(&y1.to_le_bytes());
        payload.extend_from_slice(&(tris.len() as u32).to_le_bytes());
        for t in tris {
            for v in [
                t.p0[0], t.p0[1], t.p0[2], t.p1[0], t.p1[1], t.p1[2], t.p2[0], t.p2[1], t.p2[2],
                t.uv0[0], t.uv0[1], t.uv1[0], t.uv1[1], t.uv2[0], t.uv2[1],
            ] {
                payload.extend_from_slice(&v.to_le_bytes());
            }
            payload.extend_from_slice(&t.material_slot.to_le_bytes());
        }
        let (status, body) = worker.round_trip(WIRE_MAGIC_VOMR, &hdr, &payload)?;
        let expected_px = (width as usize) * ((y1 - y0) as usize) * 4;
        if status != STATUS_OK || body.len() != 12 + expected_px {
            return Err(err_spec("Omega UHD tile-band worker failed"));
        }
        let tiles = u32::from_le_bytes([body[0], body[1], body[2], body[3]]);
        Ok((tiles, body[12..].to_vec()))
    })?;

    let mut rgba8 = Vec::with_capacity((width as usize) * (height as usize) * 4);
    let mut tiles_shaded = 0_u32;
    for (t, pixels) in band_outputs {
        tiles_shaded = tiles_shaded.saturating_add(t);
        rgba8.extend_from_slice(&pixels);
    }
    Ok(UhdAtlasFrame {
        width,
        height,
        tiles_shaded,
        rgba8,
    })
}

/// Culls 64-triangle meshlet batches in parallel across `pool`.
pub fn cull_meshlets_parallel(
    pool: &OmegaWorkerPool,
    meshlets: &[MeshletCullEntry],
    sse_min_q8: i32,
) -> Result<(u32, Vec<u32>), TensorComputeError> {
    if meshlets.is_empty() {
        return Ok((0, Vec::new()));
    }
    let w_cnt = pool.worker_count().min(meshlets.len()).max(1);
    let chunk_sz = meshlets.len().div_ceil(w_cnt);
    let chunks: Vec<&[MeshletCullEntry]> = meshlets.chunks(chunk_sz).collect();
    let parts = pool.execute_sharded(&chunks, |worker, _idx, slice| {
        let (hdr, plen) = checked_frame_header(
            WIRE_MAGIC_VOMR,
            OP_MESHLET_CULL,
            8,
            &[("meshlets", slice.len(), 24)],
        )?;
        let mut payload = Vec::with_capacity(plen);
        payload.extend_from_slice(&(slice.len() as u32).to_le_bytes());
        payload.extend_from_slice(&sse_min_q8.to_le_bytes());
        for m in *slice {
            for v in [
                m.center[0],
                m.center[1],
                m.center[2],
                m.radius,
                m.cone_dot_q8,
                m.sse_q8,
            ] {
                payload.extend_from_slice(&v.to_le_bytes());
            }
        }
        let (status, body) = worker.round_trip(WIRE_MAGIC_VOMR, &hdr, &payload)?;
        if status != STATUS_OK || body.len() != 8 + slice.len() * 4 {
            return Err(err_spec("Omega meshlet cull worker failed"));
        }
        let vis = u32::from_le_bytes([body[4], body[5], body[6], body[7]]);
        let mut flags = Vec::with_capacity(slice.len());
        for i in 0..slice.len() {
            let off = 8 + i * 4;
            flags.push(u32::from_le_bytes([
                body[off],
                body[off + 1],
                body[off + 2],
                body[off + 3],
            ]));
        }
        Ok((vis, flags))
    })?;
    let mut total_vis = 0_u32;
    let mut all_flags = Vec::with_capacity(meshlets.len());
    for (v, f) in parts {
        total_vis = total_vis.saturating_add(v);
        all_flags.extend_from_slice(&f);
    }
    Ok((total_vis, all_flags))
}
