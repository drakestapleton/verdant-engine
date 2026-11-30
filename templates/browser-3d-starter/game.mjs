// Sunspire Beacon Trials — Standalone Playable 3D Coastal Action-Adventure Trial.
// Powered 100% by Drake's Pure-Omega (OM-2) Backend (/api/omega/*), Pure-OM Wasm SIMD128
// (/api/omega/wasm/v128), and 4-worker parallel OLLMCK03 Looped-Core Chronicle.
// Zero third-party verdant-uorc.wasm or app.holo loaded or executed.

import {
  PRISM_CHAMBER_SABINE_RT60_MS,
  PRISM_CSM_SPLIT_METERS,
  PRISM_DEFAULT_WORLD_SEED,
  PRISM_MAX_LOD_RANK,
  PRISM_MODAL_BAR_DENOM,
  PRISM_MODAL_BAR_NUMERS,
} from "../prism-bridge-meta.mjs";
import {
  createBestRenderer,
  mat4LookAt,
  mat4Mul,
  mat4Perspective,
} from "../scene-renderer.mjs";
import {
  DOMAIN_PACKS,
  OmegaSceneState,
  callOmegaApi,
  loadOmegaWasmV128,
} from "../omega-scene-core.mjs";

const CSM_FAR_METERS = PRISM_CSM_SPLIT_METERS[3];

const LOD3_SPEC = {
  rank: PRISM_MAX_LOD_RANK,
  sky: [0.24, 0.52, 0.78],
  fog: [0.58, 0.72, 0.80],
};

// 3 Relay Beacons placed across Citadel courtyard, Stone Arch Bridge, and North Terrace:
const BEACON_COORDS = [
  [-5.5, 4.5],
  [7.5, -4.0],
  [3.0, -7.5],
];

