//! Portable worker resolution for `verdant-omega` integration tests.
//!
//! Resolution order (zero machine-local hardcoded paths, zero silent skips):
//! 1. Explicit `VERDANT_OMEGA_BIN_DIR` (or `VERDANT_OMEGA_OLLM_BIN` for `ollm`):
//!    missing configured executables fail closed immediately.
//! 2. Locked `omc` compiler (`OMC` or `$HOME/.local/bin/omc`) verified via
//!    `verdant_omega::verify_locked_omc`, compiling `om/workers/<stem>.om` on demand
//!    (unless `VERDANT_OMEGA_FORCE_FIXTURE=1` is set).
//! 3. Portable `#![forbid(unsafe_code)]` wire-protocol fixture binary compiled once via
//!    `RUSTC` so CI and developer machines without `omc` execute every multi-worker pool,
//!    bit-exact parity, and refusal assertion.

#![forbid(unsafe_code)]
#![allow(dead_code)]

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

use verdant_omega::{sha256_hex, verify_locked_omc};

static FIXTURE_BIN: OnceLock<PathBuf> = OnceLock::new();

/// Computes a content-addressed cache key binding both the compiler binary bytes and worker input bytes.
pub fn worker_cache_key_for_bytes(omc_bytes: &[u8], input_bytes: &[u8]) -> String {
    let mut combined = Vec::with_capacity(omc_bytes.len() + 1 + input_bytes.len());
    combined.extend_from_slice(omc_bytes);
    combined.push(0xff);
    combined.extend_from_slice(input_bytes);
    sha256_hex(&combined)[..16].to_owned()
}

/// Resolves `bin_name` inside an explicit directory; fails closed if missing.
pub fn resolve_from_explicit_dir(dir: &Path, bin_name: &str) -> Result<PathBuf, String> {
    let candidates = [
        dir.join(bin_name),
        dir.join(format!("{bin_name}-macos")),
        dir.join(format!("{bin_name}-linux-aarch64")),
        dir.join(format!("{bin_name}.exe")),
    ];
    for c in &candidates {
        if c.is_file() {
            return Ok(c.clone());
        }
    }
    Err(format!(
        "configured worker `{bin_name}` not found in {}",
        dir.display()
    ))
}

fn find_locked_omc() -> Option<PathBuf> {
    if std::env::var("VERDANT_OMEGA_FORCE_FIXTURE").as_deref() == Ok("1") {
        return None;
    }
    if let Ok(explicit) = std::env::var("OMC") {
        let p = PathBuf::from(&explicit);
        if verify_locked_omc(&p).is_ok() {
            return Some(p);
        }
        return None;
    }
    let home = std::env::var("HOME").ok()?;
    let default_omc = PathBuf::from(home).join(".local/bin/omc");
    if default_omc.is_file() && verify_locked_omc(&default_omc).is_ok() {
        return Some(default_omc);
    }
    None
}

fn compile_om_worker(omc: &Path, bin_name: &str, om_stem: &str) -> Result<PathBuf, String> {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let src_path = manifest_dir
        .join("../../om/workers")
        .join(format!("{om_stem}.om"));
    let src = std::fs::read_to_string(&src_path)
        .map_err(|e| format!("failed reading {}: {e}", src_path.display()))?;

    let out_dir = std::env::temp_dir().join("verdant_omega_om_workers");
    std::fs::create_dir_all(&out_dir).map_err(|e| format!("create_dir_all failed: {e}"))?;

    let mut input = Vec::with_capacity(src.len() + 32);
    if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        input.extend_from_slice(b"target a64macos\n");
    }
    input.extend_from_slice(src.as_bytes());

    let omc_bytes = std::fs::read(omc)
        .map_err(|e| format!("failed reading locked omc {}: {e}", omc.display()))?;
    let cache_key = worker_cache_key_for_bytes(&omc_bytes, &input);
    let out_bin = out_dir.join(format!("{bin_name}-{cache_key}"));
    if out_bin.is_file() {
        return Ok(out_bin);
    }

    let tmp_bin = out_dir.join(format!("{bin_name}-{cache_key}.tmp.{}", std::process::id()));

    let mut child = Command::new(omc)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("failed spawning locked omc: {e}"))?;
    {
        use std::io::Write;
        let mut stdin = child.stdin.take().ok_or("omc stdin unavailable")?;
        stdin
            .write_all(&input)
            .map_err(|e| format!("failed piping .om source to omc: {e}"))?;
    }
    let output = child
        .wait_with_output()
        .map_err(|e| format!("failed waiting on omc: {e}"))?;
    if !output.status.success() || output.stdout.is_empty() {
        return Err(format!(
            "locked omc failed compiling {om_stem}.om: {}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }
    std::fs::write(&tmp_bin, &output.stdout)
        .map_err(|e| format!("failed writing compiled worker: {e}"))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&tmp_bin, std::fs::Permissions::from_mode(0o755))
            .map_err(|e| format!("chmod failed: {e}"))?;
    }
    if cfg!(target_os = "macos") {
        let _ = Command::new("codesign")
            .args(["-s", "-", "-f"])
            .arg(&tmp_bin)
            .output();
    }
    let _ = std::fs::rename(&tmp_bin, &out_bin);
    if out_bin.is_file() {
        Ok(out_bin)
    } else {
        Err(format!("compiled worker missing at {}", out_bin.display()))
    }
}

