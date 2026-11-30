//! Sharded `N`-worker `OMEGA-MEMO` Parallel Counterfactual Forking & Futamura Zero-Data-RAM Cartridge Client (`VE-87`).

#![forbid(unsafe_code)]

use verdant_tensor::TensorComputeError;

use crate::pool::OmegaWorkerPool;
use crate::wire::{checked_frame_header, err_spec, STATUS_OK, WIRE_MAGIC_VOMC};

/// Wire op: evaluate one counterfactual world timeline branch over shared `@pure` memo cache.
pub const OP_MEMO_FORK: u32 = 40;
/// Wire op: emit standalone zero-data-RAM `OM-2` cartridge source (`0` globals).
pub const OP_PE_CARTRIDGE: u32 = 41;

/// Outcome of one parallel counterfactual timeline branch evaluation.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CounterfactualBranchOutcome {
    /// Number of unchanged entities served directly from `@pure` memo cache.
    pub memo_hits: u32,
    /// Total entities evaluated in the branch.
    pub total_entities: u32,
    /// Canonical `OTKJ` hash-chained branch digest.
    pub otkj_fnv64: u64,
}

/// Evaluates `branches` (`(n_entities, base_tick, branch_id, mutated_entity_idx)`) concurrently across `pool`.
pub fn eval_counterfactual_branches_parallel(
    pool: &OmegaWorkerPool,
    branches: &[(u32, u32, u32, u32)],
) -> Result<Vec<CounterfactualBranchOutcome>, TensorComputeError> {
    pool.execute_sharded(branches, |worker, _idx, &(n_ent, btick, bid, midx)| {
        let (hdr, _) = checked_frame_header(WIRE_MAGIC_VOMC, OP_MEMO_FORK, 16, &[])?;
        let mut req = [0_u8; 16];
        req[0..4].copy_from_slice(&n_ent.to_le_bytes());
        req[4..8].copy_from_slice(&btick.to_le_bytes());
        req[8..12].copy_from_slice(&bid.to_le_bytes());
        req[12..16].copy_from_slice(&midx.to_le_bytes());
        let (status, body) = worker.round_trip(WIRE_MAGIC_VOMC, &hdr, &req)?;
        if status != STATUS_OK || body.len() != 16 {
            return Err(err_spec("Omega OMEGA-MEMO fork worker failed"));
        }
        Ok(CounterfactualBranchOutcome {
            memo_hits: u32::from_le_bytes([body[0], body[1], body[2], body[3]]),
            total_entities: u32::from_le_bytes([body[4], body[5], body[6], body[7]]),
            otkj_fnv64: u64::from_le_bytes([
                body[8], body[9], body[10], body[11], body[12], body[13], body[14], body[15],
            ]),
        })
    })
}

/// Compiles a scene descriptor into standalone zero-data-RAM `OM-2` cartridge source (`0` globals).
pub fn emit_zero_ram_cartridge_om(
    pool: &OmegaWorkerPool,
    scene_seed: u32,
    n_entities: u32,
    n_walls: u32,
    story_tokens: u32,
) -> Result<String, TensorComputeError> {
    let items = [(scene_seed, n_entities, n_walls, story_tokens)];
    let mut res = pool.execute_sharded(&items, |worker, _idx, &(sd, ne, nw, st)| {
        let (hdr, _) = checked_frame_header(WIRE_MAGIC_VOMC, OP_PE_CARTRIDGE, 16, &[])?;
        let mut req = [0_u8; 16];
        req[0..4].copy_from_slice(&sd.to_le_bytes());
        req[4..8].copy_from_slice(&ne.to_le_bytes());
        req[8..12].copy_from_slice(&nw.to_le_bytes());
        req[12..16].copy_from_slice(&st.to_le_bytes());
        let (status, body) = worker.round_trip(WIRE_MAGIC_VOMC, &hdr, &req)?;
        if status != STATUS_OK || body.is_empty() {
            return Err(err_spec("Omega Futamura cartridge emitter failed"));
        }
        String::from_utf8(body).map_err(|_| err_spec("non-UTF8 emitted OM-2 cartridge source"))
    })?;
    Ok(res.pop().unwrap_or_default())
}
