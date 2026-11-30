//! Safe (`#![forbid(unsafe_code)]`), sharded multi-worker Rust bridge to pure seeded-Omega
//! (`OM-2`) engine workers (`VE-82..VE-87`).
//!
//! Every compute path fans batched work across all `W` persistent `.om` worker processes via
//! [`pool::OmegaWorkerPool`] and enforces `K >= 4` multi-token parallel execution with zero
//! serial single-token loops.

#![forbid(unsafe_code)]

/// Sharded `N`-worker `OMEGA-MEMO` counterfactual forking & Futamura zero-RAM cartridges (`VE-87`).
pub mod cartridge;
/// Multi-Token Parallel (`MTP-4`) Gated-DeltaNet and Omegese world-droid bridge (`VE-83`).
pub mod llm_mtp;
/// Sharded `N`-worker keyed session auth & `STCH2` `4-of-8` Reed-Solomon custody (`VE-85`).
pub mod mesh_ed25519;
/// Parallel `OLLMCK03` Looped-Core model runner (`ollm-macos` / `ollm`).
pub mod ollmck03;
/// Sharded `N`-worker persistent process pool (`OmegaWorkerPool`).
pub mod pool;
/// Sharded `N`-worker textured `4x4` PBR atlas & 64-triangle meshlet culler (`VE-84`).
pub mod uhd_raster;
/// Framed little-endian binary wire protocol and `om/omc.lock` SHA-256 verification (`R6`).
pub mod wire;
/// Sharded `N`-worker `Q32.32` XPBD islands, swept CCD & `WattCBF` (`VE-86`).
pub mod world_q32;

pub use cartridge::{
    emit_zero_ram_cartridge_om, eval_counterfactual_branches_parallel, CounterfactualBranchOutcome,
};
pub use llm_mtp::{
    run_parallel_chunk_deltanet, run_parallel_droid_omegese_batches, ChunkDeltaNetOutput,
    Mtp4DroidBatchOutput, Mtp4DroidBatchRequest,
};
pub use mesh_ed25519::{encode_stch2_rs48, recover_stch2_rs48, session_sign_or_verify, Stch2Shard};
pub use ollmck03::{
    verify_ollmck03_checkpoint, Ollmck03Header, Ollmck03Runner, OLLMCK03_HEADER_BYTES,
    OLLMCK03_MAGIC,
};
pub use pool::{resolve_exec_path, OmegaWorkerPool, OmegaWorkerShard};
pub use uhd_raster::{
    cull_meshlets_parallel, render_uhd_atlas_parallel, AtlasTriangle, MeshletCullEntry,
    UhdAtlasFrame,
};
pub use wire::{
    checked_frame_header, decode_frame_header, fnv64_i32_weights, sha256_hex, verify_locked_omc,
    STATUS_BAD_MAGIC, STATUS_INVALID_EXTENTS, STATUS_NONCE_REPLAY, STATUS_OK,
    STATUS_PAYLOAD_MISMATCH, STATUS_SERIAL_TOKEN_REFUSED, STATUS_SIG_FORGED, STATUS_STRAND_TAMPER,
    STATUS_UNKNOWN_OP, WIRE_MAGIC_VOM1, WIRE_MAGIC_VOMC, WIRE_MAGIC_VOML, WIRE_MAGIC_VOMM,
    WIRE_MAGIC_VOMR, WIRE_MAGIC_VOMW,
};
pub use world_q32::{
    check_watt_cbf, eval_swept_ccd_parallel, step_xpbd_islands_parallel, SweptCcdQuery,
};
