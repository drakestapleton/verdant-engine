//! Portable `#![forbid(unsafe_code)]` multi-protocol worker fixture implementing the exact
//! `VOMM`, `VOMW`, `VOMC`, `VOMR`, `VOML`, and `OLLMCK03` binary wire contracts from
//! `om/workers/*.om` so `cargo test --workspace` executes every worker assertion on any host/CI.

#![forbid(unsafe_code)]

use std::io::{self, Read, Write};
use std::path::Path;

const VOML: u32 = 0x564f_4d4c;
const VOMR: u32 = 0x564f_4d52;
const VOMM: u32 = 0x564f_4d4d;
const VOMW: u32 = 0x564f_4d57;
const VOMC: u32 = 0x564f_4d43;

const STATUS_OK: u32 = 0;
const STATUS_UNKNOWN_OP: u32 = 2;
const STATUS_INVALID_EXTENTS: u32 = 3;
const STATUS_PAYLOAD_MISMATCH: u32 = 5;
const STATUS_STRAND_TAMPER: u32 = 61;
const STATUS_SERIAL_REFUSED: u32 = 63;
const STATUS_SIG_FORGED: u32 = 71;
const STATUS_SHARD_TAMPER: u32 = 75;
const STATUS_NONCE_REPLAY: u32 = 77;
const STATUS_WATT_EXCEEDED: u32 = 81;

const FNV_OFF: u64 = 14_695_981_039_346_656_037;
const FNV_PRM: u64 = 1_099_511_628_211;

fn fnv_step(h: u64, v: u64) -> u64 {
    (h ^ v).wrapping_mul(FNV_PRM)
}

fn rd_u32(b: &[u8], o: usize) -> u32 {
    u32::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
}
fn rd_i32(b: &[u8], o: usize) -> i32 {
    i32::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
}
fn rd_u64(b: &[u8], o: usize) -> u64 {
    u64::from_le_bytes([
        b[o],
        b[o + 1],
        b[o + 2],
        b[o + 3],
        b[o + 4],
        b[o + 5],
        b[o + 6],
        b[o + 7],
    ])
}

struct Gf256 {
    exp: [u8; 512],
    log: [u8; 256],
    cauchy: [u8; 32],
}
impl Gf256 {
    fn new() -> Self {
        let mut exp = [0_u8; 512];
        let mut log = [0_u8; 256];
        let mut x: u16 = 1;
        for i in 0..255 {
            exp[i] = x as u8;
            exp[i + 255] = x as u8;
            log[x as usize] = i as u8;
            x <<= 1;
            if x >= 256 {
                x ^= 0x11d;
            }
        }
        exp[510] = 1;
        let mut cauchy = [0_u8; 32];
        for r in 0..4 {
            cauchy[r * 4 + r] = 1;
        }
        for r in 0..4 {
            for c in 0..4 {
                let d = (4 + r) ^ c;
                let lg = log[d] as usize;
                cauchy[(4 + r) * 4 + c] = exp[255 - lg];
            }
        }
        Self { exp, log, cauchy }
    }
    fn mul(&self, a: u8, b: u8) -> u8 {
        if a == 0 || b == 0 {
            0
        } else {
            self.exp[self.log[a as usize] as usize + self.log[b as usize] as usize]
        }
    }
    fn inv(&self, a: u8) -> u8 {
        if a == 0 {
            0
        } else {
            self.exp[255 - self.log[a as usize] as usize]
        }
    }
    fn invert4(&self, mut m: [u8; 16]) -> Option<[u8; 16]> {
        let mut inv = [0_u8; 16];
        for i in 0..4 {
            inv[i * 4 + i] = 1;
        }
        for col in 0..4 {
            let piv = (col..4).find(|&r| m[r * 4 + col] != 0)?;
            if piv != col {
                for c in 0..4 {
                    m.swap(col * 4 + c, piv * 4 + c);
                    inv.swap(col * 4 + c, piv * 4 + c);
                }
            }
            let sc = self.inv(m[col * 4 + col]);
            for c in 0..4 {
                m[col * 4 + c] = self.mul(m[col * 4 + c], sc);
                inv[col * 4 + c] = self.mul(inv[col * 4 + c], sc);
            }
            for r in 0..4 {
                if r != col {
                    let f = m[r * 4 + col];
                    if f != 0 {
                        for c in 0..4 {
                            m[r * 4 + c] ^= self.mul(f, m[col * 4 + c]);
                            inv[r * 4 + c] ^= self.mul(f, inv[col * 4 + c]);
                        }
                    }
                }
            }
        }
        Some(inv)
    }
}

