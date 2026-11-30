//! Live multi-worker (`W=1` vs `W=8`) parity, MTP-4 multi-token acceptance, chunk-parallel
//! Gated-DeltaNet, and R5/R6 refusal tests for `verdant-omega`.

mod support;

use std::path::PathBuf;

use verdant_omega::{
    fnv64_i32_weights, run_parallel_chunk_deltanet, run_parallel_droid_omegese_batches,
    verify_locked_omc, Mtp4DroidBatchRequest, OmegaWorkerPool,
};
use verdant_tensor::TensorComputeError;

fn llm_worker_path() -> PathBuf {
    support::resolve_worker_bin("verdant-llm-worker", "verdant_llm_worker")
}

fn synth_weights(vocab: usize, dim: usize) -> Vec<i32> {
    (0..(vocab * dim))
        .map(|i| (((i * 31 + 7) % 19) as i32) - 9)
        .collect()
}

fn synth_shard(
    droid_offset: usize,
    b: usize,
    k: usize,
    d: usize,
    v: usize,
    weights: &[i32],
    tamper_sig: bool,
) -> Mtp4DroidBatchRequest {
    let rows = b * k;
    let mut acts = Vec::with_capacity(rows * d);
    for r in 0..rows {
        let g_row = droid_offset * k + r;
        for j in 0..d {
            let idx = g_row * d + j;
            acts.push((((idx * 17 + 5) % 23) as i32) - 11);
        }
    }
    // Compute exact target argmax for each row so drafts match on 3/4 positions (proving MTP-4 > 1 acc/pass)
    let mut drafts = Vec::with_capacity(rows);
    for r in 0..rows {
        let mut best_c = 0usize;
        let mut best_dot = i64::MIN;
        for c in 0..v {
            let mut acc = 0i64;
            for j in 0..d {
                acc += i64::from(acts[r * d + j]) * i64::from(weights[c * d + j]);
            }
            if acc > best_dot {
                best_dot = acc;
                best_c = c;
            }
        }
        if r % 4 == 3 && (r / 4) % 2 == 1 {
            drafts.push(((best_c + 1) % v) as u32);
        } else {
            drafts.push(best_c as u32);
        }
    }
    let mut sig = fnv64_i32_weights(weights);
    if tamper_sig {
        sig ^= 1;
    }
    Mtp4DroidBatchRequest {
        batch_droids: b,
        k_mtp: k,
        dim: d,
        vocab: v,
        activations: acts,
        weights: weights.to_vec(),
        draft_tokens: drafts,
        strand_digest: sig,
    }
}

#[test]
fn omc_lock_refuses_unlocked_compiler_r6() {
    let fake = std::env::temp_dir().join(format!("verdant_fake_omc_{}", std::process::id()));
    std::fs::write(&fake, b"unlocked-omc-binary").expect("write fake omc");
    let err = verify_locked_omc(&fake).expect_err("unlocked omc must be refused");
    assert!(matches!(
        err,
        TensorComputeError::InvalidKernelSpecification { .. }
    ));
    let _ = std::fs::remove_file(&fake);

    // Content-addressed worker cache key must invalidate on any source or compiler change.
    let k_base = support::worker_cache_key_for_bytes(b"omc-v1", b"worker-src-a");
    let k_src_changed = support::worker_cache_key_for_bytes(b"omc-v1", b"worker-src-b");
    let k_omc_changed = support::worker_cache_key_for_bytes(b"omc-v2", b"worker-src-a");
    assert_ne!(k_base, k_src_changed);
    assert_ne!(k_base, k_omc_changed);
}

