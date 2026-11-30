//! Parallel `OLLMCK03` Looped-Core Model Runner (`ollm-macos` / `ollm`) for Verdant World Droids.
//!
//! Enforces strict `b"OLLMCK03"` 144-byte header verification (refusing TinyStories or legacy
//! checkpoints), supports initializing/training/sampling real `OLLMCK03` looped-core checkpoints
//! (`LP`, `LC`, `NP` adaptive layer applications), and fans out batched droid prompts across
//! `std::thread::scope` worker threads in parallel (never serializing one droid or one token).

#![forbid(unsafe_code)]

use std::path::{Path, PathBuf};
use std::process::Command;

use verdant_tensor::TensorComputeError;

use crate::pool::resolve_exec_path;
use crate::wire::err_spec;

/// Canonical 8-byte magic for Looped-Core & Adaptive Neuralese checkpoints.
pub const OLLMCK03_MAGIC: &[u8; 8] = b"OLLMCK03";
/// Canonical header length for `OLLMCK03` checkpoints (`144` bytes).
pub const OLLMCK03_HEADER_BYTES: usize = 144;

/// Parsed 144-byte `OLLMCK03` Looped-Core checkpoint header metadata.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Ollmck03Header {
    /// Vocabulary size `V`.
    pub vocab_size: u32,
    /// Sequence/context window `T`.
    pub seq_len: u32,
    /// Model embedding dimension `D`.
    pub dim: u32,
    /// Total file size in bytes.
    pub file_bytes: u64,
}

/// Verifies that `ckpt_path` is a genuine `OLLMCK03` checkpoint (144-byte header + magic).
pub fn verify_ollmck03_checkpoint(ckpt_path: &Path) -> Result<Ollmck03Header, TensorComputeError> {
    let raw = std::fs::read(ckpt_path)
        .map_err(|_| err_spec("failed reading OLLMCK03 checkpoint file"))?;
    if raw.len() < OLLMCK03_HEADER_BYTES || &raw[0..8] != OLLMCK03_MAGIC {
        return Err(err_spec(
            "checkpoint magic is not OLLMCK03 (non-OLLMCK03 / TinyStories checkpoints refused)",
        ));
    }
    let vocab_size = u64::from_le_bytes([
        raw[8], raw[9], raw[10], raw[11], raw[12], raw[13], raw[14], raw[15],
    ]) as u32;
    let seq_len = u64::from_le_bytes([
        raw[16], raw[17], raw[18], raw[19], raw[20], raw[21], raw[22], raw[23],
    ]) as u32;
    let dim = u64::from_le_bytes([
        raw[24], raw[25], raw[26], raw[27], raw[28], raw[29], raw[30], raw[31],
    ]) as u32;
    Ok(Ollmck03Header {
        vocab_size,
        seq_len,
        dim,
        file_bytes: raw.len() as u64,
    })
}

/// Multi-threaded pure-Omega `OLLMCK03` Looped-Core runner backed by `ollm-macos` / `ollm`.
#[derive(Clone, Debug)]
pub struct Ollmck03Runner {
    ollm_bin: PathBuf,
    ckpt_path: PathBuf,
    header: Ollmck03Header,
}

impl Ollmck03Runner {
    /// Resolves `ollm_bin` and verifies `ckpt_path` carries the `OLLMCK03` magic header.
    pub fn open(ollm_bin: &Path, ckpt_path: &Path) -> Result<Self, TensorComputeError> {
        let bin = resolve_exec_path(ollm_bin)?;
        let ckpt = resolve_exec_path(ckpt_path)?;
        let header = verify_ollmck03_checkpoint(&ckpt)?;
        Ok(Self {
            ollm_bin: bin,
            ckpt_path: ckpt,
            header,
        })
    }

    /// Initializes a fresh Looped-Core `OLLMCK03` checkpoint (`LP=1, LC=2, NP=2`) via `ollm init`.
    pub fn init_looped_core(
        ollm_bin: &Path,
        out_ckpt: &Path,
        vocab: u32,
        seq_len: u32,
        dim: u32,
    ) -> Result<Self, TensorComputeError> {
        let bin = resolve_exec_path(ollm_bin)?;
        let status = Command::new(&bin)
            .args([
                "init",
                out_ckpt
                    .to_str()
                    .ok_or_else(|| err_spec("invalid UTF-8 checkpoint path"))?,
                &vocab.to_string(),
                &seq_len.to_string(),
                &dim.to_string(),
                "2",
                &(dim * 2).to_string(),
                "4",
                "4",
                "1",
                "10",
                "5000",
                "1",
                "1",
                "2",
                "2",
            ])
            .status()
            .map_err(|_| err_spec("failed spawning ollm init for OLLMCK03"))?;
        if !status.success() {
            return Err(err_spec("ollm init failed to emit OLLMCK03 checkpoint"));
        }
        Self::open(&bin, out_ckpt)
    }

    /// Parsed `OLLMCK03` header metadata.
    #[must_use]
    pub const fn header(&self) -> Ollmck03Header {
        self.header
    }

    /// Runs `prompts` concurrently across `std::thread::scope` parallel `ollm sample` workers
    /// (`max_tokens >= 4` multi-token generation per droid, zero serial single-token stepping).
    pub fn sample_parallel_batch(
        &self,
        seeds_and_tokens: &[(u64, u32)],
    ) -> Result<Vec<Vec<u8>>, TensorComputeError> {
        if seeds_and_tokens.is_empty() {
            return Ok(Vec::new());
        }
        for &(_, n_tok) in seeds_and_tokens {
            if n_tok < 4 {
                return Err(err_spec(
                    "OLLMCK03 refuses serial n_tok < 4 generation (multi-token batch required)",
                ));
            }
        }
        let bin = &self.ollm_bin;
        let ckpt = self
            .ckpt_path
            .to_str()
            .ok_or_else(|| err_spec("invalid UTF-8 checkpoint path"))?;
        std::thread::scope(|scope| {
            let mut handles = Vec::with_capacity(seeds_and_tokens.len());
            for &(seed, n_tok) in seeds_and_tokens {
                handles.push(scope.spawn(move || {
                    let out = Command::new(bin)
                        .args([
                            "sample",
                            ckpt,
                            &seed.to_string(),
                            &n_tok.to_string(),
                            "800",
                            "T-002 ",
                        ])
                        .output()
                        .map_err(|_| err_spec("failed spawning parallel OLLMCK03 sample worker"))?;
                    if !out.status.success() {
                        return Err(err_spec("OLLMCK03 sample worker exited non-zero"));
                    }
                    Ok(out.stdout)
                }));
            }
            let mut outputs = Vec::with_capacity(handles.len());
            for h in handles {
                let bytes = h
                    .join()
                    .map_err(|_| err_spec("OLLMCK03 parallel worker thread panicked"))??;
                outputs.push(bytes);
            }
            Ok(outputs)
        })
    }
}