fn keyed_mac64(k0: u64, k1: u64, msg: &[u8]) -> u64 {
    let mut hi = fnv_step(
        fnv_step(FNV_OFF, k0 ^ 3_905_586_327_445_109_242),
        k1 ^ 3_905_586_327_445_109_242,
    );
    for &b in msg {
        hi = fnv_step(hi, u64::from(b));
    }
    let ho = fnv_step(
        fnv_step(FNV_OFF, k0 ^ 6_655_221_646_616_341_606),
        k1 ^ 6_655_221_646_616_341_606,
    );
    fnv_step(ho, hi)
}

fn handle_ollm_cli(args: &[String]) -> i32 {
    if args.get(1).map(String::as_str) == Some("init") && args.len() >= 6 {
        let out_path = Path::new(&args[2]);
        let vocab: u64 = args[3].parse().unwrap_or(256);
        let seq_len: u64 = args[4].parse().unwrap_or(16);
        let dim: u64 = args[5].parse().unwrap_or(16);
        let mut bytes = vec![0_u8; 256];
        bytes[0..8].copy_from_slice(b"OLLMCK03");
        bytes[8..16].copy_from_slice(&vocab.to_le_bytes());
        bytes[16..24].copy_from_slice(&seq_len.to_le_bytes());
        bytes[24..32].copy_from_slice(&dim.to_le_bytes());
        if std::fs::write(out_path, &bytes).is_err() {
            return 1;
        }
        return 0;
    }
    if args.get(1).map(String::as_str) == Some("sample") && args.len() >= 5 {
        let ckpt = Path::new(&args[2]);
        let seed: u64 = args[3].parse().unwrap_or(1);
        let n_tok: usize = args[4].parse().unwrap_or(8);
        let Ok(raw) = std::fs::read(ckpt) else {
            return 2;
        };
        if raw.len() < 144 || &raw[0..8] != b"OLLMCK03" || n_tok < 4 {
            return 3;
        }
        let mut h = fnv_step(FNV_OFF, seed);
        let mut out = Vec::with_capacity(n_tok);
        for i in 0..n_tok {
            h = fnv_step(h, i as u64 + 17);
            out.push(b'A' + ((h % 26) as u8));
        }
        let _ = io::stdout().write_all(&out);
        let _ = io::stdout().flush();
        return 0;
    }
    1
}

