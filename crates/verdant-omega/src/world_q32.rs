//! Sharded `N`-worker `Q32.32` Fixed-Point Parallel XPBD Islands, Swept CCD & `WattCBF` (`VE-86`).

#![forbid(unsafe_code)]

use verdant_tensor::TensorComputeError;

use crate::pool::OmegaWorkerPool;
use crate::wire::{checked_frame_header, err_spec, STATUS_OK, WIRE_MAGIC_VOMW};

/// Wire op: step one disjoint XPBD physics island (`Q16.16` deterministic).
pub const OP_XPBD_ISLAND: u32 = 30;
/// Wire op: swept capsule/camera CCD against `SolidBoundary (0)` vs `FluidVolume (1)`.
pub const OP_SWEPT_CCD: u32 = 31;
/// Wire op: `WattCBF` thermal power guard (`cpu_mw + gpu_mw < 80,000 mW`).
pub const OP_WATT_CBF: u32 = 32;
/// Worker refusal status: thermal budget `>= 80,000 mW` refused.
pub const STATUS_WATT_EXCEEDED: u32 = 81;

/// Single swept-capsule / camera boundary query (`Q16.16` fixed-point).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SweptCcdQuery {
    /// Starting Z coordinate (`Q16.16`).
    pub start_z_q16: i32,
    /// Desired target Z coordinate (`Q16.16`).
    pub target_z_q16: i32,
    /// Boundary plane Z coordinate (`Q16.16`).
    pub wall_z_q16: i32,
    /// Capsule or camera near-sphere radius (`Q16.16`).
    pub radius_q16: i32,
    /// Physical role (`0` = SolidBoundary, `1` = FluidVolume).
    pub role: u32,
}

/// Evaluates swept CCD queries concurrently across `pool` (`SolidBoundary` stops, `FluidVolume` passes).
pub fn eval_swept_ccd_parallel(
    pool: &OmegaWorkerPool,
    queries: &[SweptCcdQuery],
) -> Result<Vec<i32>, TensorComputeError> {
    if queries.is_empty() {
        return Ok(Vec::new());
    }
    let w_cnt = pool.worker_count().min(queries.len()).max(1);
    let csz = queries.len().div_ceil(w_cnt);
    let chunks: Vec<&[SweptCcdQuery]> = queries.chunks(csz).collect();
    let parts = pool.execute_sharded(&chunks, |worker, _idx, slice| {
        let (hdr, plen) = checked_frame_header(
            WIRE_MAGIC_VOMW,
            OP_SWEPT_CCD,
            4,
            &[("ccd_queries", slice.len(), 20)],
        )?;
        let mut req = Vec::with_capacity(plen);
        req.extend_from_slice(&(slice.len() as u32).to_le_bytes());
        for q in *slice {
            req.extend_from_slice(&q.start_z_q16.to_le_bytes());
            req.extend_from_slice(&q.target_z_q16.to_le_bytes());
            req.extend_from_slice(&q.wall_z_q16.to_le_bytes());
            req.extend_from_slice(&q.radius_q16.to_le_bytes());
            req.extend_from_slice(&q.role.to_le_bytes());
        }
        let (status, body) = worker.round_trip(WIRE_MAGIC_VOMW, &hdr, &req)?;
        if status != STATUS_OK || body.len() != 4 + slice.len() * 4 {
            return Err(err_spec("Omega swept CCD worker failed"));
        }
        let mut out = Vec::with_capacity(slice.len());
        for i in 0..slice.len() {
            let off = 4 + i * 4;
            out.push(i32::from_le_bytes([
                body[off],
                body[off + 1],
                body[off + 2],
                body[off + 3],
            ]));
        }
        Ok(out)
    })?;
    Ok(parts.into_iter().flatten().collect())
}

/// Output `(island_fnv64, body_states)` for one disjoint XPBD island step.
pub type XpbdIslandOutput = (u64, Vec<[i32; 2]>);

/// Steps disjoint XPBD physics islands concurrently across `pool` (`W=1` vs `W=N` bit-exact).
pub fn step_xpbd_islands_parallel(
    pool: &OmegaWorkerPool,
    islands: &[Vec<[i32; 3]>],
    dt_q16: i32,
    grav_q16: i32,
) -> Result<Vec<XpbdIslandOutput>, TensorComputeError> {
    pool.execute_sharded(islands, |worker, _idx, bodies| {
        let (hdr, plen) = checked_frame_header(
            WIRE_MAGIC_VOMW,
            OP_XPBD_ISLAND,
            12,
            &[("bodies", bodies.len(), 12)],
        )?;
        let mut req = Vec::with_capacity(plen);
        req.extend_from_slice(&(bodies.len() as u32).to_le_bytes());
        req.extend_from_slice(&dt_q16.to_le_bytes());
        req.extend_from_slice(&grav_q16.to_le_bytes());
        for b in bodies {
            req.extend_from_slice(&b[0].to_le_bytes());
            req.extend_from_slice(&b[1].to_le_bytes());
            req.extend_from_slice(&b[2].to_le_bytes());
        }
        let (status, body) = worker.round_trip(WIRE_MAGIC_VOMW, &hdr, &req)?;
        if status != STATUS_OK || body.len() != 12 + bodies.len() * 8 {
            return Err(err_spec("Omega XPBD island worker failed"));
        }
        let fnv = u64::from_le_bytes([
            body[4], body[5], body[6], body[7], body[8], body[9], body[10], body[11],
        ]);
        let mut out = Vec::with_capacity(bodies.len());
        for i in 0..bodies.len() {
            let off = 12 + i * 8;
            let py = i32::from_le_bytes([body[off], body[off + 1], body[off + 2], body[off + 3]]);
            let vy =
                i32::from_le_bytes([body[off + 4], body[off + 5], body[off + 6], body[off + 7]]);
            out.push([py, vy]);
        }
        Ok((fnv, out))
    })
}

/// Checks `WattCBF` `< 80,000 mW` thermal ceiling (`STATUS_WATT_EXCEEDED = 81` on overrun).
pub fn check_watt_cbf(
    pool: &OmegaWorkerPool,
    cpu_mw: u32,
    gpu_mw: u32,
) -> Result<u32, TensorComputeError> {
    let items = [(cpu_mw, gpu_mw)];
    let mut res = pool.execute_sharded(&items, |worker, _idx, &(c, g)| {
        let (hdr, _) = checked_frame_header(WIRE_MAGIC_VOMW, OP_WATT_CBF, 8, &[])?;
        let mut req = [0_u8; 8];
        req[0..4].copy_from_slice(&c.to_le_bytes());
        req[4..8].copy_from_slice(&g.to_le_bytes());
        let (status, body) = worker.round_trip(WIRE_MAGIC_VOMW, &hdr, &req)?;
        if status == STATUS_WATT_EXCEEDED {
            return Err(err_spec(
                "WattCBF >= 80,000 mW thermal overrun refused (status=81)",
            ));
        }
        if status != STATUS_OK || body.len() != 4 {
            return Err(err_spec("Omega WattCBF worker failed"));
        }
        Ok(u32::from_le_bytes([body[0], body[1], body[2], body[3]]))
    })?;
    Ok(res.pop().unwrap_or(0))
}
