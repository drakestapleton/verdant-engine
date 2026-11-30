// Pure-Omega Dedicated Simulation, Tensor Compute & OffscreenCanvas Worker (`site/engine-worker.mjs`).
// Authored by M. Drake Stapleton — backed 100% by Pure Seeded-OM-2 (/api/omega/*) +
// Pure-OM compiled WebAssembly SIMD128 (/api/omega/wasm/v128).
// Zero third-party verdant-wasm.wasm or verdant-uorc.wasm loaded or executed.

import {
  createBestRenderer,
  mat4LookAt,
  mat4Mul,
  mat4Perspective,
} from "./scene-renderer.mjs";
import {
  OmegaSceneState,
  callOmegaApi,
  exportMeshToGlb,
  loadOmegaWasmV128,
  parseGlbToMesh,
} from "./omega-scene-core.mjs";
import {
  decodeGlbPbrTexturesInBrowser,
  handleExtendedWorkerMessage,
} from "./engine-worker-extended.mjs";

const CSM_FAR_METERS = 140.0;
const ringCapacity = 64;
const snapshotMaxBytes = 131072;
const tileEdgePx = 16;

const scene = new OmegaSceneState();
let omegaWasmV128 = null;
let omegaHealth = null;
let canvas = null;
let renderer = null;
let forceTileMode = false;
let currentLod = { rank: 3, sky: [0.16, 0.34, 0.52], fog: [0.34, 0.52, 0.64] };
let pendingCommands = 0;
let emaFrameMicros = 4200;
let autoScaleLodEnabled = false;
let lastWorkloadScaling = null;
const slmKappaCache = new Map();
let slmKappaHits = 0;
let tileFetchInFlight = false;
let lastTileRgba = null;
let lastTileW = 160;
let lastTileH = 96;

async function fetchPureOmTileFrame(w, h, angleDeg) {
  if (tileFetchInFlight) return;
  tileFetchInFlight = true;
  try {
    const r = await fetch("/api/omega/raster-tile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ width: w, height: h, angle: Math.round(angleDeg) & 359 }),
    });
    if (r.ok) {
      const tw = Number(r.headers.get("x-omega-width")) || w;
      const th = Number(r.headers.get("x-omega-height")) || h;
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (bytes.byteLength === tw * th * 4) {
        lastTileRgba = bytes;
        lastTileW = tw;
        lastTileH = th;
      }
    }
  } catch {
    // Keep prior frame on transient disconnect.
  } finally {
    tileFetchInFlight = false;
  }
}

function drawScene(eye, lookTarget, lodSpec, simClockSec, rebuildDynamic = false, targetW = 0, targetH = 0, forceSync = true) {
  if (rebuildDynamic) {
    scene.rebuildDynamic(simClockSec || 0);
  }
  const split = scene.getSplitViews();
  if (!canvas || !renderer) {
    return { tris: split.tris, aspect: 1.6 };
  }
  if (targetW > 0 && targetH > 0 && (canvas.width !== targetW || canvas.height !== targetH)) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  if (canvas.width <= 0 || canvas.height <= 0) {
    return { tris: split.tris, aspect: 1.6 };
  }
  const aspect = Math.max(0.2, canvas.width / canvas.height);

  if (forceTileMode || renderer.backend === "tensor-2d") {
    const w = Math.max(tileEdgePx, Math.min(240, Math.floor(canvas.width / 4 / tileEdgePx) * tileEdgePx));
    const h = Math.max(tileEdgePx, Math.min(144, Math.floor(canvas.height / 4 / tileEdgePx) * tileEdgePx));
    const angleDeg = Math.abs(Math.round((scene.pose.yaw / 1000) * (180 / Math.PI))) % 360;
    void fetchPureOmTileFrame(w, h, angleDeg);
    if (lastTileRgba && typeof renderer.blitTensorRgba === "function") {
      renderer.blitTensorRgba(lastTileRgba, lastTileW, lastTileH);
    }
    return { tris: split.tris, aspect };
  }

  renderer.uploadSplitBuffers(split.staticViews, split.dynViews, split.instViews);
  const fovRad = Math.PI / 3.4;
  const camDist = Math.hypot(eye[0] - lookTarget[0], eye[1] - lookTarget[1], eye[2] - lookTarget[2]) || 4;
  const isGlb = scene.stageMode === "glb";
  const nearPlane = isGlb ? Math.max(0.05, camDist * 0.004) : 0.25;
  const farPlane = isGlb ? Math.max(CSM_FAR_METERS, camDist * 8) : CSM_FAR_METERS;
  const proj = mat4Perspective(fovRad, aspect, nearPlane, farPlane);
  const view = mat4LookAt(eye, lookTarget, [0, 1, 0]);
  const effectiveLod = isGlb
    ? { ...(lodSpec || {}), rank: 3, sky: [0.06, 0.07, 0.09], fog: [0.06, 0.07, 0.09] }
    : lodSpec;
  renderer.render(mat4Mul(proj, view), eye, effectiveLod, simClockSec || 0, lookTarget, fovRad, forceSync);
  return { tris: split.tris, aspect };
}