// Unit crystalline octahedron mesh for hardware-instanced Relay Beacons:
const OCTA_POS = new Float32Array([
  0, 1.35, 0,  0.65, 0, 0,  0, 0, 0.65,
  0, 1.35, 0,  0, 0, 0.65, -0.65, 0, 0,
  0, 1.35, 0, -0.65, 0, 0,  0, 0, -0.65,
  0, 1.35, 0,  0, 0, -0.65, 0.65, 0, 0,
  0, -0.95, 0, 0, 0, 0.65,  0.65, 0, 0,
  0, -0.95, 0, -0.65, 0, 0, 0, 0, 0.65,
  0, -0.95, 0, 0, 0, -0.65, -0.65, 0, 0,
  0, -0.95, 0, 0.65, 0, 0,  0, 0, -0.65,
]);
const OCTA_NORM = new Float32Array(OCTA_POS.length);
const OCTA_COL = new Float32Array(OCTA_POS.length);
const OCTA_IDX = new Uint32Array(24);
for (let t = 0; t < 8; t++) {
  const b = t * 9;
  const ux = OCTA_POS[b + 3] - OCTA_POS[b], uy = OCTA_POS[b + 4] - OCTA_POS[b + 1], uz = OCTA_POS[b + 5] - OCTA_POS[b + 2];
  const vx = OCTA_POS[b + 6] - OCTA_POS[b], vy = OCTA_POS[b + 7] - OCTA_POS[b + 1], vz = OCTA_POS[b + 8] - OCTA_POS[b + 2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  for (let k = 0; k < 3; k++) {
    OCTA_NORM[b + k * 3] = nx;
    OCTA_NORM[b + k * 3 + 1] = ny;
    OCTA_NORM[b + k * 3 + 2] = nz;
    OCTA_COL[b + k * 3] = 3.96;
    OCTA_COL[b + k * 3 + 1] = 0.88;
    OCTA_COL[b + k * 3 + 2] = 0.72;
    OCTA_IDX[t * 3 + k] = t * 3 + k;
  }
}

const CHRONICLE_CHAPTERS = [
  { title: "Arrival", supply: 12 },
  { title: "Relay Attuned", supply: 16 },
  { title: "Basin Harmonic", supply: 20 },
  { title: "Spire Resonance", supply: 24 },
];

const canvas = document.getElementById("game-canvas");
const holoBadge = document.getElementById("holo-badge");
const hudBeacons = document.getElementById("hud-beacons");
const hudChronicle = document.getElementById("hud-chronicle");
const hudTime = document.getElementById("hud-time");
const hudSub = document.getElementById("hud-sub");
const btnStart = document.getElementById("start-btn");
const btnChronicle = document.getElementById("btn-chronicle");
const btnAudio = document.getElementById("btn-audio");
const btnCam = document.getElementById("btn-cam");
const btnPause = document.getElementById("btn-pause");
const btnResume = document.getElementById("btn-resume");
const btnRestart = document.getElementById("btn-restart");
const btnTitle = document.getElementById("btn-title");
const modalTitle = document.getElementById("modal-title");
const modalStats = document.getElementById("modal-stats");
const touchPad = document.getElementById("starter-touch-pad");

const scene = new OmegaSceneState();
let omegaWasmV128 = null;
let activeWorldSeed = PRISM_DEFAULT_WORLD_SEED;
let activeWorldDomainIdx = 0;
let activeWorldTitle = "Sunspire Beacon Trials";
let activeWorldSubtitle = "";
let renderer = null;
let ready = false;
let gameState = "title";
let firstPerson = false;
let audioEnabled = false;
let audioCtx = null;
let beaconsHarmonized = [false, false, false];
let beaconWorldPositions = [];
let beaconEpoch = 1;
let runSeconds = 0;
let titleClock = 0;
let droneDeflections = 0;
let chronicleIdx = 0;
let chronicleSupply = 12;
let chronicleTitle = "Arrival";
let emaFrameMicros = 4200;
let dragYaw = 0;
let dragPitch = 0;
let dragging = false;
let lastX = 0;
let lastY = 0;
let jumpQueued = false;
const keys = new Set();

function setGameState(next) {
  gameState = next;
  document.body.dataset.state = next;
}

function playModalChime(modeIdx, pan = 0) {
  if (!audioEnabled) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  audioCtx ??= new Ctx();
  audioCtx.resume?.();
  const numer = PRISM_MODAL_BAR_NUMERS[Math.abs(modeIdx) % PRISM_MODAL_BAR_NUMERS.length];
  const freq = Math.min(1560, (132 * numer) / PRISM_MODAL_BAR_DENOM);
  const rtSec = Math.max(0.5, PRISM_CHAMBER_SABINE_RT60_MS / 1600);
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.11, now + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + rtSec);
  if (typeof audioCtx.createStereoPanner === "function") {
    const panner = audioCtx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
    osc.connect(gain).connect(panner).connect(audioCtx.destination);
  } else {
    osc.connect(gain).connect(audioCtx.destination);
  }
  osc.start(now);
  osc.stop(now + rtSec + 0.04);
}

function computeBeaconInstanceViews(spinRad) {
  const data = new Float32Array(BEACON_COORDS.length * 16);
  const c = Math.cos(spinRad), s = Math.sin(spinRad);
  for (let i = 0; i < BEACON_COORDS.length; i++) {
    const [bx, bz] = BEACON_COORDS[i];
    const by = beaconWorldPositions[i]?.[1] ?? 2.2;
    const bob = Math.sin(spinRad * 1.7 + i * 2.1) * 0.18;
    const lit = beaconsHarmonized[i];
    const cr = lit ? 0.32 : 0.98;
    const cg = lit ? 0.96 : 0.62;
    const cb = lit ? 0.66 : 0.22;
    const o = i * 16;
    data[o] = c;      data[o + 1] = 0; data[o + 2] = -s; data[o + 3] = cr;
    data[o + 4] = 0;  data[o + 5] = 1; data[o + 6] = 0;  data[o + 7] = cg;
    data[o + 8] = s;  data[o + 9] = 0; data[o + 10] = c; data[o + 11] = cb;
    data[o + 12] = bx; data[o + 13] = by + bob; data[o + 14] = bz; data[o + 15] = 1;
  }
  beaconEpoch = (beaconEpoch + 1) >>> 0;
  return {
    epoch: beaconEpoch,
    instCount: BEACON_COORDS.length,
    pos: OCTA_POS,
    norm: OCTA_NORM,
    col: OCTA_COL,
    idx: OCTA_IDX,
    data,
  };
}

