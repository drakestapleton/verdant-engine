// Multi-Web-Worker Browser Pool for Verdant Engine (VE-84).
// Eliminates single-worker serialization by sharding 16x16 UHD tile bands, 64-tri meshlet
// culling, and batched MTP-4 world-droid turns across min(hardwareConcurrency, 8) workers.

export class VerdantWorkerPool {
  constructor(workerUrl, workerCount = 0) {
    const hw = typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4;
    this.workerCount = Math.max(1, Math.min(8, workerCount || hw));
    this.workerUrl = workerUrl;
    this.workers = [];
    this.nextId = 1;
    this.pending = new Map();
  }

  init() {
    if (this.workers.length > 0 || typeof Worker === 'undefined') {
      return this.workers.length;
    }
    for (let i = 0; i < this.workerCount; i += 1) {
      const w = new Worker(this.workerUrl, { type: 'module' });
      w.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || typeof msg.poolReqId !== 'number') return;
        const entry = this.pending.get(msg.poolReqId);
        if (!entry) return;
        this.pending.delete(msg.poolReqId);
        if (msg.error) entry.reject(new Error(String(msg.error)));
        else entry.resolve(msg.payload);
      };
      this.workers.push(w);
    }
    return this.workers.length;
  }

  // Fans tile bands or droid shards across all workers concurrently and returns results in canonical order.
  dispatchParallel(shards, transferablesFn = null) {
    if (shards.length === 0) return Promise.resolve([]);
    if (this.workers.length === 0) {
      throw new Error('VerdantWorkerPool not initialized');
    }
    const jobs = shards.map((payload, idx) => {
      const worker = this.workers[idx % this.workers.length];
      const poolReqId = this.nextId++;
      return new Promise((resolve, reject) => {
        this.pending.set(poolReqId, { resolve, reject });
        const xfer = transferablesFn ? transferablesFn(payload) : [];
        worker.postMessage({ poolReqId, shardIndex: idx, payload }, xfer);
      });
    });
    return Promise.all(jobs);
  }

  // Computes tile-row bands [y0, y1) aligned to 16px tiles across workerCount workers.
  static planTileBands(heightPx, workerCount) {
    if (heightPx <= 0 || heightPx % 16 !== 0) {
      throw new RangeError('heightPx must be a positive multiple of 16');
    }
    const tileRows = heightPx / 16;
    const count = Math.max(1, Math.min(workerCount, tileRows));
    const bands = [];
    for (let i = 0; i < count; i += 1) {
      const r0 = Math.floor((i * tileRows) / count);
      const r1 = Math.floor(((i + 1) * tileRows) / count);
      if (r0 < r1) bands.push({ y0: r0 * 16, y1: r1 * 16 });
    }
    return bands;
  }

  terminate() {
    for (const w of this.workers) w.terminate();
    this.workers = [];
    this.pending.clear();
  }
}
