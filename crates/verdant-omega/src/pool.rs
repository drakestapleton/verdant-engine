//! Sharded `N`-worker persistent process pool (`OmegaWorkerPool`) eliminating serial single-pipe
//! bottlenecks while maintaining `#![forbid(unsafe_code)]` and deterministic canonical merge order.

#![forbid(unsafe_code)]

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::Mutex;

use verdant_tensor::TensorComputeError;

use crate::wire::{decode_frame_header, err_spec, HEADER_BYTES, STATUS_OK};

/// A single persistent pure-Omega child worker attached over binary `stdin`/`stdout`.
pub struct OmegaWorkerShard {
    child: Child,
    stdin: ChildStdin,
    stdout: ChildStdout,
}

impl OmegaWorkerShard {
    /// Spawns one persistent pure-Omega executable (resolving relative paths before `Command::new`).
    pub fn spawn(binary_path: &Path) -> Result<Self, TensorComputeError> {
        let resolved = resolve_exec_path(binary_path)?;
        let mut child = Command::new(&resolved)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| err_spec("failed to spawn pure-Omega worker binary"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| err_spec("worker stdin unavailable"))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| err_spec("worker stdout unavailable"))?;
        Ok(Self {
            child,
            stdin,
            stdout,
        })
    }

    /// Sends one framed binary request and returns `(status_code, response_payload)`.
    pub fn round_trip(
        &mut self,
        expected_magic: u32,
        header: &[u8; HEADER_BYTES],
        payload: &[u8],
    ) -> Result<(u32, Vec<u8>), TensorComputeError> {
        self.stdin
            .write_all(header)
            .and_then(|()| self.stdin.write_all(payload))
            .and_then(|()| self.stdin.flush())
            .map_err(|_| err_spec("failed writing request to Omega worker pipe"))?;
        let mut rhdr = [0_u8; HEADER_BYTES];
        self.stdout
            .read_exact(&mut rhdr)
            .map_err(|_| err_spec("failed reading response header from Omega worker pipe"))?;
        let (magic, status, rlen) = decode_frame_header(&rhdr);
        if magic != expected_magic {
            return Err(err_spec("unexpected magic in Omega worker response"));
        }
        let mut body = vec![0_u8; rlen as usize];
        if rlen > 0 {
            self.stdout
                .read_exact(&mut body)
                .map_err(|_| err_spec("failed reading response payload from Omega worker pipe"))?;
        }
        Ok((status, body))
    }

    /// Convenience wrapper requiring `STATUS_OK`.
    pub fn call_ok(
        &mut self,
        expected_magic: u32,
        header: &[u8; HEADER_BYTES],
        payload: &[u8],
    ) -> Result<Vec<u8>, TensorComputeError> {
        let (status, body) = self.round_trip(expected_magic, header, payload)?;
        if status != STATUS_OK {
            return Err(err_spec("Omega worker returned non-zero refusal status"));
        }
        Ok(body)
    }
}

impl Drop for OmegaWorkerShard {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// Multi-threaded pool of `W` persistent pure-Omega worker processes driven via `std::thread::scope`.
pub struct OmegaWorkerPool {
    shards: Vec<Mutex<OmegaWorkerShard>>,
}

impl OmegaWorkerPool {
    /// Spawns `worker_count` persistent worker shards (defaults to `available_parallelism` if `0`).
    pub fn spawn(binary_path: &Path, worker_count: usize) -> Result<Self, TensorComputeError> {
        let count = if worker_count == 0 {
            std::thread::available_parallelism()
                .map(std::num::NonZeroUsize::get)
                .unwrap_or(4)
        } else {
            worker_count
        };
        let mut shards = Vec::with_capacity(count);
        for _ in 0..count {
            shards.push(Mutex::new(OmegaWorkerShard::spawn(binary_path)?));
        }
        Ok(Self { shards })
    }

    /// Number of live parallel worker shards in this pool.
    #[must_use]
    pub fn worker_count(&self) -> usize {
        self.shards.len()
    }

    /// Fans `chunks` out concurrently across all `W` persistent pure-Omega worker processes
    /// and reassembles outputs in canonical `chunk_idx` order for bit-exact determinism.
    pub fn execute_sharded<Req, Resp, F>(
        &self,
        chunks: &[Req],
        f: F,
    ) -> Result<Vec<Resp>, TensorComputeError>
    where
        Req: Sync,
        Resp: Send,
        F: Fn(&mut OmegaWorkerShard, usize, &Req) -> Result<Resp, TensorComputeError> + Sync,
    {
        if chunks.is_empty() {
            return Ok(Vec::new());
        }
        let n_shards = self.shards.len();
        std::thread::scope(|scope| {
            let mut handles = Vec::with_capacity(chunks.len());
            for (idx, req) in chunks.iter().enumerate() {
                let shard_lock = &self.shards[idx % n_shards];
                let func = &f;
                handles.push(scope.spawn(move || {
                    let mut guard = shard_lock
                        .lock()
                        .map_err(|_| err_spec("Omega worker shard mutex poisoned"))?;
                    func(&mut guard, idx, req)
                }));
            }
            let mut results = Vec::with_capacity(handles.len());
            for h in handles {
                let item = h
                    .join()
                    .map_err(|_| err_spec("Omega worker dispatch thread panicked"))??;
                results.push(item);
            }
            Ok(results)
        })
    }
}

/// Resolves relative executable paths against `current_dir` before `Command::new` (`PATH` safety).
pub fn resolve_exec_path(path: &Path) -> Result<PathBuf, TensorComputeError> {
    let abs = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir()
            .map_err(|_| err_spec("failed reading current_dir"))?
            .join(path)
    };
    std::fs::canonicalize(&abs)
        .map_err(|_| err_spec("pure-Omega worker binary path does not exist"))
}