function stepChronicleAtPlayer() {
  chronicleIdx = (chronicleIdx + 1) % CHRONICLE_CHAPTERS.length;
  const ch = CHRONICLE_CHAPTERS[chronicleIdx];
  chronicleTitle = ch.title;
  chronicleSupply = ch.supply;
  playModalChime(3, 0);
  syncHud();
  // Fire live 4-worker parallel OLLMCK03 Looped-Core Chronicle step on Pure-OM backend:
  void callOmegaApi("ollmck03", { prompt: `chronicle ${ch.title} ${activeWorldTitle}` });
}

function syncHud() {
  const litCount = beaconsHarmonized.filter(Boolean).length;
  if (hudBeacons) hudBeacons.textContent = `${litCount} / ${BEACON_COORDS.length}`;
  if (hudChronicle) hudChronicle.textContent = `${chronicleTitle} (${chronicleSupply})`;
  if (hudTime) hudTime.textContent = `${Math.floor(runSeconds)}s`;
  const cam = scene.solveCamera();
  if (hudSub) hudSub.textContent = `View: ${firstPerson ? "1st Eye" : "3rd Person"} · ${cam.clearanceMm}mm`;
  if (btnCam) btnCam.textContent = firstPerson ? "1st View" : "3rd View";
}

function resetArenaRun(enterPlaying = true) {
  if (enterPlaying) {
    document.activeElement?.blur?.();
    keys.clear();
    dragging = false;
    setGameState("playing");
  }
  scene.seed = BigInt(activeWorldSeed);
  scene.lodRank = PRISM_MAX_LOD_RANK;
  scene.stageMode = "domain";
  scene.domainIdx = Math.max(0, Math.min(DOMAIN_PACKS.length - 1, activeWorldDomainIdx));
  scene.player = { x: 0.0, y: scene.terrainHeight(0, 6.0) + 1.55, z: 6.0, vy: 0.0, vx: 0.0, vz: 0.0, speed: 0.0, facingYaw: Math.PI, airborne: false };
  scene.moverAngle = 0.0;
  scene.rebuildStatic();
  scene.rebuildDynamic(0);

  chronicleIdx = 0;
  chronicleTitle = CHRONICLE_CHAPTERS[0].title;
  chronicleSupply = CHRONICLE_CHAPTERS[0].supply;
  beaconWorldPositions = BEACON_COORDS.map(([bx, bz]) => [
    bx,
    scene.terrainHeight(bx, bz) + 1.65,
    bz,
  ]);
  beaconsHarmonized = [false, false, false];
  runSeconds = 0;
  droneDeflections = 0;
  keys.clear();

  const aspectMilli = Math.max(400, Math.round((canvas.width / Math.max(1, canvas.height)) * 1000)) >>> 0;
  if (enterPlaying) {
    scene.camMode = 0;
    scene.anchorActive = false;
    scene.pose = { yaw: -580, pitch: firstPerson ? 120 : 280, distMm: firstPerson ? 1600 : 6200, aspectMilli };
    setGameState("playing");
    playModalChime(0, 0);
  } else {
    document.exitPointerLock?.();
    scene.camMode = 1;
    scene.anchorActive = true;
    scene.anchor = [0.0, 2.8, 0.0];
    scene.pose = { yaw: 460, pitch: 260, distMm: 18500, aspectMilli };
    setGameState("title");
  }
  syncHud();
}

function startOrResume() {
  document.activeElement?.blur?.();
  if (gameState === "paused") {
    if (btnResume) btnResume.textContent = "Resume";
    keys.clear();
    setGameState("playing");
    return;
  }
  resetArenaRun(true);
}

function togglePause() {
  if (gameState === "playing") {
    document.exitPointerLock?.();
    if (modalTitle) modalTitle.textContent = "Trials Paused";
    if (modalStats) {
      const lit = beaconsHarmonized.filter(Boolean).length;
      modalStats.textContent =
        `Beacons Harmonized: ${lit} / ${BEACON_COORDS.length} · Chronicle: ${chronicleTitle} (${chronicleSupply} relics)\n` +
        `Elapsed: ${Math.floor(runSeconds)}s · Patrol Deflections: ${droneDeflections}`;
    }
    if (btnResume) btnResume.textContent = "Resume";
    keys.clear();
    dragging = false;
    setGameState("paused");
  } else if (gameState === "paused") {
    document.activeElement?.blur?.();
    setGameState("playing");
  }
}