fn ensure_portable_fixture_bin() -> PathBuf {
    FIXTURE_BIN
        .get_or_init(|| {
            let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
            let fixture_src = manifest_dir.join("tests/support/fixture_worker.rs");
            let out_dir = std::env::temp_dir().join("verdant_omega_fixture_bin");
            std::fs::create_dir_all(&out_dir).expect("create fixture temp dir");
            let exe_name = if cfg!(windows) {
                "verdant-omega-fixture-v1.exe"
            } else {
                "verdant-omega-fixture-v1"
            };
            let out_bin = out_dir.join(exe_name);
            let tmp_bin = out_dir.join(format!("fixture.{}.tmp", std::process::id()));
            let rustc = std::env::var("RUSTC").unwrap_or_else(|_| "rustc".to_string());
            let status = Command::new(&rustc)
                .args(["--edition=2021", "-O", "-o"])
                .arg(&tmp_bin)
                .arg(&fixture_src)
                .status()
                .expect("spawn rustc for portable worker fixture");
            assert!(
                status.success(),
                "failed compiling portable worker fixture {}",
                fixture_src.display()
            );
            let _ = std::fs::rename(&tmp_bin, &out_bin);
            if !out_bin.is_file() {
                panic!("portable worker fixture missing at {}", out_bin.display());
            }
            out_bin
        })
        .clone()
}

/// Resolves a framed binary worker executable (`verdant-mesh`, `verdant-world`,
/// `verdant-cartridge`, `verdant-uhd-pbr`, `verdant-llm-worker`). Never skips.
pub fn resolve_worker_bin(bin_name: &str, om_stem: &str) -> PathBuf {
    if let Ok(dir) = std::env::var("VERDANT_OMEGA_BIN_DIR") {
        return resolve_from_explicit_dir(Path::new(&dir), bin_name)
            .unwrap_or_else(|e| panic!("VERDANT_OMEGA_BIN_DIR prerequisite error: {e}"));
    }
    if cfg!(any(
        all(target_os = "macos", target_arch = "aarch64"),
        all(target_os = "linux", target_arch = "aarch64")
    )) {
        if let Some(omc) = find_locked_omc() {
            return compile_om_worker(&omc, bin_name, om_stem)
                .unwrap_or_else(|e| panic!("locked omc worker build failed: {e}"));
        }
    }
    ensure_portable_fixture_bin()
}

/// Resolves the `OLLMCK03` Looped-Core executable (`ollm`). Never skips.
pub fn resolve_ollm_bin() -> PathBuf {
    if let Ok(explicit) = std::env::var("VERDANT_OMEGA_OLLM_BIN") {
        let p = PathBuf::from(&explicit);
        assert!(
            p.is_file(),
            "VERDANT_OMEGA_OLLM_BIN prerequisite missing: {}",
            p.display()
        );
        return p;
    }
    if std::env::var("VERDANT_OMEGA_FORCE_FIXTURE").as_deref() != Ok("1") {
        if let Ok(home) = std::env::var("HOME") {
            let candidates = [
                PathBuf::from(&home).join(".local/opt/omega-helix/bin/ollm-macos"),
                PathBuf::from(&home).join(".local/opt/omega-helix/bin/ollm"),
            ];
            for c in candidates {
                if c.is_file() {
                    return c;
                }
            }
        }
    }
    ensure_portable_fixture_bin()
}
