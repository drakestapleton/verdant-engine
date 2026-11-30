//! Multi-Token Parallel (`MTP-4`) Gated-DeltaNet & Batched Omegese World-Droid Client (`VE-83`).
//!
//! Strictly enforces `K >= 4` multi-token speculative verification and `C >= 4` chunk-parallel
//! `DeltaRule` prefill across an `N`-worker `OmegaWorkerPool` — never executing serial `k = 1`
//! token-at-a-time loops.

#![forbid(unsafe_code)]

use verdant_tensor::TensorComputeError;

use crate::pool::OmegaWorkerPool;
use crate::wire::{
    checked_frame_header, err_ext, err_spec, STATUS_OK, STATUS_SERIAL_TOKEN_REFUSED,
    STATUS_STRAND_TAMPER, WIRE_MAGIC_VOML,
};

/// Wire op: chunk-parallel Gated-DeltaNet (`DeltaRule`) prefill (`C >= 4`).
pub const OP_CHUNK_DELTANET: u32 = 10;
/// Wire op: batched `[B * K, D]` `MTP-4` speculative tree verification (`K >= 4`).
pub const OP_MTP4_BATCH: u32 = 11;
/// Wire op: batched non-English Omegese `.omk` motif world-droid turn (`K >= 4` + strand sig).
pub const OP_DROID_OMEGESE: u32 = 12;
/// Wire op: batched zero-backprop analytical Ridge crystallization (`N >= 4`).
pub const OP_DROID_CRYST: u32 = 13;

/// Batched multi-droid Omegese / `MTP-4` request (`B` droids × `K >= 4` speculative positions).
#[derive(Clone, Debug)]
pub struct Mtp4DroidBatchRequest {
    /// Number of concurrent world droids in this shard (`>= 1`).
    pub batch_droids: usize,
    /// Speculative multi-token depth (`>= 4`; `K < 4` is hard-refused with `STATUS_SERIAL_TOKEN_REFUSED`).
    pub k_mtp: usize,
    /// Hidden/feature dimension `D`.
    pub dim: usize,
    /// Effective motif/token vocabulary size `V`.
    pub vocab: usize,
    /// Flattened `B * K * D` integer activation matrix.
    pub activations: Vec<i32>,
    /// Flattened `V * D` projection/strand weights.
    pub weights: Vec<i32>,
    /// Flattened `B * K` speculative draft token IDs.
    pub draft_tokens: Vec<u32>,
    /// 64-bit `OLLMSP02` strand integrity digest over `weights`.
    pub strand_digest: u64,
}

/// Verified multi-token parallel output for one sharded batch of world droids.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Mtp4DroidBatchOutput {
    /// Number of droids processed in this shard.
    pub batch_droids: u32,
    /// Speculative multi-token depth `K`.
    pub k_mtp: u32,
    /// Total tokens/motifs accepted across all `B` droids in this single parallel pass.
    pub total_accepted: u32,
    /// Canonical FNV-64 digest of this shard's target logits & accepted counts.
    pub shard_fnv64: u64,
    /// Accepted token count per droid (`1..=K+1`).
    pub accepted_per_droid: Vec<u32>,
    /// Committed Omegese `.omk` motif IDs (`B * (K + 1)` padded slots).
    pub committed_motifs: Vec<u32>,
}

/// Result of a chunk-parallel Gated-DeltaNet (`DeltaRule`) prefill (`C >= 4`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ChunkDeltaNetOutput {
    /// Chunk length `C` processed in parallel.
    pub chunk_len: u32,
    /// State dimension `D`.
    pub dim: u32,
    /// Canonical FNV-64 digest over final recurrent state.
    pub state_fnv64: u64,
    /// Final `Q15` recurrent state vector (`len == D`).
    pub state: Vec<i64>,
}

