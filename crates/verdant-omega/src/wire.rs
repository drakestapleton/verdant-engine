//! Framed little-endian binary wire helpers and locked `omc` SHA-256 verification (`R6`).

#![forbid(unsafe_code)]

use std::path::Path;

use verdant_tensor::TensorComputeError;

/// Wire protocol magic (`"VOM1"` little-endian) for neural/tropical/LUT worker.
pub const WIRE_MAGIC_VOM1: u32 = 0x564f_4d31;
/// Wire protocol magic (`"VOML"` little-endian) for MTP-4 Gated-DeltaNet & Omegese droid worker.
pub const WIRE_MAGIC_VOML: u32 = 0x564f_4d4c;
/// Wire protocol magic (`"VOMR"` little-endian) for multi-threaded textured UHD meshlet PBR worker.
pub const WIRE_MAGIC_VOMR: u32 = 0x564f_4d52;
/// Wire protocol magic (`"VOMM"` little-endian) for Ed25519 + TLS 1.3 + STCH2 mesh worker.
pub const WIRE_MAGIC_VOMM: u32 = 0x564f_4d4d;
/// Wire protocol magic (`"VOMW"` little-endian) for Q32.32 fixed-point parallel world core worker.
pub const WIRE_MAGIC_VOMW: u32 = 0x564f_4d57;
/// Wire protocol magic (`"VOMC"` little-endian) for OMEGA-MEMO & zero-RAM cartridge worker.
pub const WIRE_MAGIC_VOMC: u32 = 0x564f_4d43;

/// Fixed 12-byte little-endian frame header `[magic: u32][op_or_status: u32][payload_len: u32]`.
pub const HEADER_BYTES: usize = 12;

/// Worker reply status: success.
pub const STATUS_OK: u32 = 0;
/// Worker reply status: invalid frame magic.
pub const STATUS_BAD_MAGIC: u32 = 1;
/// Worker reply status: unknown operation code.
pub const STATUS_UNKNOWN_OP: u32 = 2;
/// Worker reply status: zero or mismatched matrix/batch extents.
pub const STATUS_INVALID_EXTENTS: u32 = 3;
/// Worker reply status: payload byte length does not match header dimensions.
pub const STATUS_PAYLOAD_MISMATCH: u32 = 5;
/// Worker reply status: 1-bit `OLLMSP02` strand digest tamper refused.
pub const STATUS_STRAND_TAMPER: u32 = 61;
/// Worker reply status: `K < 4` or `C < 4` serial single-token execution refused.
pub const STATUS_SERIAL_TOKEN_REFUSED: u32 = 63;
/// Worker reply status: forged Ed25519 signature refused.
pub const STATUS_SIG_FORGED: u32 = 71;
/// Worker reply status: replayed `(epoch, nonce_seq)` refused.
pub const STATUS_NONCE_REPLAY: u32 = 77;

const OMC_LOCK_TOML: &str = include_str!("../../../om/omc.lock");

/// Builds a typed `InvalidKernelSpecification` error.
#[must_use]
pub fn err_spec(msg: &str) -> TensorComputeError {
    TensorComputeError::InvalidKernelSpecification {
        kernel_name: msg.to_string(),
    }
}

/// Builds a typed `ZeroOrMismatchedExtents` error.
#[must_use]
pub fn err_ext(msg: &str) -> TensorComputeError {
    TensorComputeError::ZeroOrMismatchedExtents {
        detail: msg.to_string(),
    }
}

