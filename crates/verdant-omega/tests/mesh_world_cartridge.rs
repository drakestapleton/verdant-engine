//! Live multi-worker (`W=1` vs `W=8`) integration tests for keyed session auth +
//! `STCH2 4-of-8` Reed-Solomon, `Q32.32` swept CCD + disjoint XPBD islands + `WattCBF`,
//! and parallel `OMEGA-MEMO` counterfactual forking + Futamura zero-data-RAM cartridges.

mod support;

use std::path::Path;

use verdant_omega::{
    check_watt_cbf, emit_zero_ram_cartridge_om, encode_stch2_rs48,
    eval_counterfactual_branches_parallel, eval_swept_ccd_parallel, recover_stch2_rs48,
    session_sign_or_verify, step_xpbd_islands_parallel, OmegaWorkerPool, SweptCcdQuery,
};

#[test]
fn missing_configured_worker_prerequisite_is_refused() {
    let err = support::resolve_from_explicit_dir(
        Path::new("/nonexistent/verdant-omega-worker-dir"),
        "verdant-mesh",
    )
    .expect_err("missing configured worker prerequisite must fail closed");
    assert!(err.contains("verdant-mesh"));
}

#[test]
fn mesh_stch2_4of8_rs_recovery_and_auth_replay_refusals() {
    let mesh_bin = support::resolve_worker_bin("verdant-mesh", "verdant_mesh");
    let pool = OmegaWorkerPool::spawn(&mesh_bin, 1).expect("spawn mesh worker");

    // 1. Keyed session sign + verify + forgery refusal + replay refusal
    let key = [0x1122_3344_5566_7788_u64, 0x99aa_bbcc_ddee_ff00_u64];
    let msg = b"verdant:rollback:journal:frame=42";
    let sig = session_sign_or_verify(&pool, false, 1, 10, key, 0, msg).expect("sign session");
    let ok = session_sign_or_verify(&pool, true, 1, 10, key, sig, msg).expect("verify session");
    assert_eq!(ok, sig);

    // Forged signature (e.g. public-field-only hash without device secret) MUST be refused (status 71)
    assert!(session_sign_or_verify(&pool, true, 1, 11, key, sig ^ 1, msg).is_err());
    // Replayed (epoch=1, nonce=10) MUST be refused (status 77)
    assert!(session_sign_or_verify(&pool, true, 1, 10, key, sig, msg).is_err());

    // 2. STCH2 4-of-8 GF(2^8) Cauchy RS encode + recover from 4 parity-only shards (4,5,6,7)
    let payload: Vec<u8> = (0..256).map(|i| ((i * 41 + 13) % 251) as u8).collect();
    let shards = encode_stch2_rs48(&pool, &payload).expect("encode 8 shards");
    assert_eq!(shards.len(), 8);
    let parity_only = [
        shards[4].clone(),
        shards[5].clone(),
        shards[6].clone(),
        shards[7].clone(),
    ];
    let recovered = recover_stch2_rs48(&pool, &parity_only).expect("recover from 4 parity shards");
    assert_eq!(recovered, payload);

    // 1-bit tamper on shard 4 MUST be refused (status 75)
    let mut tampered = parity_only;
    tampered[0].bytes[0] ^= 1;
    assert!(recover_stch2_rs48(&pool, &tampered).is_err());
}

#[test]
fn world_q32_parallel_8_worker_ccd_xpbd_islands_and_watt_cbf() {
    let world_bin = support::resolve_worker_bin("verdant-world", "verdant_world");
    let pool_1 = OmegaWorkerPool::spawn(&world_bin, 1).expect("W=1 world pool");
    let pool_8 = OmegaWorkerPool::spawn(&world_bin, 8).expect("W=8 world pool");

    // 1. Swept CCD: SolidBoundary (0) stops at wall - rad; FluidVolume (1) passes unobstructed
    let queries: Vec<SweptCcdQuery> = (0..64)
        .map(|i| SweptCcdQuery {
            start_z_q16: 0,
            target_z_q16: 393_216, // 6.0m
            wall_z_q16: 131_072,   // 2.0m
            radius_q16: 32_768,    // 0.5m
            role: (i % 2) as u32,
        })
        .collect();
    let ccd_1 = eval_swept_ccd_parallel(&pool_1, &queries).expect("W=1 CCD");
    let ccd_8 = eval_swept_ccd_parallel(&pool_8, &queries).expect("W=8 CCD");
    assert_eq!(ccd_1, ccd_8);
    assert_eq!(ccd_8[0], 98_304); // Solid stopped at 1.5m
    assert_eq!(ccd_8[1], 393_216); // Fluid passed to 6.0m

    // 2. Disjoint XPBD physics islands stepped concurrently across 8 workers (bit-exact vs W=1)
    let islands: Vec<Vec<[i32; 3]>> = (0..8)
        .map(|isl| {
            (0..16)
                .map(|b| [(isl * 16 + b + 1) * 65_536, 0, 0])
                .collect()
        })
        .collect();
    let x1 = step_xpbd_islands_parallel(&pool_1, &islands, 1092, -642_252).expect("W=1 XPBD");
    let x8 = step_xpbd_islands_parallel(&pool_8, &islands, 1092, -642_252).expect("W=8 XPBD");
    assert_eq!(x1, x8);

    // 3. WattCBF < 80,000 mW safety gate
    assert_eq!(
        check_watt_cbf(&pool_8, 35_000, 38_000).expect("73W ok"),
        73_000
    );
    assert!(check_watt_cbf(&pool_8, 45_000, 45_000).is_err());
}

#[test]
fn cartridge_parallel_8_worker_memo_fork_and_zero_ram_pe() {
    let cart_bin = support::resolve_worker_bin("verdant-cartridge", "verdant_cartridge");
    let pool_1 = OmegaWorkerPool::spawn(&cart_bin, 1).expect("W=1 cartridge pool");
    let pool_8 = OmegaWorkerPool::spawn(&cart_bin, 8).expect("W=8 cartridge pool");

    // 8 parallel counterfactual timeline branches evaluated simultaneously
    let branches: Vec<(u32, u32, u32, u32)> = (0..8).map(|b| (64, 7, b, b * 3)).collect();
    let o1 = eval_counterfactual_branches_parallel(&pool_1, &branches).expect("W=1 fork");
    let o8 = eval_counterfactual_branches_parallel(&pool_8, &branches).expect("W=8 fork");
    assert_eq!(o1, o8);
    assert!(o8
        .iter()
        .all(|b| b.memo_hits == 63 && b.total_entities == 64));

    // Futamura zero-data-RAM OM-2 cartridge emission (0 globals)
    let src = emit_zero_ram_cartridge_om(&pool_8, 42, 64, 12, 100).expect("emit zero-RAM OM-2");
    assert!(src.starts_with("om2\n"));
    assert!(
        !src.contains("global "),
        "zero-data-RAM cartridge must have 0 globals"
    );
}