/// Executes multiple `Mtp4DroidBatchRequest` shards concurrently across all `W` workers in `pool`.
pub fn run_parallel_droid_omegese_batches(
    pool: &OmegaWorkerPool,
    shards: &[Mtp4DroidBatchRequest],
) -> Result<Vec<Mtp4DroidBatchOutput>, TensorComputeError> {
    pool.execute_sharded(shards, |worker, _idx, req| {
        let rows = req
            .batch_droids
            .checked_mul(req.k_mtp)
            .ok_or_else(|| err_ext("batch_droids*k_mtp"))?;
        let expected_act = rows
            .checked_mul(req.dim)
            .ok_or_else(|| err_ext("activations"))?;
        let expected_wgt = req
            .vocab
            .checked_mul(req.dim)
            .ok_or_else(|| err_ext("weights"))?;
        if req.activations.len() != expected_act
            || req.weights.len() != expected_wgt
            || req.draft_tokens.len() != rows
        {
            return Err(err_ext("mtp4_slice_mismatch"));
        }
        let (hdr, plen) = checked_frame_header(
            WIRE_MAGIC_VOML,
            OP_DROID_OMEGESE,
            24,
            &[
                ("activations", req.activations.len(), 4),
                ("weights", req.weights.len(), 4),
                ("draft_tokens", req.draft_tokens.len(), 4),
            ],
        )?;
        let mut payload = Vec::with_capacity(plen);
        payload.extend_from_slice(&(req.batch_droids as u32).to_le_bytes());
        payload.extend_from_slice(&(req.k_mtp as u32).to_le_bytes());
        payload.extend_from_slice(&(req.dim as u32).to_le_bytes());
        payload.extend_from_slice(&(req.vocab as u32).to_le_bytes());
        payload.extend_from_slice(&req.strand_digest.to_le_bytes());
        for &a in &req.activations {
            payload.extend_from_slice(&a.to_le_bytes());
        }
        for &w in &req.weights {
            payload.extend_from_slice(&w.to_le_bytes());
        }
        for &d in &req.draft_tokens {
            payload.extend_from_slice(&d.to_le_bytes());
        }
        let (status, body) = worker.round_trip(WIRE_MAGIC_VOML, &hdr, &payload)?;
        if status == STATUS_SERIAL_TOKEN_REFUSED {
            return Err(err_spec(
                "serial k<4 token execution refused by Omega MTP-4 worker (status=63)",
            ));
        }
        if status == STATUS_STRAND_TAMPER {
            return Err(err_spec(
                "OLLMSP02 1-bit strand tamper refused by Omega worker (status=61)",
            ));
        }
        if status != STATUS_OK || body.len() < 20 {
            return Err(err_spec("Omega MTP-4 droid worker returned error status"));
        }
        let batch_droids = u32::from_le_bytes([body[0], body[1], body[2], body[3]]);
        let k_mtp = u32::from_le_bytes([body[4], body[5], body[6], body[7]]);
        let total_accepted = u32::from_le_bytes([body[8], body[9], body[10], body[11]]);
        let shard_fnv64 = u64::from_le_bytes([
            body[12], body[13], body[14], body[15], body[16], body[17], body[18], body[19],
        ]);
        let b_us = batch_droids as usize;
        let tok_n = b_us * (k_mtp as usize + 1);
        if body.len() != 20 + (b_us + tok_n) * 4 {
            return Err(err_spec("malformed Omega MTP-4 response body length"));
        }
        let mut accepted_per_droid = Vec::with_capacity(b_us);
        let mut off = 20;
        for _ in 0..b_us {
            accepted_per_droid.push(u32::from_le_bytes([
                body[off],
                body[off + 1],
                body[off + 2],
                body[off + 3],
            ]));
            off += 4;
        }
        let mut committed_motifs = Vec::with_capacity(tok_n);
        for _ in 0..tok_n {
            committed_motifs.push(u32::from_le_bytes([
                body[off],
                body[off + 1],
                body[off + 2],
                body[off + 3],
            ]));
            off += 4;
        }
        Ok(Mtp4DroidBatchOutput {
            batch_droids,
            k_mtp,
            total_accepted,
            shard_fnv64,
            accepted_per_droid,
            committed_motifs,
        })
    })
}

/// Input tuple `(chunk_len, dim, decay_q15, beta_q15, keys, vals)` for chunk-parallel DeltaNet.
pub type ChunkDeltaNetInput = (usize, usize, i32, i32, Vec<i32>, Vec<i32>);

/// Executes chunk-parallel Gated-DeltaNet (`DeltaRule`) prefills across `pool` (`C >= 4`).
pub fn run_parallel_chunk_deltanet(
    pool: &OmegaWorkerPool,
    chunks: &[ChunkDeltaNetInput],
) -> Result<Vec<ChunkDeltaNetOutput>, TensorComputeError> {
    pool.execute_sharded(chunks, |worker, _idx, (c, d, dec_q, bet_q, keys, vals)| {
        let cd = c.checked_mul(*d).ok_or_else(|| err_ext("c*d"))?;
        if keys.len() != cd || vals.len() != cd {
            return Err(err_ext("deltanet_kv"));
        }
        let (hdr, plen) = checked_frame_header(
            WIRE_MAGIC_VOML,
            OP_CHUNK_DELTANET,
            16,
            &[("keys", keys.len(), 4), ("vals", vals.len(), 4)],
        )?;
        let mut payload = Vec::with_capacity(plen);
        payload.extend_from_slice(&(*c as u32).to_le_bytes());
        payload.extend_from_slice(&(*d as u32).to_le_bytes());
        payload.extend_from_slice(&dec_q.to_le_bytes());
        payload.extend_from_slice(&bet_q.to_le_bytes());
        for &k in keys {
            payload.extend_from_slice(&k.to_le_bytes());
        }
        for &v in vals {
            payload.extend_from_slice(&v.to_le_bytes());
        }
        let (status, body) = worker.round_trip(WIRE_MAGIC_VOML, &hdr, &payload)?;
        if status == STATUS_SERIAL_TOKEN_REFUSED {
            return Err(err_spec(
                "serial c<4 DeltaNet prefill refused by Omega worker (status=63)",
            ));
        }
        if status != STATUS_OK || body.len() != 16 + (*d) * 8 {
            return Err(err_spec("Omega DeltaNet worker returned error status"));
        }
        let chunk_len = u32::from_le_bytes([body[0], body[1], body[2], body[3]]);
        let dim = u32::from_le_bytes([body[4], body[5], body[6], body[7]]);
        let state_fnv64 = u64::from_le_bytes([
            body[8], body[9], body[10], body[11], body[12], body[13], body[14], body[15],
        ]);
        let mut state = Vec::with_capacity(*d);
        for i in 0..*d {
            let off = 16 + i * 8;
            state.push(i64::from_le_bytes([
                body[off],
                body[off + 1],
                body[off + 2],
                body[off + 3],
                body[off + 4],
                body[off + 5],
                body[off + 6],
                body[off + 7],
            ]));
        }
        Ok(ChunkDeltaNetOutput {
            chunk_len,
            dim,
            state_fnv64,
            state,
        })
    })
}