#[test]
fn parallel_8_worker_mtp4_matches_1_worker_bit_exact_and_refuses_k1_and_tamper() {
    let worker_bin = llm_worker_path();
    let weights = synth_weights(16, 32);
    // 8 shards x 8 droids = 64 concurrent world droids x K=4 MTP-4 tokens = 256 parallel rows
    let shards: Vec<Mtp4DroidBatchRequest> = (0..8)
        .map(|s| synth_shard(s * 8, 8, 4, 32, 16, &weights, false))
        .collect();

    let pool_1 = OmegaWorkerPool::spawn(&worker_bin, 1).expect("spawn W=1 pool");
    let pool_8 = OmegaWorkerPool::spawn(&worker_bin, 8).expect("spawn W=8 pool");
    assert_eq!(pool_8.worker_count(), 8);

    let out_1 = run_parallel_droid_omegese_batches(&pool_1, &shards).expect("W=1 run");
    let out_8 = run_parallel_droid_omegese_batches(&pool_8, &shards).expect("W=8 run");
    assert_eq!(out_1, out_8, "W=8 parallel pool must match W=1 bit-for-bit");

    let total_acc: u32 = out_8.iter().map(|o| o.total_accepted).sum();
    let total_droids: u32 = out_8.iter().map(|o| o.batch_droids).sum();
    assert_eq!(total_droids, 64);
    assert!(
        total_acc > total_droids * 4,
        "MTP-4 must accept > 4.0 tokens/droid/pass on matched speculative drafts, got {total_acc}/{total_droids}"
    );
    // Every committed motif is in the non-English Omegese .omk range (>= 256)
    assert!(out_8
        .iter()
        .all(|o| o.committed_motifs.iter().all(|&m| m >= 256)));

    // Planted anti-k=1 serial-token refusal (status 63)
    let bad_k1 = vec![synth_shard(0, 1, 1, 32, 16, &weights, false)];
    let err_k1 = run_parallel_droid_omegese_batches(&pool_8, &bad_k1)
        .expect_err("K=1 serial token decode must be refused");
    assert!(matches!(
        err_k1,
        TensorComputeError::InvalidKernelSpecification { .. }
    ));

    // Planted 1-bit OLLMSP02 strand tamper refusal (status 61)
    let bad_sig = vec![synth_shard(0, 2, 4, 32, 16, &weights, true)];
    let err_sig = run_parallel_droid_omegese_batches(&pool_8, &bad_sig)
        .expect_err("1-bit tampered strand must be refused");
    assert!(matches!(
        err_sig,
        TensorComputeError::InvalidKernelSpecification { .. }
    ));

    // Verify pool shards remain alive after refusals
    let out_after = run_parallel_droid_omegese_batches(&pool_8, &shards[..2])
        .expect("pool stays alive after refusals");
    assert_eq!(out_after, out_8[..2]);
}

#[test]
fn chunk_parallel_deltanet_bit_exact_parity_and_c1_refusal() {
    let worker_bin = llm_worker_path();
    let pool = OmegaWorkerPool::spawn(&worker_bin, 4).expect("spawn W=4 pool");
    let c = 16usize;
    let d = 32usize;
    let dec_q = 28672_i32; // 7/8 in Q15
    let bet_q = 4096_i32; // 1/8 in Q15
    let keys: Vec<i32> = (0..(c * d))
        .map(|i| ((i * 13 % 257) as i32) - 128)
        .collect();
    let vals: Vec<i32> = (0..(c * d))
        .map(|i| ((i * 29 % 513) as i32) - 256)
        .collect();

    // Exact Rust reference
    let mut ref_state = vec![0_i64; d];
    for t in 0..c {
        for j in 0..d {
            let st = ref_state[j];
            let pred = (i64::from(keys[t * d + j]) * st) / 32768;
            let err = i64::from(vals[t * d + j]) - pred;
            ref_state[j] = (i64::from(dec_q) * st + i64::from(bet_q) * err) / 32768;
        }
    }

    let chunks = vec![
        (c, d, dec_q, bet_q, keys.clone(), vals.clone()),
        (c, d, dec_q, bet_q, keys.clone(), vals.clone()),
    ];
    let res = run_parallel_chunk_deltanet(&pool, &chunks).expect("chunk DeltaNet pass");
    assert_eq!(res[0].state, ref_state);
    assert_eq!(res[1].state, ref_state);
    assert_eq!(res[0].state_fnv64, res[1].state_fnv64);

    // C=1 serial prefill refused (status 63)
    let bad_c1 = vec![(1, d, dec_q, bet_q, keys[..d].to_vec(), vals[..d].to_vec())];
    assert!(run_parallel_chunk_deltanet(&pool, &bad_c1).is_err());
}