btnStart?.addEventListener("click", (e) => { e.currentTarget.blur?.(); startOrResume(); });
btnChronicle?.addEventListener("click", (e) => { e.currentTarget.blur?.(); stepChronicleAtPlayer(); });
btnResume?.addEventListener("click", (e) => { e.currentTarget.blur?.(); startOrResume(); });
btnRestart?.addEventListener("click", () => resetArenaRun(true));
btnTitle?.addEventListener("click", () => resetArenaRun(false));
btnPause?.addEventListener("click", (e) => { e.currentTarget.blur?.(); togglePause(); });
btnCam?.addEventListener("click", (e) => {
  e.currentTarget.blur?.();
  firstPerson = !firstPerson;
  scene.pose.distMm = firstPerson ? 1600 : 6200;
  syncHud();
});
btnAudio?.addEventListener("click", (e) => {
  e.currentTarget.blur?.();
  audioEnabled = !audioEnabled;
  btnAudio.setAttribute("aria-pressed", String(audioEnabled));
  btnAudio.textContent = audioEnabled ? "Audio: On" : "Audio";
  if (audioEnabled) playModalChime(2, 0);
});

touchPad?.querySelectorAll("button[data-move]").forEach((b) => {
  const code = b.dataset.move;
  const down = (e) => {
    e.preventDefault();
    if (code === "Space") jumpQueued = true;
    keys.add(code);
  };
  const up = () => keys.delete(code);
  b.addEventListener("pointerdown", down);
  b.addEventListener("pointerup", up);
  b.addEventListener("pointercancel", up);
  b.addEventListener("pointerleave", up);
});

canvas?.addEventListener("pointerdown", (e) => {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  canvas.setPointerCapture?.(e.pointerId);
});
canvas?.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  dragYaw -= dx * 0.0065;
  dragPitch += firstPerson ? -dy * 0.005 : dy * 0.0055;
});
canvas?.addEventListener("pointerup", () => { dragging = false; });
canvas?.addEventListener("pointercancel", () => { dragging = false; });

