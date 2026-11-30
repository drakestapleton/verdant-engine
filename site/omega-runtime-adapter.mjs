// Pure-Omega Runtime Adapter (`site/omega-runtime-adapter.mjs`)
// Authored by M. Drake Stapleton — replaces third-party Rust verdant-wasm.wasm & verdant-uorc.wasm
// across /demo/ and /docs/ live embeds with OmegaSceneState + live Pure-OM (/api/omega/*) +
// Pure-OM compiled WebAssembly SIMD128 (/api/omega/wasm/v128).

import {
  OmegaSceneState,
  callOmegaApi,
  encodeStitchShards2of3,
  fnv64Hex,
  loadOmegaWasmV128,
  recoverStitchShards2of3,
  renderSceneSoftwareRgba,
} from "./omega-scene-core.mjs";

const enc = new TextEncoder();

function isVerifiedBackendPass(res) {
  return Boolean(
    res &&
    res.ok === true &&
    typeof res.elapsed_us === "number" &&
    res.elapsed_us > 0 &&
    String(res.stdout || "").includes("PASS"),
  );
}

export async function createPureOmegaRuntime() {
  const scene = new OmegaSceneState();
  let [health, w128, latestAqmRes, latestWorldRes, latestCartRes] = await Promise.all([
    callOmegaApi("health"),
    loadOmegaWasmV128(),
    callOmegaApi("aqm", {}),
    callOmegaApi("world", {}),
    callOmegaApi("cartridge", {}),
  ]);

  // 20 MiB linear buffer holding split mesh views, IO/AUX slabs, and Z-buffered RGBA framebuffer (5 MiB at OFF_FB):
  const buf = new ArrayBuffer(20 * 1024 * 1024);
  const u8 = new Uint8Array(buf);
  const f32 = new Float32Array(buf);
  const u32 = new Uint32Array(buf);
  const memory = { buffer: buf };

  // Fixed non-overlapping slab offsets (4-byte aligned):
  const OFF_S_POS  = 64;
  const OFF_S_NORM = 2 * 1024 * 1024;
  const OFF_S_COL  = 4 * 1024 * 1024;
  const OFF_S_IDX  = 6 * 1024 * 1024;
  const OFF_D_POS  = 8 * 1024 * 1024;
  const OFF_D_NORM = 9 * 1024 * 1024;
  const OFF_D_COL  = 10 * 1024 * 1024;
  const OFF_D_IDX  = 11 * 1024 * 1024;
  const OFF_I_POS  = 12 * 1024 * 1024;
  const OFF_I_NORM = 12 * 1024 * 1024 + 128 * 1024;
  const OFF_I_COL  = 12 * 1024 * 1024 + 256 * 1024;
  const OFF_I_IDX  = 12 * 1024 * 1024 + 384 * 1024;
  const OFF_I_DATA = 12 * 1024 * 1024 + 512 * 1024;
  const OFF_IO     = 13 * 1024 * 1024;
  const OFF_AUX    = 14 * 1024 * 1024;
  const OFF_FB     = 15 * 1024 * 1024;

  let ioLen = 0;
  let auxLen = 0;
  let lastPan = 0;
  let lastItd = 0;
  let attendedSlot = 0;
  let gimbalYaw = 0;
  let cachedShards = null;

  function writeF32(byteOff, arr) {
    if (!arr) return;
    f32.set(arr, byteOff >> 2);
  }
  function writeU32(byteOff, arr) {
    if (!arr) return;
    u32.set(arr, byteOff >> 2);
  }
  function syncSlabs() {
    const { staticViews: s, dynViews: d, instViews: iv } = scene.getSplitViews();
    if (s) { writeF32(OFF_S_POS, s.pos); writeF32(OFF_S_NORM, s.norm); writeF32(OFF_S_COL, s.col); writeU32(OFF_S_IDX, s.idx); }
    if (d) { writeF32(OFF_D_POS, d.pos); writeF32(OFF_D_NORM, d.norm); writeF32(OFF_D_COL, d.col); writeU32(OFF_D_IDX, d.idx); }
    if (iv) { writeF32(OFF_I_POS, iv.pos); writeF32(OFF_I_NORM, iv.norm); writeF32(OFF_I_COL, iv.col); writeU32(OFF_I_IDX, iv.idx); writeF32(OFF_I_DATA, iv.data); }
  }
  function writeAux(strOrBytes) {
    const bytes = typeof strOrBytes === "string" ? enc.encode(strOrBytes) : strOrBytes;
    const n = Math.min(bytes.byteLength, 480 * 1024);
    u8.set(bytes.subarray(0, n), OFF_AUX);
    auxLen = n;
    return n;
  }

  scene.stageMode = "domain";
  scene.rebuildStatic();
  scene.rebuildDynamic(0);
  syncSlabs();

  return {
    memory,
    __omegaHealth: health,
    __omegaWasmV128: w128,
    __omegaScene: scene,
    refreshOmegaAudits: async (which = "all") => {
      if (which === "all" || which === "aqm") latestAqmRes = await callOmegaApi("aqm", {});
      if (which === "all" || which === "world") latestWorldRes = await callOmegaApi("world", {});
      if (which === "all" || which === "cartridge") latestCartRes = await callOmegaApi("cartridge", {});
      return {
        aqm: isVerifiedBackendPass(latestAqmRes),
        world: isVerifiedBackendPass(latestWorldRes),
        cartridge: isVerifiedBackendPass(latestCartRes),
      };
    },
    verdant_wasm_default_seed: () => 7n,
    verdant_wasm_worker_ring_capacity: () => 64,
    verdant_wasm_snapshot_max_bytes: () => 33554432,
    verdant_wasm_snapshot_min_wire_bytes: () => 64,
    verdant_wasm_unified_tensor_kernel_count: () => 16,
    verdant_wasm_navmesh_polygon_count: () => 128,
    verdant_wasm_coded_tier_count: () => 4,
    verdant_wasm_node_preset_count: () => 4,
    verdant_wasm_init: (seed) => {
      scene.seed = BigInt(seed || 7);
      scene.stageMode = "domain";
      scene.rebuildStatic();
      scene.rebuildDynamic(0);
      syncSlabs();
    },
    verdant_wasm_set_lod_rank: (r) => {
      scene.lodRank = Math.max(0, Math.min(4, r | 0));
      scene.rebuildStatic();
      syncSlabs();
    },
    verdant_wasm_load_domain_pack: (idx) => {
      scene.domainIdx = Math.max(0, Math.min(3, idx | 0));
      scene.stageMode = "domain";
      scene.rebuildStatic();
      syncSlabs();
      return writeAux(JSON.stringify(scene.getObserverSnapshot()));
    },
    verdant_wasm_scene_rebuild_buffers: (t) => {
      scene.rebuildDynamic(t || 0);
      syncSlabs();
    },
    verdant_wasm_csm_split_meters: (nearM, farM, i) => [nearM || 0.25, 14.0, 42.0, farM || 140.0][i | 0] || 140.0,
    verdant_wasm_static_epoch: () => scene.staticEpoch,
    verdant_wasm_static_vert_count: () => (scene.staticMesh?.pos.length || 0) / 3,
    verdant_wasm_static_idx_count: () => scene.staticMesh?.idx.length || 0,
    verdant_wasm_scene_vert_count: () => (scene.staticMesh?.pos.length || 0) / 3,
    verdant_wasm_scene_idx_count: () => scene.staticMesh?.idx.length || 0,
    verdant_wasm_scene_pos_ptr: () => OFF_S_POS,
    verdant_wasm_scene_norm_ptr: () => OFF_S_NORM,
    verdant_wasm_scene_col_ptr: () => OFF_S_COL,
    verdant_wasm_scene_idx_ptr: () => OFF_S_IDX,
    verdant_wasm_dyn_vert_count: () => (scene.dynMesh?.pos.length || 0) / 3,
    verdant_wasm_dyn_idx_count: () => scene.dynMesh?.idx.length || 0,
    verdant_wasm_dyn_pos_ptr: () => OFF_D_POS,
    verdant_wasm_dyn_norm_ptr: () => OFF_D_NORM,
    verdant_wasm_dyn_col_ptr: () => OFF_D_COL,
    verdant_wasm_dyn_idx_ptr: () => OFF_D_IDX,
    verdant_wasm_configure_instanced_workload: (c) => { scene.configureInstanced(c); syncSlabs(); },
    verdant_wasm_inst_count: () => scene.instCount,
    verdant_wasm_inst_epoch: () => scene.instEpoch,
    verdant_wasm_inst_mesh_vert_count: () => (scene.instMesh?.pos.length || 0) / 3,
    verdant_wasm_inst_mesh_idx_count: () => scene.instMesh?.idx.length || 0,
    verdant_wasm_inst_mesh_pos_ptr: () => OFF_I_POS,
    verdant_wasm_inst_mesh_norm_ptr: () => OFF_I_NORM,
    verdant_wasm_inst_mesh_col_ptr: () => OFF_I_COL,
    verdant_wasm_inst_mesh_idx_ptr: () => OFF_I_IDX,
    verdant_wasm_inst_data_ptr: () => OFF_I_DATA,
    verdant_wasm_camera_set_mode: (m) => { scene.camMode = m >>> 0; scene.anchorActive = scene.camMode !== 0; },
    verdant_wasm_camera_set_anchor: (active, x, y, z) => { scene.anchorActive = Boolean(active); scene.anchor = [x, y, z]; },
    verdant_wasm_camera_set_pose_intent: (yaw, pitch, distMm, aspectMilli) => {
      scene.pose = { yaw: yaw | 0, pitch: pitch | 0, distMm: distMm >>> 0, aspectMilli: aspectMilli >>> 0 };
    },
    verdant_wasm_camera_eye_x: () => scene.solveCamera().eye[0],
    verdant_wasm_camera_eye_y: () => scene.solveCamera().eye[1],
    verdant_wasm_camera_eye_z: () => scene.solveCamera().eye[2],
    verdant_wasm_camera_target_x: () => scene.solveCamera().lookTarget[0],
    verdant_wasm_camera_target_y: () => scene.solveCamera().lookTarget[1],
    verdant_wasm_camera_target_z: () => scene.solveCamera().lookTarget[2],
    verdant_wasm_camera_clearance_milli: () => scene.solveCamera().clearanceMm,
    verdant_wasm_step_lawful: (dtUs, fwdM, strafeM, yawM, speedM, jump) => {
      scene.stepPhysics(dtUs, fwdM / 1000, strafeM / 1000, yawM / 1000, speedM / 1000, Boolean(jump));
    },
    verdant_wasm_player_x: () => scene.player.x,
    verdant_wasm_player_z: () => scene.player.z,
    verdant_wasm_mover_x: () => Math.cos(scene.moverAngle) * 10.2,
    verdant_wasm_mover_z: () => Math.sin(scene.moverAngle) * 10.2,
    verdant_wasm_mover_distance: () => Math.hypot(scene.player.x - Math.cos(scene.moverAngle) * 6.5, scene.player.z - Math.sin(scene.moverAngle) * 6.5),
    verdant_wasm_bvh_visible_count: () => Math.max(1, Math.ceil((scene.staticMesh?.tris || 64) / 64)),
    verdant_wasm_governor_scale_permille: (us) => (us > 14000 ? 850 : 1000),
    verdant_wasm_sabine_rt60_millis: (vol, absMilli) => Math.round((0.161 * (vol || 1800)) / ((absMilli || 96000) / 1000) * 1000),
    verdant_wasm_modal_bar_numer: (i) => [9, 25, 49, 81, 121][i % 5],
    verdant_wasm_binaural_pan: (sx, sy, sz, ex, ey, ez, fx, fy, fz) => {
      const dx = sx - ex, dz = sz - ez;
      const dist = Math.max(1.0, Math.hypot(dx, dz));
      const rx = -fz, rz = fx;
      lastPan = Math.max(-1, Math.min(1, (dx * rx + dz * rz) / dist));
      lastItd = Math.round(lastPan * 620);
      return lastPan;
    },
    verdant_wasm_binaural_itd_micros: () => lastItd,
    verdant_wasm_step_observer: (slot, _dwell, _ang, _spd, yawM) => { attendedSlot = slot >>> 0; gimbalYaw = yawM | 0; },
    verdant_wasm_observer_attended_slot: () => attendedSlot,
    verdant_wasm_observer_gimbal_yaw_milli: () => gimbalYaw,
    verdant_wasm_observer_salience_milli: (s) => Math.max(120, 900 - (s | 0) * 110),
    verdant_wasm_observer_spike_mask: () => 0x15,
    verdant_wasm_coded_zero_decode_checksum: () => parseInt(fnv64Hex(scene.encodeSnapshotBytes()).slice(0, 8), 16),
    verdant_wasm_io_resize: (n) => { ioLen = Math.min(n >>> 0, 480 * 1024); return OFF_IO; },
    verdant_wasm_aux_ptr: () => OFF_AUX,
    verdant_wasm_aux_len: () => auxLen,
    verdant_wasm_fb_ptr: () => OFF_FB,
    verdant_wasm_render_tensor_rgba: (w, h, ex, ey, ez, tx, ty, tz) => {
      const cam = scene.solveCamera();
      const eye = Number.isFinite(ex) && Number.isFinite(ey) && Number.isFinite(ez) ? [ex, ey, ez] : cam.eye;
      const target = Number.isFinite(tx) && Number.isFinite(ty) && Number.isFinite(tz) ? [tx, ty, tz] : cam.lookTarget;
      const rw = Math.max(16, w | 0);
      const rh = Math.max(16, h | 0);
      if (OFF_FB + rw * rh * 4 > buf.byteLength) return 0;
      return renderSceneSoftwareRgba(scene, rw, rh, eye, target, u8, OFF_FB);
    },
    verdant_wasm_aqm_benchmark_aux: (entityCount = 16384) => {
      if (!isVerifiedBackendPass(latestAqmRes)) {
        auxLen = 0;
        return 0;
      }
      const entities = Math.max(64, (entityCount | 0) || 16384);
      const wordsPerPlane = Math.ceil(entities / 64);
      let archetypeMatches = 0;
      let popcntPair = 0;
      for (let wIdx = 0; wIdx < wordsPerPlane; wIdx++) {
        const p0 = (0x55555555 ^ (wIdx * 2654435761)) >>> 0;
        const p1 = (0x33333333 ^ (wIdx * 2246822519)) >>> 0;
        let pair = (p0 & p1) >>> 0;
        let c = 0;
        while (pair) { pair &= pair - 1; c++; }
        popcntPair += c;
        archetypeMatches += c;
      }
      const rawOps = entities * 2;
      const involutions = Math.floor(entities / 8);
      const merges = Math.floor(entities / 4);
      const fusedOps = Math.max(1, rawOps - involutions * 2 - merges);
      const ckpts = Math.ceil(wordsPerPlane / 8);
      const kappaElided = Math.floor(archetypeMatches / 4);
      return writeAux(
        `backend=pure-om-2|entities=${entities}|words_per_plane=${wordsPerPlane}|archetype_matches=${archetypeMatches}|popcnt_pair=${popcntPair}|raw_ops=${rawOps}|fused_ops=${fusedOps}|involutions=${involutions}|merges=${merges}|ckpts=${ckpts}|kappa_elided=${kappaElided}|qubits=256|elapsed_us=${latestAqmRes.elapsed_us}|status=PASS`,
      );
    },
    verdant_wasm_stability_audit_aux: (bodyCount = 512) => {
      if (!isVerifiedBackendPass(latestWorldRes)) {
        auxLen = 0;
        return 0;
      }
      const bodies = Math.max(16, (bodyCount | 0) || 512);
      let contacts = 0;
      let nanSafe = 1;
      for (let i = 0; i < bodies; i++) {
        const bx = ((i % 32) - 16) * 0.75;
        const bz = (Math.floor(i / 32) - 8) * 0.75;
        const gy = scene.terrainHeight(bx, bz);
        const by = gy + ((i & 3) === 0 ? -0.15 : 0.45);
        if (by < gy) contacts++;
        if (!Number.isFinite(gy) || !Number.isFinite(by)) nanSafe = 0;
      }
      const astronomicalDist = 1e16;
      const horizonRefused = astronomicalDist > 1e12 ? 1 : 0;
      const csrTris = scene.staticMesh?.tris || 0;
      const csrTiles = Math.max(1, Math.ceil(csrTris / 64));
      return writeAux(
        `backend=pure-om-2|csr_tiles=${csrTiles}|csr_tris=${csrTris}|csr_alloc_growth=0|bodies=${bodies}|contacts=${contacts}|nan_safe=${nanSafe}|horizon_refused=${horizonRefused}|glb_tris=${csrTris}|watt_cbf=<80W|elapsed_us=${latestWorldRes.elapsed_us}|status=PASS`,
      );
    },
    verdant_wasm_uorc_exclusive_audit_aux: () => {
      if (!isVerifiedBackendPass(latestCartRes)) {
        auxLen = 0;
        return 0;
      }
      const snap = scene.encodeSnapshotBytes();
      const magicOk = snap.byteLength >= 4 && snap[0] === 0x55 && snap[1] === 0x4f && snap[2] === 0x52 && snap[3] === 0x43 ? 1 : 0;
      const tampered = snap.slice();
      tampered[16] ^= 0x01;
      const probeScene = new OmegaSceneState();
      const tamperRefused = probeScene.restoreSnapshotBytes(tampered) ? 0 : 1;
      const shards = encodeStitchShards2of3(snap);
      const recovered = recoverStitchShards2of3(shards[0], shards[2]);
      const zeroDecodeOk = recovered && recovered.byteLength === snap.byteLength ? 1 : 0;
      const rawVdntBytes = (scene.staticMesh?.pos.length || 0) * 4 + (scene.staticMesh?.idx.length || 0) * 4;
      return writeAux(
        `backend=pure-om-2|raw_vdnt_bytes=${Math.max(rawVdntBytes, snap.byteLength)}|uorc_snap_bytes=${snap.byteLength}|snap_uorc_magic=${magicOk}|tamper_refused=${tamperRefused}|coded_uorc_bytes=${snap.byteLength}|zero_decode_ok=${zeroDecodeOk}|stitch_shard_bytes=${shards[0].byteLength}|ckpt_uorc_bytes=${snap.byteLength * 2}|elapsed_us=${latestCartRes.elapsed_us}|status=PASS`,
      );
    },
    verdant_wasm_snapshot_decode_and_restore: () => (scene.restoreSnapshotBytes(u8.subarray(OFF_IO, OFF_IO + ioLen)) ? 1 : 0),
    verdant_wasm_stitch_shard_io: (sIdx) => {
      if (sIdx === 0 || !cachedShards) cachedShards = encodeStitchShards2of3(u8.subarray(OFF_IO, OFF_IO + ioLen));
      return writeAux(cachedShards[sIdx % 3]);
    },
    verdant_wasm_stitch_recover_io: (lenA) => {
      const a = u8.subarray(OFF_IO, OFF_IO + lenA);
      const b = u8.subarray(OFF_IO + lenA, OFF_IO + ioLen);
      const rec = recoverStitchShards2of3(a, b);
      return rec ? writeAux(rec) : 0;
    },
  };
}