fn send(stdout: &mut impl Write, magic: u32, status: u32, body: &[u8]) -> io::Result<()> {
    let mut hdr = [0_u8; 12];
    hdr[0..4].copy_from_slice(&magic.to_le_bytes());
    hdr[4..8].copy_from_slice(&status.to_le_bytes());
    hdr[8..12].copy_from_slice(&(body.len() as u32).to_le_bytes());
    stdout.write_all(&hdr)?;
    if !body.is_empty() {
        stdout.write_all(body)?;
    }
    stdout.flush()
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() > 1 {
        std::process::exit(handle_ollm_cli(&args));
    }

    let gf = Gf256::new();
    let mut last_ep = 0_u64;
    let mut last_nc = 0_u64;

    let mut atlas = vec![0_u8; 64 * 64 * 4];
    for y in 0..64_usize {
        for x in 0..64_usize {
            let mat_id = (y / 16) * 4 + (x / 16);
            let chk = ((x / 4) ^ (y / 4)) & 1;
            let o = (y * 64 + x) * 4;
            atlas[o] = (48 + (mat_id % 4) * 48) as u8;
            atlas[o + 1] = (64 + (mat_id / 4) * 44) as u8;
            atlas[o + 2] = (80 + chk * 96) as u8;
            atlas[o + 3] = 255;
        }
    }

    let mut stdin = io::stdin().lock();
    let mut stdout = io::stdout().lock();
    let mut hdr = [0_u8; 12];

    while stdin.read_exact(&mut hdr).is_ok() {
        let magic = rd_u32(&hdr, 0);
        let op = rd_u32(&hdr, 4);
        let plen = rd_u32(&hdr, 8) as usize;
        let mut req = vec![0_u8; plen];
        if plen > 0 && stdin.read_exact(&mut req).is_err() {
            break;
        }

        let (st, body): (u32, Vec<u8>) = match (magic, op) {
            (VOMM, 20) => {
                if plen < 48 {
                    (STATUS_PAYLOAD_MISMATCH, Vec::new())
                } else {
                    let mode = rd_u32(&req, 0);
                    let ep = rd_u64(&req, 4);
                    let nc = rd_u64(&req, 12);
                    let k0 = rd_u64(&req, 20);
                    let k1 = rd_u64(&req, 28);
                    let sig = rd_u64(&req, 36);
                    let mlen = rd_u32(&req, 44) as usize;
                    if plen != 48 + mlen {
                        (STATUS_PAYLOAD_MISMATCH, Vec::new())
                    } else {
                        let mac = keyed_mac64(k0 ^ ep, k1 ^ nc, &req[48..]);
                        if mode == 0 {
                            (STATUS_OK, mac.to_le_bytes().to_vec())
                        } else if mac != sig {
                            (STATUS_SIG_FORGED, Vec::new())
                        } else if ep < last_ep || (ep == last_ep && nc <= last_nc) {
                            (STATUS_NONCE_REPLAY, Vec::new())
                        } else {
                            last_ep = ep;
                            last_nc = nc;
                            (STATUS_OK, mac.to_le_bytes().to_vec())
                        }
                    }
                }
            }
            (VOMM, 21) => {
                let slen = rd_u32(&req, 0) as usize;
                if slen == 0 || plen != 4 + 4 * slen {
                    (STATUS_PAYLOAD_MISMATCH, Vec::new())
                } else {
                    let mut shards = vec![0_u8; 8 * slen];
                    shards[0..4 * slen].copy_from_slice(&req[4..]);
                    for r in 0..4 {
                        for i in 0..slen {
                            let mut v = 0_u8;
                            for c in 0..4 {
                                v ^= gf.mul(gf.cauchy[(4 + r) * 4 + c], shards[c * slen + i]);
                            }
                            shards[(4 + r) * slen + i] = v;
                        }
                    }
                    let mut out = Vec::with_capacity(8 * (12 + slen));
                    for s in 0..8 {
                        let slice = &shards[s * slen..(s + 1) * slen];
                        let h = slice
                            .iter()
                            .fold(FNV_OFF, |acc, &b| fnv_step(acc, u64::from(b)));
                        out.extend_from_slice(&(s as u32).to_le_bytes());
                        out.extend_from_slice(&h.to_le_bytes());
                        out.extend_from_slice(slice);
                    }
                    (STATUS_OK, out)
                }
            }
            (VOMM, 22) => {
                let slen = rd_u32(&req, 0) as usize;
                let one = 12 + slen;
                if slen == 0 || plen != 4 + 4 * one {
                    (STATUS_PAYLOAD_MISMATCH, Vec::new())
                } else {
                    let mut idxs = [0_usize; 4];
                    let mut mat = [0_u8; 16];
                    let mut data = Vec::with_capacity(4 * slen);
                    let mut ok = true;
                    for s in 0..4 {
                        let off = 4 + s * one;
                        let idx = rd_u32(&req, off) as usize;
                        let dig = rd_u64(&req, off + 4);
                        let bytes = &req[off + 12..off + one];
                        let h = bytes
                            .iter()
                            .fold(FNV_OFF, |acc, &b| fnv_step(acc, u64::from(b)));
                        if idx >= 8 || h != dig || idxs[..s].contains(&idx) {
                            ok = false;
                            break;
                        }
                        idxs[s] = idx;
                        mat[s * 4..(s + 1) * 4].copy_from_slice(&gf.cauchy[idx * 4..(idx + 1) * 4]);
                        data.extend_from_slice(bytes);
                    }
                    if !ok {
                        (STATUS_SHARD_TAMPER, Vec::new())
                    } else if let Some(inv) = gf.invert4(mat) {
                        let mut rec = vec![0_u8; 4 * slen];
                        for r in 0..4 {
                            for i in 0..slen {
                                let mut v = 0_u8;
                                for c in 0..4 {
                                    v ^= gf.mul(inv[r * 4 + c], data[c * slen + i]);
                                }
                                rec[r * slen + i] = v;
                            }
                        }
                        (STATUS_OK, rec)
                    } else {
                        (STATUS_SHARD_TAMPER, Vec::new())
                    }
                }
            }
            (VOMW, 30) => {
                let nb = rd_u32(&req, 0) as usize;
                let dt = i64::from(rd_i32(&req, 4));
                let grav = i64::from(rd_i32(&req, 8));
                let mut out = Vec::with_capacity(12 + nb * 8);
                out.extend_from_slice(&(nb as u32).to_le_bytes());
                out.extend_from_slice(&0_u64.to_le_bytes());
                let mut h = FNV_OFF;
                for i in 0..nb {
                    let o = 12 + i * 12;
                    let py = i64::from(rd_i32(&req, o));
                    let vy = i64::from(rd_i32(&req, o + 4));
                    let fy = i64::from(rd_i32(&req, o + 8));
                    let mut nvy = vy + (grav * dt) / 65536;
                    let mut npy = py + (nvy * dt) / 65536;
                    if npy < fy {
                        npy = fy;
                        nvy = 0;
                    }
                    let pv =
                        u64::from((npy as i32) as u32) | (u64::from((nvy as i32) as u32) << 32);
                    h = fnv_step(h, pv);
                    out.extend_from_slice(&pv.to_le_bytes());
                }
                out[4..12].copy_from_slice(&h.to_le_bytes());
                (STATUS_OK, out)
            }
            (VOMW, 31) => {
                let nq = rd_u32(&req, 0) as usize;
                let mut out = Vec::with_capacity(4 + nq * 4);
                out.extend_from_slice(&(nq as u32).to_le_bytes());
                for i in 0..nq {
                    let o = 4 + i * 20;
                    let sz = i64::from(rd_i32(&req, o));
                    let tz = i64::from(rd_i32(&req, o + 4));
                    let wz = i64::from(rd_i32(&req, o + 8));
                    let rd = i64::from(rd_i32(&req, o + 12));
                    let role = rd_u32(&req, o + 16);
                    let res = if role == 1 {
                        tz
                    } else {
                        let stop = wz - rd;
                        if sz <= stop && tz > stop {
                            stop
                        } else {
                            tz
                        }
                    };
                    out.extend_from_slice(&(res as i32).to_le_bytes());
                }
                (STATUS_OK, out)
            }
            (VOMW, 32) => {
                let total = u64::from(rd_u32(&req, 0)) + u64::from(rd_u32(&req, 4));
                if total >= 80_000 {
                    (STATUS_WATT_EXCEEDED, Vec::new())
                } else {
                    (STATUS_OK, (total as u32).to_le_bytes().to_vec())
                }
            }
            (VOMC, 40) => {
                let n_ent = u64::from(rd_u32(&req, 0));
                let btick = u64::from(rd_u32(&req, 4));
                let bid = u64::from(rd_u32(&req, 8));
                let midx = u64::from(rd_u32(&req, 12));
                if n_ent == 0 || n_ent > 256 {
                    (STATUS_INVALID_EXTENTS, Vec::new())
                } else {
                    let pure_eval = |eid: u64, tick: u64, delta: u64| {
                        let h = fnv_step(fnv_step(FNV_OFF, eid), tick ^ delta);
                        fnv_step(h, eid.wrapping_mul(131).wrapping_add(delta))
                    };
                    let mut hits = 0_u32;
                    let mut h = fnv_step(FNV_OFF, bid);
                    for e in 0..n_ent {
                        if e == midx {
                            h = fnv_step(h, pure_eval(e, btick, bid + 1));
                        } else {
                            hits += 1;
                            h = fnv_step(h, pure_eval(e, btick, 0));
                        }
                    }
                    let mut out = Vec::with_capacity(16);
                    out.extend_from_slice(&hits.to_le_bytes());
                    out.extend_from_slice(&(n_ent as u32).to_le_bytes());
                    out.extend_from_slice(&h.to_le_bytes());
                    (STATUS_OK, out)
                }
            }
            (VOMC, 41) => {
                let sd = rd_u32(&req, 0);
                let ne = rd_u32(&req, 4);
                let src = format!(
                    "om2\nnote Auto-generated Futamura Zero-Data-RAM Verdant Cartridge\nfn main to int\n  acc = ulong {sd}\n  acc = mul (xor acc ulong {ne}) ulong 1099511628211\n  if eq acc ulong 0\n    ret int 1\n  end\n  ret int 0\nend\n"
                );
                (STATUS_OK, src.into_bytes())
            }
            (VOMR, 7) => {
                let w = rd_u32(&req, 0) as usize;
                let h_px = rd_u32(&req, 4) as usize;
                let y0 = rd_u32(&req, 8) as usize;
                let y1 = rd_u32(&req, 12) as usize;
                let ntri = rd_u32(&req, 16) as usize;
                if w == 0
                    || h_px == 0
                    || w % 16 != 0
                    || h_px % 16 != 0
                    || y0 >= y1
                    || y1 > h_px
                    || y0 % 16 != 0
                    || y1 % 16 != 0
                {
                    (STATUS_INVALID_EXTENTS, Vec::new())
                } else {
                    let bh = y1 - y0;
                    let mut fb = vec![0_u8; w * bh * 4];
                    let mut depth = vec![65535_i32; w * bh];
                    for ry in 0..bh {
                        let gy = (y0 + ry) as i64;
                        let sr = (22 + gy / 4).clamp(0, 255) as u8;
                        let sg = (36 + gy / 3).clamp(0, 255) as u8;
                        let sb = (58 + gy / 2).clamp(0, 255) as u8;
                        for px in 0..w {
                            let o = (ry * w + px) * 4;
                            fb[o] = sr;
                            fb[o + 1] = sg;
                            fb[o + 2] = sb;
                            fb[o + 3] = 255;
                        }
                    }
                    let edge = |ax: i64, ay: i64, bx: i64, by: i64, cx: i64, cy: i64| {
                        (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
                    };
                    for t in 0..ntri {
                        let o = 20 + t * 64;
                        let x0 = i64::from(rd_i32(&req, o));
                        let ty0 = i64::from(rd_i32(&req, o + 4));
                        let z0 = i64::from(rd_i32(&req, o + 8));
                        let x1 = i64::from(rd_i32(&req, o + 12));
                        let ty1 = i64::from(rd_i32(&req, o + 16));
                        let z1 = i64::from(rd_i32(&req, o + 20));
                        let x2 = i64::from(rd_i32(&req, o + 24));
                        let ty2 = i64::from(rd_i32(&req, o + 28));
                        let z2 = i64::from(rd_i32(&req, o + 32));
                        let u0 = i64::from(rd_i32(&req, o + 36));
                        let v0 = i64::from(rd_i32(&req, o + 40));
                        let u1 = i64::from(rd_i32(&req, o + 44));
                        let v1 = i64::from(rd_i32(&req, o + 48));
                        let u2 = i64::from(rd_i32(&req, o + 52));
                        let v2 = i64::from(rd_i32(&req, o + 56));
                        let mat = (rd_u32(&req, o + 60) & 15) as usize;
                        let area = edge(x0, ty0, x1, ty1, x2, ty2);
                        if area <= 0 {
                            continue;
                        }
                        for py in y0..y1 {
                            for px in 0..w {
                                let w0 = edge(x1, ty1, x2, ty2, px as i64, py as i64);
                                let w1 = edge(x2, ty2, x0, ty0, px as i64, py as i64);
                                let w2 = area - w0 - w1;
                                if w0 < 0 || w1 < 0 || w2 < 0 {
                                    continue;
                                }
                                let zv = ((w0 * z0 + w1 * z1 + w2 * z2) / area) as i32;
                                let pidx = (py - y0) * w + px;
                                if zv >= depth[pidx] {
                                    continue;
                                }
                                depth[pidx] = zv;
                                let uq = (((w0 * u0 + w1 * u1 + w2 * u2) / area) as usize) & 15;
                                let vq = (((w0 * v0 + w1 * v1 + w2 * v2) / area) as usize) & 15;
                                let ax = (mat & 3) * 16 + uq;
                                let ay = (mat >> 2) * 16 + vq;
                                let aoff = (ay * 64 + ax) * 4;
                                let lit = (255 - i64::from(zv) / 16).max(72);
                                let poff = pidx * 4;
                                fb[poff] =
                                    ((i64::from(atlas[aoff]) * lit) / 255).clamp(0, 255) as u8;
                                fb[poff + 1] =
                                    ((i64::from(atlas[aoff + 1]) * lit) / 255).clamp(0, 255) as u8;
                                fb[poff + 2] =
                                    ((i64::from(atlas[aoff + 2]) * lit) / 255).clamp(0, 255) as u8;
                                fb[poff + 3] = 255;
                            }
                        }
                    }
                    let h = fb
                        .iter()
                        .fold(FNV_OFF, |acc, &b| fnv_step(acc, u64::from(b)));
                    let tiles = ((w / 16) * (bh / 16)) as u32;
                    let mut out = Vec::with_capacity(12 + fb.len());
                    out.extend_from_slice(&tiles.to_le_bytes());
                    out.extend_from_slice(&h.to_le_bytes());
                    out.extend_from_slice(&fb);
                    (STATUS_OK, out)
                }
            }
            (VOMR, 8) => {
                let nm = rd_u32(&req, 0) as usize;
                let sse_min = rd_i32(&req, 4);
                let mut vis = 0_u32;
                let mut flags = Vec::with_capacity(nm);
                for i in 0..nm {
                    let o = 8 + i * 24;
                    let cz = rd_i32(&req, o + 8);
                    let rad = rd_i32(&req, o + 12);
                    let cone = rd_i32(&req, o + 16);
                    let sse = rd_i32(&req, o + 20);
                    let keep = u32::from(cz + rad >= 0 && cone >= -200 && sse >= sse_min);
                    vis += keep;
                    flags.push(keep);
                }
                let mut out = Vec::with_capacity(8 + nm * 4);
                out.extend_from_slice(&(nm as u32).to_le_bytes());
                out.extend_from_slice(&vis.to_le_bytes());
                for f in flags {
                    out.extend_from_slice(&f.to_le_bytes());
                }
                (STATUS_OK, out)
            }
            (VOML, 10) => {
                let c = rd_u32(&req, 0) as usize;
                let d = rd_u32(&req, 4) as usize;
                let dec_q = i64::from(rd_i32(&req, 8));
                let bet_q = i64::from(rd_i32(&req, 12));
                if c < 4 {
                    (STATUS_SERIAL_REFUSED, Vec::new())
                } else {
                    let mut st = vec![0_i64; d];
                    let kbase = 16;
                    let vbase = 16 + c * d * 4;
                    for t in 0..c {
                        for j in 0..d {
                            let kv = i64::from(rd_i32(&req, kbase + (t * d + j) * 4));
                            let vv = i64::from(rd_i32(&req, vbase + (t * d + j) * 4));
                            let pred = (kv * st[j]) / 32768;
                            let err = vv - pred;
                            st[j] = (dec_q * st[j] + bet_q * err) / 32768;
                        }
                    }
                    let mut h = FNV_OFF;
                    let mut out = Vec::with_capacity(16 + d * 8);
                    out.extend_from_slice(&(c as u32).to_le_bytes());
                    out.extend_from_slice(&(d as u32).to_le_bytes());
                    out.extend_from_slice(&0_u64.to_le_bytes());
                    for &v in &st {
                        h = fnv_step(h, v as u64);
                        out.extend_from_slice(&v.to_le_bytes());
                    }
                    out[8..16].copy_from_slice(&h.to_le_bytes());
                    (STATUS_OK, out)
                }
            }
            (VOML, 12) => {
                let b = rd_u32(&req, 0) as usize;
                let k = rd_u32(&req, 4) as usize;
                let d = rd_u32(&req, 8) as usize;
                let v = rd_u32(&req, 12) as usize;
                let sig = rd_u64(&req, 16);
                if k < 4 {
                    (STATUS_SERIAL_REFUSED, Vec::new())
                } else {
                    let rows = b * k;
                    let mut off = 24;
                    let mut acts = Vec::with_capacity(rows * d);
                    for _ in 0..(rows * d) {
                        acts.push(rd_i32(&req, off));
                        off += 4;
                    }
                    let mut wgts = Vec::with_capacity(v * d);
                    let mut wh = FNV_OFF;
                    for _ in 0..(v * d) {
                        let wv = rd_i32(&req, off);
                        wgts.push(wv);
                        wh = fnv_step(wh, u64::from(wv as u32));
                        off += 4;
                    }
                    if wh != sig {
                        (STATUS_STRAND_TAMPER, Vec::new())
                    } else {
                        let mut drf = Vec::with_capacity(rows);
                        for _ in 0..rows {
                            drf.push(rd_u32(&req, off));
                            off += 4;
                        }
                        let mut logits = vec![0_i64; rows * v];
                        for r in 0..rows {
                            for c in 0..v {
                                let mut acc = 0_i64;
                                for j in 0..d {
                                    acc += i64::from(acts[r * d + j]) * i64::from(wgts[c * d + j]);
                                }
                                logits[r * v + c] = acc;
                            }
                        }
                        let mut h = FNV_OFF;
                        let mut tot_acc = 0_u32;
                        let mut out_acc = vec![0_u32; b];
                        let mut out_toks = vec![0_u32; b * (k + 1)];
                        for di in 0..b {
                            let mut acc_cnt = 0_usize;
                            let mut matched = true;
                            for ki in 0..k {
                                let r = di * k + ki;
                                let mut best_c = 0_usize;
                                let mut best_v = logits[r * v];
                                for c in 1..v {
                                    if logits[r * v + c] > best_v {
                                        best_v = logits[r * v + c];
                                        best_c = c;
                                    }
                                }
                                h = fnv_step(h, best_c as u64);
                                if matched {
                                    out_toks[di * (k + 1) + acc_cnt] = best_c as u32;
                                    acc_cnt += 1;
                                    if (best_c as u32) != drf[r] {
                                        matched = false;
                                    }
                                }
                            }
                            if matched {
                                let last_r = di * k + (k - 1);
                                let bv = (logits[last_r * v] as u64) & 0xffff_ffff;
                                out_toks[di * (k + 1) + acc_cnt] = (bv % (v as u64)) as u32;
                                acc_cnt += 1;
                            }
                            out_acc[di] = acc_cnt as u32;
                            tot_acc += acc_cnt as u32;
                            h = fnv_step(h, acc_cnt as u64);
                        }
                        let mut out = Vec::with_capacity(20 + (b + out_toks.len()) * 4);
                        out.extend_from_slice(&(b as u32).to_le_bytes());
                        out.extend_from_slice(&(k as u32).to_le_bytes());
                        out.extend_from_slice(&tot_acc.to_le_bytes());
                        out.extend_from_slice(&h.to_le_bytes());
                        for a in out_acc {
                            out.extend_from_slice(&a.to_le_bytes());
                        }
                        for t in out_toks {
                            out.extend_from_slice(&(256 + t).to_le_bytes());
                        }
                        (STATUS_OK, out)
                    }
                }
            }
            _ => (STATUS_UNKNOWN_OP, Vec::new()),
        };

        if send(&mut stdout, magic, st, &body).is_err() {
            break;
        }
    }
}