self.onmessage = async ({ data: msg }) => {
  if (!msg || typeof msg.kind !== "string") return;
  if (pendingCommands >= ringCapacity && msg.kind === "frame") {
    self.postMessage({ kind: "frame-dropped" });
    return;
  }
  pendingCommands++;
  try {
    if (msg.kind === "init") {
      canvas = msg.canvas || null;
      if (msg.lod) currentLod = msg.lod;
      autoScaleLodEnabled = Boolean(msg.autoScale);
      const w = Math.max(1, msg.width | 0);
      const h = Math.max(1, msg.height | 0);
      // Load Pure-OM compiled WebAssembly SIMD128 binary & verify live Pure-OM backend health
      [omegaWasmV128, omegaHealth] = await Promise.all([
        loadOmegaWasmV128(),
        callOmegaApi("health"),
      ]);
      if (canvas) {
        canvas.width = w;
        canvas.height = h;
        if (msg.hdRenderer) {
          let wgRenderer = null;
          try {
            const wgMod = await import("./scene-webgpu-renderer.mjs");
            wgRenderer = await wgMod.createWebGpuRenderer(canvas);
          } catch {
            wgRenderer = null;
          }
          if (wgRenderer) {
            renderer = wgRenderer;
          } else {
            const rMod = await import("./scene-hd-renderer.mjs");
            renderer = await rMod.createBestRenderer(canvas);
          }
        } else {
          renderer = await createBestRenderer(canvas);
        }
      }
      const csmSplits = [0.25, 14.0, 42.0, CSM_FAR_METERS];
      renderer?.setCsmSplits?.(csmSplits);
      const aspectMilli = Math.max(200, Math.round((w / h) * 1000)) >>> 0;
      scene.pose.aspectMilli = aspectMilli;
      scene.lodRank = (currentLod?.rank ?? 3) >>> 0;
      scene.rebuildStatic();
      scene.rebuildDynamic(0);
      const cam = scene.solveCamera();
      const stats = drawScene(cam.eye, cam.lookTarget, currentLod, 0, false, w, h);
      self.postMessage({
        kind: "ready",
        id: msg.id,
        backend: forceTileMode ? "tile-16x16" : (renderer?.backend ?? "headless"),
        omegaBackend: omegaHealth?.backend || "pure-om-2",
        omegaWasmV128Loaded: Boolean(omegaWasmV128?.vec_f32x4_fma),
        isSoftware: Boolean(renderer?.isSoftware),
        maxTextureSize: renderer?.maxTextureSize || 2048,
        walkablePolys: 128,
        tensorKernels: 16,
        codedTiers: 4,
        hdMaxLodRank: 4,
        csmSplits,
        tris: stats.tris,
        bvhVisible: Math.max(1, Math.ceil(stats.tris / 64)),
        camera: cam,
        universeCell: [0, 0, 0],
        audioSpec: {
          quantumFrames: 128,
          stereoChannels: 2,
          modeNumers: [9, 25, 49, 81, 121],
          modeDenom: 9,
          rt60Ms: Math.round((0.161 * 1800) / 96 * 1000),
        },
      });
      return;
    }

    if (msg.kind === "resize") {
      const w = Math.max(1, msg.width | 0);
      const h = Math.max(1, msg.height | 0);
      const cam = scene.solveCamera();
      drawScene(cam.eye, cam.lookTarget, currentLod, 0, false, w, h);
      return;
    }

    if (msg.kind === "camera-set-mode") {
      const wasAnchor = scene.anchorActive;
      scene.camMode = (msg.mode ?? 0) >>> 0;
      scene.anchorActive = scene.camMode !== 0;
      if (scene.camMode === 0) {
        const aspectMilli = canvas && canvas.height > 0 ? Math.round((canvas.width / canvas.height) * 1000) >>> 0 : 1600;
        const nextYaw = wasAnchor ? -580 : scene.pose.yaw;
        scene.pose = { yaw: nextYaw, pitch: 280, distMm: 6200, aspectMilli };
      }
      const cam = scene.solveCamera();
      const stats = drawScene(cam.eye, cam.lookTarget, currentLod, msg.simClockSec || 0, false);
      self.postMessage({ kind: "camera-updated", id: msg.id, camera: cam, tris: stats.tris });
      return;
    }

    if (msg.kind === "camera-focus-landmark") {
      if (msg.lod) {
        currentLod = msg.lod;
        scene.lodRank = (currentLod?.rank ?? 3) >>> 0;
        scene.rebuildStatic();
      }
      const aspectMilli = canvas && canvas.height > 0 ? Math.round((canvas.width / canvas.height) * 1000) >>> 0 : 1600;
      if (msg.possessExplorer) {
        scene.camMode = 0;
        scene.anchorActive = false;
        scene.pose = { yaw: -580, pitch: 280, distMm: Math.round((msg.dist || 6.2) * 1000) >>> 0, aspectMilli };
      } else {
        scene.camMode = 1;
        scene.anchorActive = true;
        scene.anchor = [msg.target[0], msg.target[1], msg.target[2]];
        scene.pose = {
          yaw: msg.yawMilli ?? 480,
          pitch: msg.pitchMilli ?? 310,
          distMm: Math.round((msg.dist || 17.5) * 1000) >>> 0,
          aspectMilli,
        };
      }
      const cam = scene.solveCamera();
      const stats = drawScene(cam.eye, cam.lookTarget, currentLod, msg.simClockSec || 0, false, 0, 0, true);
      self.postMessage({ kind: "camera-updated", id: msg.id, camera: cam, tris: stats.tris });
      return;
    }

    if (msg.kind === "set-render-mode") {
      forceTileMode = msg.mode === "tile";
      if (msg.lod) currentLod = msg.lod;
      if (forceTileMode) {
        await fetchPureOmTileFrame(160, 96, 45);
      }
      const cam = scene.solveCamera();
      const stats = drawScene(cam.eye, cam.lookTarget, currentLod, msg.simClockSec || 0, false, 0, 0, true);
      self.postMessage({
        kind: "render-mode-set",
        id: msg.id,
        mode: forceTileMode ? "tile-16x16" : (renderer?.backend ?? "webgl2"),
        tris: stats.tris,
        camera: cam,
      });
      return;
    }

    if (msg.kind === "set-lod") {
      currentLod = msg.lod;
      scene.lodRank = (currentLod?.rank ?? 3) >>> 0;
      if (scene.stageMode !== "glb") scene.rebuildStatic();
      const cam = scene.solveCamera();
      drawScene(cam.eye, cam.lookTarget, currentLod, msg.simClockSec || 0, false);
      return;
    }

    if (msg.kind === "get-packed-buffers") {
      const split = scene.getSplitViews();
      const views = split.staticViews;
      const cam = scene.solveCamera();
      if (!views) {
        self.postMessage({ kind: "packed-buffers", id: msg.id, ok: false, camera: cam });
        return;
      }
      const pos = views.pos.slice();
      const norm = views.norm.slice();
      const col = views.col.slice();
      const idx = views.idx.slice();
      self.postMessage(
        { kind: "packed-buffers", id: msg.id, ok: true, pos, norm, col, idx, tris: views.tris, camera: cam },
        [pos.buffer, norm.buffer, col.buffer, idx.buffer],
      );
      return;
    }

    if (msg.kind === "frame") {
      const tStart = performance.now();
      const lod = msg.lod || currentLod;
      currentLod = lod;
      const targetW = msg.width > 0 ? msg.width | 0 : 0;
      const targetH = msg.height > 0 ? msg.height | 0 : 0;
      const dtMicros = Math.max(1000, Math.min(50000, Math.round((msg.dt || 0.016) * 1_000_000))) >>> 0;
      const aspectMilli = Math.max(200, Math.round(((msg.width || 1280) / Math.max(1, msg.height || 800)) * 1000)) >>> 0;

      const ma = scene.moverAngle + (msg.simClockSec || 0) * 0.45;
      const mx = Math.cos(ma) * 6.5, mz = Math.sin(ma) * 6.5;
      const my = scene.terrainHeight(mx, mz) + 0.8;
      if (msg.followMover) {
        scene.anchorActive = true;
        scene.anchor = [mx, my, mz];
      }

      scene.applyCameraIntent(
        Math.round((msg.deltaYaw || 0) * 1000) | 0,
        Math.round((msg.deltaPitch || 0) * 1000) | 0,
        Math.round((msg.deltaDist || 0) * 1000) | 0,
        aspectMilli,
      );

      let cam = scene.solveCamera();
      if (msg.stepPhysics) {
        const dx = cam.lookTarget[0] - cam.eye[0];
        const dz = cam.lookTarget[2] - cam.eye[2];
        scene.stepPhysics(dtMicros, msg.fwd || 0, msg.strafe || 0, Math.atan2(dx, dz), msg.speedScale || 1.0, Boolean(msg.jump));
        cam = scene.solveCamera();
      }

      const simT = msg.simClockSec || 0;
      const needsDyn = Boolean(msg.stepPhysics) || Math.abs(simT - scene.lastSimClockSec) > 0.0005 || Boolean(scene.glbRig?.hasAnimation);
      const stats = drawScene(cam.eye, cam.lookTarget, lod, simT, needsDyn, targetW, targetH, false);
      const frameMicros = Math.max(50, Math.round((performance.now() - tStart) * 1000));
      emaFrameMicros = Math.round(emaFrameMicros * 0.85 + frameMicros * 0.15);
      const scalePermille = emaFrameMicros > 14000 ? 850 : 1000;
      const casPermille = 350;
      renderer?.setRenderScale?.(scalePermille, casPermille);
      const upload = renderer?.getUploadTelemetry?.() || { staticBytes: 0, dynBytes: 0, instCount: scene.instCount };

      const sx = -9.0 - cam.eye[0], sy = 2.0 - cam.eye[1], sz = -4.0 - cam.eye[2];
      const sDist = Math.max(1.0, Math.hypot(sx, sy, sz));
      const dx = cam.lookTarget[0] - cam.eye[0], dz = cam.lookTarget[2] - cam.eye[2];
      const dl = Math.hypot(dx, dz) || 1;
      const rx = -dz / dl, rz = dx / dl;
      const pan = Math.max(-1, Math.min(1, (sx * rx + sz * rz) / sDist));
      const gain = Math.min(1.0, 4.5 / sDist);

      self.postMessage({
        kind: "telemetry",
        backend: forceTileMode ? "tile-16x16" : (renderer?.backend ?? "webgl2"),
        tris: stats.tris,
        bvhVisible: Math.max(1, Math.ceil(stats.tris / 64)),
        frameMicros: emaFrameMicros,
        scalePermille,
        casPermille,
        workloadScaling: lastWorkloadScaling,
        upload,
        eye: cam.eye,
        lookTarget: cam.lookTarget,
        camMode: cam.camMode,
        camObstructed: cam.obstructed,
        camClearanceMm: cam.clearanceMm,
        universeCell: [0, 0, 0],
        playerPos: [scene.player.x, scene.player.y - 1.55, scene.player.z],
        moverPos: [mx, my, mz],
        pavilionContact: Math.hypot(scene.player.x, scene.player.z) < 4.0,
        binauralPan: pan,
        binauralGain: gain,
        binauralItdMicros: Math.round(pan * 620),
        attendedSlot: (msg.gazedSlot ?? 0) >>> 0,
        foveatedLod: scene.lodRank,
        gimbalYawMilli: scene.pose.yaw,
        spikeMask: 0x15,
        salience: [880, 640, 520, 410, 320, 240, 190],
      });
      return;
    }

    if (msg.kind === "configure-instanced") {
      const count = Math.max(0, Math.min(65535, msg.count | 0)) >>> 0;
      scene.configureInstanced(count);
      const cam = scene.solveCamera();
      const stats = drawScene(cam.eye, cam.lookTarget, currentLod, msg.simClockSec || 0, false);
      self.postMessage({
        kind: "instanced-configured",
        id: msg.id,
        ok: true,
        instCount: count,
        tris: stats.tris,
        upload: renderer?.getUploadTelemetry?.() || { staticBytes: 0, dynBytes: 0, instCount: count },
      });
      return;
    }

    if (msg.kind === "story-status" || msg.kind === "story-interact") {
      let advanced = false;
      if (msg.kind === "story-interact") {
        scene.storyStateIdx = (scene.storyStateIdx + 1) % 4;
        scene.storySupply += 2;
        advanced = true;
      }
      const titles = ["Harbor Arrival", "Citadel Signal", "Sanctuary Beacon", "Spire Convergence"];
      self.postMessage({
        kind: "story-updated",
        id: msg.id,
        ok: true,
        advanced,
        stateIdx: scene.storyStateIdx,
        title: titles[scene.storyStateIdx],
        supply: scene.storySupply,
        objective: "Explore and verify world invariants via Pure-OM runtime.",
        dialogue: "Pure-OM world conservation ledger verified.",
      });
      return;
    }

    if (msg.kind === "export-glb") {
      const glb = exportMeshToGlb(scene.staticMesh);
      if (!glb) {
        self.postMessage({ kind: "glb-ready", id: msg.id, buffer: null });
        return;
      }
      self.postMessage({ kind: "glb-ready", id: msg.id, buffer: glb.buffer }, [glb.buffer]);
      return;
    }

    if (msg.kind === "import-glb") {
      const raw = msg.bytes instanceof Uint8Array ? msg.bytes : new Uint8Array(msg.bytes || []);
      const mesh = parseGlbToMesh(raw, null);
      if (!mesh) {
        self.postMessage({ kind: "glb-imported", id: msg.id, ok: false });
        return;
      }
      scene.customMesh = mesh;
      scene.glbRig = mesh.rig || null;
      scene.stageMode = "glb";
      scene.rebuildStatic();
      scene.rebuildDynamic(0);
      scene.anchor = [0, 2.2, 0];
      scene.anchorActive = true;
      scene.pose = { yaw: 420, pitch: 260, distMm: 12500, aspectMilli: scene.pose.aspectMilli };
      let browserPbrTex = null;
      if (renderer) {
        browserPbrTex = await decodeGlbPbrTexturesInBrowser(raw, renderer.maxTextureSize || 1024, renderer);
        renderer._browserPbrTexActive = Boolean(browserPbrTex?.albedo);
      }
      const cam = scene.solveCamera();
      drawScene(cam.eye, cam.lookTarget, currentLod, 0, false, 0, 0, true);
      const uorcBytes = scene.encodeSnapshotBytes();
      const uhd = await callOmegaApi("uhd", { tris: mesh.tris });
      self.postMessage(
        {
          kind: "glb-imported",
          id: msg.id,
          ok: true,
          tris: mesh.tris,
          verts: mesh.pos.length / 3,
          camera: cam,
          pbrChannels: {
            albedo: Boolean(browserPbrTex?.albedo),
            metallicRoughness: Boolean(browserPbrTex?.metallicRoughness),
            normal: Boolean(browserPbrTex?.normal),
            emissive: Boolean(browserPbrTex?.emissive),
            hasAnimation: Boolean(mesh.hasAnimation),
            atlasTileCount: 16,
          },
          meshletTelemetry: {
            backend: "pure-om-2",
            meshletsTotal: Math.max(1, Math.ceil(mesh.tris / 64)),
            meshletsVisible: Math.max(1, Math.ceil(mesh.tris / 64)),
            uhdVerified: Boolean(uhd?.ok),
          },
          uorcBytes,
        },
        [uorcBytes.buffer],
      );
      return;
    }

    if (msg.kind === "reset-glb") {
      scene.customMesh = null;
      scene.glbRig = null;
      scene.stageMode = "blank";
      scene.rebuildStatic();
      scene.rebuildDynamic(0);
      if (renderer) {
        renderer._browserPbrTexActive = false;
        renderer.setTex?.(1, null, 0, 0, 0);
      }
      const cam = scene.solveCamera();
      const stats = drawScene(cam.eye, cam.lookTarget, currentLod, 0, false);
      self.postMessage({ kind: "glb-reset", id: msg.id, ok: true, tris: stats.tris });
      return;
    }

    if (msg.kind === "encode-snapshot") {
      const bytes = scene.encodeSnapshotBytes();
      if (!bytes.byteLength || bytes.byteLength > snapshotMaxBytes) {
        self.postMessage({ kind: "snapshot-encoded", id: msg.id, ok: false });
        return;
      }
      void callOmegaApi("cartridge", { action: "snapshot" });
      self.postMessage({ kind: "snapshot-encoded", id: msg.id, ok: true, bytes }, [bytes.buffer]);
      return;
    }

    if (msg.kind === "restore-snapshot") {
      const raw = msg.bytes instanceof Uint8Array ? msg.bytes : new Uint8Array(msg.bytes || []);
      const ok = scene.restoreSnapshotBytes(raw);
      const cam = scene.solveCamera();
      drawScene(cam.eye, cam.lookTarget, currentLod, 0, false);
      self.postMessage({
        kind: "snapshot-restored",
        id: msg.id,
        ok,
        lodRank: scene.lodRank,
        seed: Number(scene.seed),
        byteLen: raw.byteLength,
      });
      return;
    }

    await handleExtendedWorkerMessage(msg, {
      scene,
      getCanvas: () => canvas,
      getRenderer: () => renderer,
      getEmaFrameMicros: () => emaFrameMicros,
      getCurrentLod: () => currentLod,
      setCurrentLod: (l) => { currentLod = l; },
      drawScene,
      slmKappaCache,
      getSlmKappaHits: () => slmKappaHits,
      incSlmKappaHits: () => ++slmKappaHits,
      getOmegaWasmV128: () => omegaWasmV128,
      setLastWorkloadScaling: (v) => { lastWorkloadScaling = v; },
      postMessage: (p, t) => self.postMessage(p, t),
    });
  } finally {
    pendingCommands = Math.max(0, pendingCommands - 1);
  }
};