addEventListener("keydown", (e) => {
  if (gameState === "title" && (e.code === "Enter" || e.code === "Space")) {
    e.preventDefault();
    startOrResume();
    return;
  }
  if ((e.code === "KeyP" || e.code === "Escape") && !e.repeat) {
    if (gameState === "playing" || gameState === "paused") {
      e.preventDefault();
      togglePause();
      return;
    }
  }
  if (e.code === "KeyR" && !e.repeat && gameState !== "title") {
    resetArenaRun(true);
    return;
  }
  if (e.code === "KeyC" && !e.repeat && gameState === "playing") {
    firstPerson = !firstPerson;
    scene.pose.distMm = firstPerson ? 1600 : 6200;
    syncHud();
    return;
  }
  if (e.code === "KeyE" && !e.repeat && gameState === "playing") {
    stepChronicleAtPlayer();
    return;
  }
  if (e.code === "KeyM" && !e.repeat) {
    btnAudio?.click();
    return;
  }
  if (e.code === "Space") jumpQueued = true;
  keys.add(e.code);
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());
document.addEventListener("visibilitychange", () => { if (document.hidden) keys.clear(); });
canvas?.addEventListener("webglcontextlost", (e) => e.preventDefault());
canvas?.addEventListener("webglcontextrestored", async () => {
  renderer = await createBestRenderer(canvas);
  renderer?.setCsmSplits?.(PRISM_CSM_SPLIT_METERS);
});

let prevNow = performance.now();
function scheduleNextFrame() {
  if (renderer?.isSoftware) setTimeout(() => requestAnimationFrame(loop), 24);
  else requestAnimationFrame(loop);
}

function loop(now) {
  if (!ready || !renderer || document.hidden) {
    scheduleNextFrame();
    return;
  }
  const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) * 0.001));
  prevNow = now;

  const dpr = Math.min(window.devicePixelRatio || 1, renderer.isSoftware ? 1 : 2);
  const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const aspect = Math.max(0.2, w / h);
  const aspectMilli = Math.round(aspect * 1000) >>> 0;
  const dtMicros = Math.round(dt * 1_000_000) >>> 0;

  if (gameState === "title") {
    titleClock += dt;
    scene.applyCameraIntent(Math.round((dragYaw + dt * 0.22) * 1000) | 0, Math.round(dragPitch * 1000) | 0, 0, aspectMilli);
    dragYaw = 0;
    dragPitch = 0;
    scene.rebuildDynamic(titleClock);
  } else if (gameState === "playing") {
    runSeconds += dt;
    scene.applyCameraIntent(Math.round(dragYaw * 1000) | 0, Math.round(dragPitch * 1000) | 0, 0, aspectMilli);
    dragYaw = 0;
    dragPitch = 0;

    const fwd = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
    const strafe = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
    const speedScale = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 1.55 : 1.0;
    const jump = jumpQueued || keys.has("Space");
    jumpQueued = false;

    const cam0 = scene.solveCamera();
    const lookAz = Math.atan2(cam0.lookTarget[0] - cam0.eye[0], cam0.lookTarget[2] - cam0.eye[2]);
    scene.stepPhysics(dtMicros, fwd, strafe, lookAz, speedScale, jump);
    scene.rebuildDynamic(runSeconds);

    const px = scene.player.x;
    const py = scene.player.y - 1.55;
    const pz = scene.player.z;

    // Patrol droid proximity repulsion:
    const ma = scene.moverAngle + runSeconds * 0.45;
    const mx = Math.cos(ma) * 6.5, mz = Math.sin(ma) * 6.5;
    if (Math.hypot(px - mx, pz - mz) < 2.2) {
      droneDeflections += 1;
      const pushAz = Math.atan2(px - mx, pz - mz);
      scene.stepPhysics(45000, 1.0, 0, pushAz, 1.8, true);
      playModalChime(4, -0.4);
    }

    // Relay Beacon harmonization:
    const fdx = cam0.lookTarget[0] - cam0.eye[0], fdz = cam0.lookTarget[2] - cam0.eye[2];
    const fl = Math.hypot(fdx, fdz) || 1;
    const rx = -fdz / fl, rz = fdx / fl;
    for (let i = 0; i < beaconWorldPositions.length; i++) {
      if (beaconsHarmonized[i]) continue;
      const [bx, by, bz] = beaconWorldPositions[i];
      if (Math.hypot(px - bx, pz - bz) < 3.4 && Math.abs(py - by) < 3.6) {
        beaconsHarmonized[i] = true;
        const sDist = Math.max(1.0, Math.hypot(bx - cam0.eye[0], bz - cam0.eye[2]));
        const pan = Math.max(-1, Math.min(1, ((bx - cam0.eye[0]) * rx + (bz - cam0.eye[2]) * rz) / sDist));
        playModalChime(i + 1, pan);
        if (i === 0) stepChronicleAtPlayer();
      }
    }

    syncHud();
    if (beaconsHarmonized.every(Boolean)) {
      document.exitPointerLock?.();
      if (modalTitle) modalTitle.textContent = "All Sunspire Beacons Harmonized";
      if (modalStats) {
        modalStats.textContent =
          `Clear Time: ${Math.round(runSeconds)}s · Beacons: ${BEACON_COORDS.length} / ${BEACON_COORDS.length}\n` +
          `Chronicle: ${chronicleTitle} (${chronicleSupply} relics) · Patrol Deflections: ${droneDeflections}`;
      }
      if (btnResume) btnResume.textContent = "Play Again";
      keys.clear();
      dragging = false;
      setGameState("gameover");
    }
  }

  const tRender0 = performance.now();
  const cam = scene.solveCamera();
  const { staticViews, dynViews } = scene.getSplitViews();
  const instViews = computeBeaconInstanceViews(now * 0.0014);
  renderer.uploadSplitBuffers(staticViews, dynViews, instViews);

  const fov = Math.PI / 3.4;
  const proj = mat4Perspective(fov, aspect, 0.25, CSM_FAR_METERS);
  const view = mat4LookAt(cam.eye, cam.lookTarget, [0, 1, 0]);
  renderer.render(mat4Mul(proj, view), cam.eye, LOD3_SPEC, now * 0.001, cam.lookTarget, fov);
  const frameMicros = Math.max(50, Math.round((performance.now() - tRender0) * 1000));
  emaFrameMicros = Math.round(emaFrameMicros * 0.85 + frameMicros * 0.15);
  renderer.setRenderScale?.(emaFrameMicros > 14000 ? 850 : 1000);
  scheduleNextFrame();
}

