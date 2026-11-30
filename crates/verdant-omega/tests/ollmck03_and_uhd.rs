//! Live parallel `OLLMCK03` Looped-Core model execution (`ollm-macos`) and 8-worker sharded
//! textured `4x4` PBR atlas + 64-triangle meshlet culling parity tests (`VE-83`, `VE-84`).

use std::path::PathBuf;

use verdant_omega::{
    cull_meshlets_parallel, render_uhd_atlas_parallel, verify_ollmck03_checkpoint, AtlasTriangle,
    MeshletCullEntry, Ollmck03Runner, OmegaWorkerPool,
};

#[test]
fn ollmck03_looped_core_parallel_batch_and_magic_refusals() {
    let ollm_bin = PathBuf::from("/Users/drakestapleton/.local/opt/omega-helix/bin/ollm-macos");
    if !ollm_bin.exists() {
        return;
    }
    let tmp_dir = std::env::temp_dir().join(format!("verdant_ollmck03_{}", std::process::id()));
    std::fs::create_dir_all(&tmp_dir).expect("create temp dir");
    let ckpt = tmp_dir.join("verdant_looped.ck");

    let runner =
        Ollmck03Runner::init_looped_core(&ollm_bin, &ckpt, 256, 16, 16).expect("init OLLMCK03");
    let hdr = runner.header();
    assert_eq!(hdr.vocab_size, 256);
    assert_eq!(hdr.seq_len, 16);
    assert_eq!(hdr.dim, 16);
    assert!(hdr.file_bytes > 144);

    // Parallel 4-droid multi-token batch (n_tok = 8 >= 4 each, zero serial 1-token loop)
    let outs = runner
        .sample_parallel_batch(&[(101, 8), (102, 8), (103, 8), (104, 8)])
        .expect("parallel OLLMCK03 sample batch");
    assert_eq!(outs.len(), 4);
    assert!(outs.iter().all(|b| !b.is_empty()));

    // Refusal 1: n_tok < 4 serial generation refused
    assert!(runner.sample_parallel_batch(&[(101, 1)]).is_err());

    // Refusal 2: non-OLLMCK03 (e.g. TinyStories OLLMCK01) checkpoint magic refused
    let bad_ckpt = tmp_dir.join("tinystories_bad.ck");
    let mut bad_bytes = vec![0_u8; 256];
    bad_bytes[0..8].copy_from_slice(b"OLLMCK01");
    std::fs::write(&bad_ckpt, &bad_bytes).expect("write bad ckpt");
    assert!(verify_ollmck03_checkpoint(&bad_ckpt).is_err());

    let _ = std::fs::remove_dir_all(&tmp_dir);
}

#[test]
fn parallel_8_worker_uhd_atlas_pbr_matches_1_worker_bit_exact_and_culls_meshlets() {
    let uhd_bin =
        PathBuf::from("/Users/drakestapleton/workspace/omega-verdant/om/bin/verdant-uhd-pbr-macos");
    if !uhd_bin.exists() {
        return;
    }
    let tris = vec![
        AtlasTriangle {
            p0: [12, 10, 240],
            p1: [116, 18, 220],
            p2: [64, 118, 200],
            uv0: [0, 0],
            uv1: [15, 0],
            uv2: [8, 15],
            material_slot: 5,
        },
        AtlasTriangle {
            p0: [8, 60, 300],
            p1: [120, 44, 280],
            p2: [96, 122, 260],
            uv0: [0, 0],
            uv1: [15, 4],
            uv2: [12, 15],
            material_slot: 10,
        },
    ];

    let pool_1 = OmegaWorkerPool::spawn(&uhd_bin, 1).expect("spawn W=1 UHD pool");
    let pool_8 = OmegaWorkerPool::spawn(&uhd_bin, 8).expect("spawn W=8 UHD pool");

    let f1 = render_uhd_atlas_parallel(&pool_1, 128, 128, &tris).expect("W=1 UHD render");
    let f8 = render_uhd_atlas_parallel(&pool_8, 128, 128, &tris).expect("W=8 UHD render");
    assert_eq!(f1.tiles_shaded, 64);
    assert_eq!(f1, f8, "W=8 sharded tile bands must match W=1 bit-for-bit");

    // 64 meshlets culled concurrently across 8 workers
    let meshlets: Vec<MeshletCullEntry> = (0..64)
        .map(|i| MeshletCullEntry {
            center: [0, 0, if i % 4 == 0 { -50 } else { 100 }],
            radius: 10,
            cone_dot_q8: if i % 4 == 1 { -220 } else { 128 },
            sse_q8: if i % 4 == 2 { 2 } else { 64 },
        })
        .collect();
    let (vis1, fl1) = cull_meshlets_parallel(&pool_1, &meshlets, 16).expect("W=1 cull");
    let (vis8, fl8) = cull_meshlets_parallel(&pool_8, &meshlets, 16).expect("W=8 cull");
    assert_eq!(vis1, 16);
    assert_eq!(vis1, vis8);
    assert_eq!(fl1, fl8);
}