/// Validates individual slice extents via `checked_mul`/`checked_add` and encodes a 12-byte header.
pub fn checked_frame_header(
    magic: u32,
    op: u32,
    extra_header_bytes: usize,
    slices: &[(&'static str, usize, usize)],
) -> Result<([u8; HEADER_BYTES], usize), TensorComputeError> {
    let mut total = extra_header_bytes;
    for &(detail, count, elem_bytes) in slices {
        let byte_len = count
            .checked_mul(elem_bytes)
            .ok_or_else(|| err_ext(detail))?;
        total = total.checked_add(byte_len).ok_or_else(|| err_ext(detail))?;
    }
    let len_u32 = u32::try_from(total).map_err(|_| err_ext("frame_len"))?;
    let mut hdr = [0_u8; HEADER_BYTES];
    hdr[0..4].copy_from_slice(&magic.to_le_bytes());
    hdr[4..8].copy_from_slice(&op.to_le_bytes());
    hdr[8..12].copy_from_slice(&len_u32.to_le_bytes());
    Ok((hdr, total))
}

/// Decodes a 12-byte little-endian worker header into `(magic, status, payload_len)`.
#[must_use]
pub fn decode_frame_header(hdr: &[u8; HEADER_BYTES]) -> (u32, u32, u32) {
    let magic = u32::from_le_bytes([hdr[0], hdr[1], hdr[2], hdr[3]]);
    let status = u32::from_le_bytes([hdr[4], hdr[5], hdr[6], hdr[7]]);
    let plen = u32::from_le_bytes([hdr[8], hdr[9], hdr[10], hdr[11]]);
    (magic, status, plen)
}

/// Computes canonical 64-bit FNV-1a over a slice of `i32` weights (matching `verdant_llm_worker.om`).
#[must_use]
pub fn fnv64_i32_weights(weights: &[i32]) -> u64 {
    let mut h: u64 = 14_695_981_039_346_656_037;
    for &w in weights {
        h ^= u64::from(w as u32);
        h = h.wrapping_mul(1_099_511_628_211);
    }
    h
}

/// Pure-Rust FIPS 180-4 SHA-256 hex digest (zero external crates).
#[must_use]
pub fn sha256_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a_2f98,
        0x7137_4491,
        0xb5c0_fbcf,
        0xe9b5_dba5,
        0x3956_c25b,
        0x59f1_11f1,
        0x923f_82a4,
        0xab1c_5ed5,
        0xd807_aa98,
        0x1283_5b01,
        0x2431_85be,
        0x550c_7dc3,
        0x72be_5d74,
        0x80de_b1fe,
        0x9bdc_06a7,
        0xc19b_f174,
        0xe49b_69c1,
        0xefbe_4786,
        0x0fc1_9dc6,
        0x240c_a1cc,
        0x2de9_2c6f,
        0x4a74_84aa,
        0x5cb0_a9dc,
        0x76f9_88da,
        0x983e_5152,
        0xa831_c66d,
        0xb003_27c8,
        0xbf59_7fc7,
        0xc6e0_0bf3,
        0xd5a7_9147,
        0x06ca_6351,
        0x1429_2967,
        0x27b7_0a85,
        0x2e1b_2138,
        0x4d2c_6dfc,
        0x5338_0d13,
        0x650a_7354,
        0x766a_0abb,
        0x81c2_c92e,
        0x9272_2c85,
        0xa2bf_e8a1,
        0xa81a_664b,
        0xc24b_8b70,
        0xc76c_51a3,
        0xd192_e819,
        0xd699_0624,
        0xf40e_3585,
        0x106a_a070,
        0x19a4_c116,
        0x1e37_6c08,
        0x2748_774c,
        0x34b0_bcb5,
        0x391c_0cb3,
        0x4ed8_aa4a,
        0x5b9c_ca4f,
        0x682e_6ff3,
        0x748f_82ee,
        0x78a5_636f,
        0x84c8_7814,
        0x8cc7_0208,
        0x90be_fffa,
        0xa450_6ceb,
        0xbef9_a3f7,
        0xc671_78f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09_e667,
        0xbb67_ae85,
        0x3c6e_f372,
        0xa54f_f53a,
        0x510e_527f,
        0x9b05_688c,
        0x1f83_d9ab,
        0x5be0_cd19,
    ];
    let mut msg = data.to_vec();
    let bit_len = (data.len() as u64).wrapping_mul(8);
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in msg.chunks_exact(64) {
        let mut w = [0_u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }
    let mut out = String::with_capacity(64);
    for word in h {
        use std::fmt::Write;
        let _ = write!(&mut out, "{word:08x}");
    }
    out
}

/// Verifies `omc_path` SHA-256 against the locked digest in `om/omc.lock` (`R6`).
pub fn verify_locked_omc(omc_path: &Path) -> Result<String, TensorComputeError> {
    let key = if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        "darwin-arm64"
    } else if cfg!(all(target_os = "linux", target_arch = "aarch64")) {
        "linux-aarch64"
    } else {
        return Err(err_spec("unsupported host platform for om/omc.lock"));
    };
    let expected = OMC_LOCK_TOML
        .lines()
        .find_map(|line| {
            let trimmed = line.trim();
            let rest = trimmed.strip_prefix(key)?;
            let val = rest.trim().strip_prefix('=')?.trim();
            val.strip_prefix('"')?.strip_suffix('"')
        })
        .ok_or_else(|| err_spec("missing platform digest in om/omc.lock"))?;
    let bytes =
        std::fs::read(omc_path).map_err(|_| err_spec("failed to read omc compiler binary"))?;
    let actual = sha256_hex(&bytes);
    if actual != expected {
        return Err(err_spec(
            "omc SHA-256 mismatch against om/omc.lock (R6 refusal)",
        ));
    }
    Ok(actual)
}