async function boot() {
  renderer = await createBestRenderer(canvas);
  renderer?.setCsmSplits?.(PRISM_CSM_SPLIT_METERS);

  // Boot against Drake's live Pure-OM-2 backend + Pure-OM Wasm SIMD128 (zero upstream Wasm/Holo):
  const [health, w128] = await Promise.all([
    callOmegaApi("health"),
    loadOmegaWasmV128(),
  ]);
  omegaWasmV128 = w128;
  void callOmegaApi("world", { seed: activeWorldSeed });

  const params = new URLSearchParams(location.search);
  const reqDomain = params.get("domain");
  if (reqDomain) {
    try {
      const wpResp = await fetch(new URL("../generated/world-differentiation-profiles.json", import.meta.url));
      if (wpResp.ok) {
        const wpJson = await wpResp.json();
        const worlds = wpJson?.worlds || [];
        const foundIdx = worlds.findIndex((w) => w.slug === reqDomain || w.domainId === reqDomain);
        const found = foundIdx >= 0 ? worlds[foundIdx] : null;
        if (found) {
          activeWorldDomainIdx = foundIdx;
          activeWorldSeed = Number(found.seed) || PRISM_DEFAULT_WORLD_SEED;
          activeWorldTitle = found.title || activeWorldTitle;
          activeWorldSubtitle = `${found.environmentName} · ${found.defaultAppGenreLabel}`;
          if (Array.isArray(found.skyRgb) && found.skyRgb.length === 3) LOD3_SPEC.sky = found.skyRgb;
          if (Array.isArray(found.fogRgb) && found.fogRgb.length === 3) LOD3_SPEC.fog = found.fogRgb;
          document.title = `${activeWorldTitle} · 3D Playable World`;
          const h1 = document.querySelector(".title-h1");
          if (h1) h1.textContent = activeWorldTitle;
        }
      }
    } catch {
      // Fallback gracefully to default Sunspire Beacon Trials profile.
    }
  }

  const h1Credit = document.querySelector(".title-focal .title-h1");
  if (h1Credit && !document.querySelector('.title-focal a[href*="aienos.com/verdant"]')) {
    const credit = document.createElement("a");
    credit.href = "https://www.aienos.com/verdant/";
    credit.target = "_blank";
    credit.rel = "noopener";
    credit.textContent = "Powered by Omega Helix";
    credit.style.cssText = "font-size:0.74rem;color:inherit;text-decoration:none;opacity:0.82;margin-top:-4px;margin-bottom:4px;display:inline-block;";
    h1Credit.insertAdjacentElement("afterend", credit);
  }

  const autostart = params.get("autostart") === "1";
  resetArenaRun(autostart);
  ready = true;

  if (holoBadge) {
    const workers = health?.workers || 8;
    const v128Tag = omegaWasmV128 ? " · Pure-OM v128" : "";
    holoBadge.textContent = activeWorldSubtitle
      ? `${activeWorldSubtitle} · Harmonize ${BEACON_COORDS.length} Beacons · Omega Helix (${workers} cores${v128Tag})`
      : `Harmonize ${BEACON_COORDS.length} Coastal Beacons · Powered by Omega Helix (${workers} cores${v128Tag})`;
  }

  prevNow = performance.now();
  requestAnimationFrame(loop);
}

boot().catch((err) => {
  if (holoBadge) holoBadge.textContent = `Boot failed: ${err?.message || err}`;
  console.error("Sunspire Beacon Trials boot error:", err);
});
