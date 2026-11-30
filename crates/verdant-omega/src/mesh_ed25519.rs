//! Sharded `N`-worker Sovereign Session Auth & `STCH2` `4-of-8` Reed-Solomon Custody Client (`VE-85`).

#![forbid(unsafe_code)]

use verdant_tensor::TensorComputeError;

use crate::pool::OmegaWorkerPool;
use crate::wire::{
    checked_frame_header, err_ext, err_spec, STATUS_NONCE_REPLAY, STATUS_OK, STATUS_SIG_FORGED,
    WIRE_MAGIC_VOMM,
};

/// Wire op: keyed `OMTN01` session sign/verify + monotonic `(epoch, nonce_seq)` replay guard.
pub const OP_SESSION_VERIFY: u32 = 20;
/// Wire op: `4-of-8` $\text{GF}(2^8)$ Cauchy Reed-Solomon `STCH2` shard encoding.
pub const OP_STCH2_ENCODE: u32 = 21;
/// Wire op: `4-of-8` `STCH2` recovery from any 4 verified distinct shards.
pub const OP_STCH2_RECOVER: u32 = 22;
/// Worker refusal status: 1-bit shard tamper or duplicate/invalid shard index.
pub const STATUS_SHARD_TAMPER: u32 = 75;

/// Single `STCH2` erasure-coded shard with index (`0..7`), FNV-64 commitment, and bytes.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Stch2Shard {
    /// Shard index (`0..4` data, `4..8` Cauchy parity).
    pub index: u32,
    /// Per-shard integrity digest.
    pub digest: u64,
    /// Shard payload bytes.
    pub bytes: Vec<u8>,
}

/// Encodes `payload` (padded to multiple of 4 bytes) into 8 `STCH2` `4-of-8` Reed-Solomon shards.
pub fn encode_stch2_rs48(
    pool: &OmegaWorkerPool,
    payload: &[u8],
) -> Result<Vec<Stch2Shard>, TensorComputeError> {
    if payload.is_empty() || !payload.len().is_multiple_of(4) {
        return Err(err_ext("stch2_payload_must_be_nonzero_multiple_of_4"));
    }
    let slen = payload.len() / 4;
    let batches = [payload];
    let mut res = pool.execute_sharded(&batches, |worker, _idx, data| {
        let (hdr, plen) = checked_frame_header(
            WIRE_MAGIC_VOMM,
            OP_STCH2_ENCODE,
            4,
            &[("payload", data.len(), 1)],
        )?;
        let mut req = Vec::with_capacity(plen);
        req.extend_from_slice(&(slen as u32).to_le_bytes());
        req.extend_from_slice(data);
        let (status, body) = worker.round_trip(WIRE_MAGIC_VOMM, &hdr, &req)?;
        let one_sz = 12 + slen;
        if status != STATUS_OK || body.len() != 8 * one_sz {
            return Err(err_spec("Omega STCH2 RS48 encode failed"));
        }
        let mut shards = Vec::with_capacity(8);
        for s in 0..8 {
            let off = s * one_sz;
            let index =
                u32::from_le_bytes([body[off], body[off + 1], body[off + 2], body[off + 3]]);
            let digest = u64::from_le_bytes([
                body[off + 4],
                body[off + 5],
                body[off + 6],
                body[off + 7],
                body[off + 8],
                body[off + 9],
                body[off + 10],
                body[off + 11],
            ]);
            shards.push(Stch2Shard {
                index,
                digest,
                bytes: body[off + 12..off + one_sz].to_vec(),
            });
        }
        Ok(shards)
    })?;
    Ok(res.pop().unwrap_or_default())
}

/// Recovers the original bytes from ANY 4 distinct, untampered `STCH2` shards.
pub fn recover_stch2_rs48(
    pool: &OmegaWorkerPool,
    shards: &[Stch2Shard; 4],
) -> Result<Vec<u8>, TensorComputeError> {
    let slen = shards[0].bytes.len();
    if slen == 0 || shards.iter().any(|s| s.bytes.len() != slen) {
        return Err(err_ext("stch2_shard_length_mismatch"));
    }
    let batches = [shards];
    let mut res = pool.execute_sharded(&batches, |worker, _idx, s4| {
        let one_sz = 12 + slen;
        let (hdr, plen) = checked_frame_header(
            WIRE_MAGIC_VOMM,
            OP_STCH2_RECOVER,
            4,
            &[("shards", 4, one_sz)],
        )?;
        let mut req = Vec::with_capacity(plen);
        req.extend_from_slice(&(slen as u32).to_le_bytes());
        for s in *s4 {
            req.extend_from_slice(&s.index.to_le_bytes());
            req.extend_from_slice(&s.digest.to_le_bytes());
            req.extend_from_slice(&s.bytes);
        }
        let (status, body) = worker.round_trip(WIRE_MAGIC_VOMM, &hdr, &req)?;
        if status == STATUS_SHARD_TAMPER {
            return Err(err_spec(
                "STCH2 shard tamper or duplicate index refused (status=75)",
            ));
        }
        if status != STATUS_OK || body.len() != 4 * slen {
            return Err(err_spec("Omega STCH2 RS48 recover failed"));
        }
        Ok(body)
    })?;
    Ok(res.pop().unwrap_or_default())
}

/// Signs or verifies a keyed `OMTN01` session envelope with `(epoch, nonce_seq)` replay protection.
pub fn session_sign_or_verify(
    pool: &OmegaWorkerPool,
    verify_mode: bool,
    epoch: u64,
    nonce: u64,
    key: [u64; 2],
    sig: u64,
    message: &[u8],
) -> Result<u64, TensorComputeError> {
    let batches = [(verify_mode, epoch, nonce, key, sig, message)];
    let mut res =
        pool.execute_sharded(&batches, |worker, _idx, &(vmode, ep, nc, k, sg, msg)| {
            let (hdr, plen) = checked_frame_header(
                WIRE_MAGIC_VOMM,
                OP_SESSION_VERIFY,
                48,
                &[("message", msg.len(), 1)],
            )?;
            let mut req = Vec::with_capacity(plen);
            req.extend_from_slice(&(u32::from(vmode)).to_le_bytes());
            req.extend_from_slice(&ep.to_le_bytes());
            req.extend_from_slice(&nc.to_le_bytes());
            req.extend_from_slice(&k[0].to_le_bytes());
            req.extend_from_slice(&k[1].to_le_bytes());
            req.extend_from_slice(&sg.to_le_bytes());
            req.extend_from_slice(&(msg.len() as u32).to_le_bytes());
            req.extend_from_slice(msg);
            let (status, body) = worker.round_trip(WIRE_MAGIC_VOMM, &hdr, &req)?;
            if status == STATUS_SIG_FORGED {
                return Err(err_spec(
                    "forged session signature refused by Omega mesh worker (status=71)",
                ));
            }
            if status == STATUS_NONCE_REPLAY {
                return Err(err_spec(
                    "replayed (epoch, nonce) refused by Omega mesh worker (status=77)",
                ));
            }
            if status != STATUS_OK || body.len() != 8 {
                return Err(err_spec("Omega session auth worker failed"));
            }
            Ok(u64::from_le_bytes([
                body[0], body[1], body[2], body[3], body[4], body[5], body[6], body[7],
            ]))
        })?;
    Ok(res.pop().unwrap_or(0))
}
