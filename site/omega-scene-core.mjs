// Pure-Omega Scene, Camera, Physics, Procedural Worlds, 22-Joint Skeletal Animation,
// GLB 2.0 Keyframe/LBS & Snapshot Core.
// Authored by M. Drake Stapleton (Omega Helix / omega-verdant).
// Replaces third-party Rust verdant-wasm.wasm & verdant-uorc.wasm with Pure-OM backend calls
// plus Pure-OM compiled WebAssembly SIMD128 (/api/omega/wasm/v128).

import {
  HUMANOID_JOINT_NAMES,
  emitArticulatedCharacter,
  evaluateGlbAnimation,
  evaluateHumanoid22Pose,
  evaluateNpcState,
  matEmissive,
  matMetal,
  parseGlbRig,
} from "./omega-rig-anim.mjs";
import {
  WORLD_PACKS,
  addSentinelDrone,
  buildBlankStageStatic,
  buildDomainWorldStatic,
  computeTerrainHeight,
  emitStudioPrimitive,
  emitWorldDynamicMechanisms,
} from "./omega-worlds.mjs";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const DOMAIN_PACKS = WORLD_PACKS;
export { HUMANOID_JOINT_NAMES };

export function fnv64Hex(bytes) {
  let h = 0xcbf29ce484222325n;
  const p = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < bytes.length; i++) {
    h = ((h ^ BigInt(bytes[i])) * p) & mask;
  }
  return h.toString(16).padStart(16, "0");
}

export async function callOmegaApi(endpoint, payload = null) {
  try {
    const opts = payload
      ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }
      : { method: "GET" };
    const r = await fetch(`/api/omega/${endpoint}`, opts);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

export async function loadOmegaWasmV128() {
  try {
    const r = await fetch("/api/omega/wasm/v128");
    if (!r.ok) return null;
    const buf = await r.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(buf, {});
    return instance.exports;
  } catch {
    return null;
  }
}

export function createMeshBuilder() {
  const pos = [];
  const norm = [];
  const col = [];
  const uv = [];
  const idx = [];

  function vertCount() {
    return pos.length / 3;
  }

  function pushVert(px, py, pz, nx, ny, nz, r, g, b, u = -2, v = -2) {
    const id = pos.length / 3;
    pos.push(px, py, pz);
    norm.push(nx, ny, nz);
    col.push(r, g, b);
    // Keep procedural UVs at (-2, -2) so WebGL2/WebGPU never accidentally sample a GLB texture on procedural meshes:
    uv.push(u < -0.5 ? u : -2, v < -0.5 ? v : -2);
    return id;
  }

  function idxPush(...ids) {
    idx.push(...ids);
  }

  function addQuad(a, b, c, d) {
    idx.push(a, b, c, a, c, d);
  }

  function addBox(cx, cy, cz, sx, sy, sz, color, yaw = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const xform = (x, y, z) => [cx + x * ca - z * sa, cy + y, cz + x * sa + z * ca];
    const rN = (nx, ny, nz) => [nx * ca - nz * sa, ny, nx * sa + nz * ca];
    const faces = [
      { n: [0, 0, 1], v: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
      { n: [0, 0, -1], v: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
      { n: [1, 0, 0], v: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
      { n: [-1, 0, 0], v: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
      { n: [0, 1, 0], v: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
      { n: [0, -1, 0], v: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
    ];
    const [r, g, b] = color;
    for (const f of faces) {
      const [nx, ny, nz] = rN(f.n[0], f.n[1], f.n[2]);
      const ids = f.v.map((pt) => {
        const [px, py, pz] = xform(pt[0], pt[1], pt[2]);
        return pushVert(px, py, pz, nx, ny, nz, r, g, b);
      });
      addQuad(ids[0], ids[1], ids[2], ids[3]);
    }
  }

  function addSphere(cx, cy, cz, rx, ry, rz, color, segU = 12, segV = 8) {
    const [r, g, b] = color;
    const base = pos.length / 3;
    for (let j = 0; j <= segV; j++) {
      const phi = (j / segV) * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let i = 0; i <= segU; i++) {
        const th = (i / segU) * Math.PI * 2;
        const nx = sp * Math.cos(th), ny = cp, nz = sp * Math.sin(th);
        pushVert(cx + nx * rx, cy + ny * ry, cz + nz * rz, nx, ny, nz, r, g, b);
      }
    }
    const stride = segU + 1;
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const a = base + j * stride + i;
        const b0 = a + 1;
        const c = a + stride;
        const d = c + 1;
        idx.push(a, c, b0, b0, c, d);
      }
    }
  }

  function addCylinder(cx, cy, cz, rad, h, color, segs = 14) {
    const [r, g, b] = color;
    const hy = h * 0.5;
    const base = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      const nx = Math.cos(th), nz = Math.sin(th);
      pushVert(cx + nx * rad, cy - hy, cz + nz * rad, nx, 0, nz, r, g, b);
      pushVert(cx + nx * rad, cy + hy, cz + nz * rad, nx, 0, nz, r, g, b);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const topC = pushVert(cx, cy + hy, cz, 0, 1, 0, r, g, b);
    for (let i = 0; i < segs; i++) {
      const th0 = (i / segs) * Math.PI * 2;
      const th1 = ((i + 1) / segs) * Math.PI * 2;
      const v0 = pushVert(cx + Math.cos(th0) * rad, cy + hy, cz + Math.sin(th0) * rad, 0, 1, 0, r, g, b);
      const v1 = pushVert(cx + Math.cos(th1) * rad, cy + hy, cz + Math.sin(th1) * rad, 0, 1, 0, r, g, b);
      idx.push(topC, v1, v0);
    }
  }

  function addCone(cx, cy, cz, rad, h, color, segs = 14) {
    const [r, g, b] = color;
    const hy = h * 0.5;
    for (let i = 0; i < segs; i++) {
      const th0 = (i / segs) * Math.PI * 2;
      const th1 = ((i + 1) / segs) * Math.PI * 2;
      const thM = (th0 + th1) * 0.5;
      const nx = Math.cos(thM), nz = Math.sin(thM);
      const apex = pushVert(cx, cy + hy, cz, nx, 0.45, nz, r, g, b);
      const v0 = pushVert(cx + Math.cos(th0) * rad, cy - hy, cz + Math.sin(th0) * rad, Math.cos(th0), 0.35, Math.sin(th0), r, g, b);
      const v1 = pushVert(cx + Math.cos(th1) * rad, cy - hy, cz + Math.sin(th1) * rad, Math.cos(th1), 0.35, Math.sin(th1), r, g, b);
      idx.push(apex, v1, v0);
    }
  }

  function addPrimitive(obj) {
    emitStudioPrimitive({ pushVert, idxPush, addQuad, addBox, addSphere, addCylinder, addCone, vertCount }, obj);
  }

  function finish(epoch = 1) {
    return {
      epoch,
      pos: new Float32Array(pos),
      norm: new Float32Array(norm),
      col: new Float32Array(col),
      uv: new Float32Array(uv),
      idx: new Uint32Array(idx),
      tris: Math.floor(idx.length / 3),
    };
  }

  return { vertCount, pushVert, idxPush, addQuad, addBox, addSphere, addCylinder, addCone, addPrimitive, finish };
}

export class OmegaSceneState {
  constructor() {
    this.seed = 7n;
    this.lodRank = 3;
    this.stageMode = "blank"; // "blank" | "domain" | "glb"
    this.domainIdx = 0;
    this.staticEpoch = 1;
    this.dynEpoch = 1;
    this.instEpoch = 1;
    this.instCount = 0;
    this.camMode = 1; // 0=explorer, 1=orbit/landmark
    this.anchorActive = true;
    this.anchor = [0.0, 1.4, 0.0];
    this.pose = { yaw: 460, pitch: 280, distMm: 16500, aspectMilli: 1600 };
    this.player = { x: 0.0, y: 1.55, z: 6.0, vy: 0.0, vx: 0.0, vz: 0.0, speed: 0.0, facingYaw: Math.PI, airborne: false };
    this.moverAngle = 0.0;
    this.lastSimClockSec = 0.0;
    this.nextObjId = 1;
    this.objects = [];
    this.customMesh = null;
    this.glbRig = null;
    this.staticMesh = null;
    this.dynMesh = null;
    this.instMesh = null;
    this.organModes = new Uint8Array(11);
    this.storyStateIdx = 0;
    this.storySupply = 4;
    this.projectModels = [];
    this.streams = [
      { streamId: "polyhaven", label: "Poly Haven CC0", authority: "Poly Haven", adapterKind: "polyhaven", endpointUrl: "https://api.polyhaven.com", targetParts: ["stage-environment"], enabled: true },
      { streamId: "smithsonian", label: "Smithsonian 3D", authority: "Smithsonian", adapterKind: "schema-org-catalog", endpointUrl: "https://3d.si.edu", targetParts: ["hero-props"], enabled: true },
    ];
    this.knowledgeCount = 0;
    this.hostEnvelope = { maxTex: 2048, isSoftware: false, threads: 8, frameMicros: 6000, viewportWidth: 1920, viewportHeight: 1080, recommendedRenderScalePermille: 1000 };
    this.skyLabel = "Procedural Atmosphere";
    this.vcsHistory = [];
    this.rebuildStatic();
    this.rebuildDynamic(0);
  }

  terrainHeight(x, z) {
    return computeTerrainHeight(this.stageMode, this.domainIdx, Number(this.seed % 997n), x, z);
  }

  rebuildStatic() {
    this.staticEpoch++;
    if (this.stageMode === "glb") {
      if (this.glbRig?.hasAnimation) {
        // Minimal dark plinth under animated LBS GLB so the animated rig lives in dynMesh without double-draw:
        const mb = createMeshBuilder();
        mb.addCylinder(0, -0.08, 0, 5.4, 0.16, [0.16, 0.18, 0.22], 28);
        this.staticMesh = mb.finish(this.staticEpoch);
        return;
      }
      if (this.customMesh) {
        this.staticMesh = { ...this.customMesh, epoch: this.staticEpoch };
        return;
      }
    }
    const mb = createMeshBuilder();
    if (this.stageMode === "blank") {
      buildBlankStageStatic(mb);
    } else {
      buildDomainWorldStatic(
        mb,
        this.domainIdx,
        Number(this.seed % 997n),
        this.lodRank,
        (x, z) => this.terrainHeight(x, z),
      );
    }
    // Studio user-placed architectural objects:
    for (const obj of this.objects) {
      mb.addPrimitive(obj);
    }
    this.staticMesh = mb.finish(this.staticEpoch);
  }

  rebuildDynamic(simClockSec = 0) {
    this.lastSimClockSec = simClockSec || 0;
    this.dynEpoch++;

    if (this.stageMode === "glb") {
      if (this.glbRig?.hasAnimation) {
        this.dynMesh = evaluateGlbAnimation(this.glbRig, this.lastSimClockSec, true);
      } else {
        this.dynMesh = null;
      }
      return;
    }

    const mb = createMeshBuilder();
    const t = this.lastSimClockSec;
    const hFn = (x, z) => this.terrainHeight(x, z);

    // 1. Articulated 22-joint Explorer Avatar with analytic 2-bone Foot IK & flowing cape:
    const px = this.stageMode === "blank" ? -2.8 : this.player.x;
    const pz = this.stageMode === "blank" ? 2.8 : this.player.z;
    const baseG = hFn(px, pz);
    const py = this.stageMode === "blank" ? 0.20 : Math.max(baseG, this.player.y - 1.55);
    const explorerPose = evaluateHumanoid22Pose({
      x: px,
      z: pz,
      groundY: py,
      yaw: this.stageMode === "blank" ? 0.65 : this.player.facingYaw,
      speed: this.stageMode === "blank" ? 0 : this.player.speed,
      vy: this.player.vy,
      airborne: this.stageMode === "blank" ? false : this.player.airborne,
      timeSec: t,
      phaseOffset: 0,
      gesture: this.stageMode === "blank" ? "inspect" : "idle",
      terrainHeightFn: hFn,
    });
    emitArticulatedCharacter(mb, explorerPose, "explorer");

    // 2. World NPCs (22-joint articulated rigs patrolling terrain with Foot IK & directives):
    if (this.stageMode === "domain") {
      const pack = DOMAIN_PACKS[this.domainIdx] || DOMAIN_PACKS[0];
      pack.npcs.forEach((npc, idx) => {
        const st = evaluateNpcState(npc, idx, t, this.player, hFn);
        const npcPose = evaluateHumanoid22Pose({
          x: st.x,
          z: st.z,
          groundY: st.groundY,
          yaw: st.yaw,
          speed: st.speed,
          timeSec: t,
          phaseOffset: (idx + 1) * 2.1,
          gesture: st.gesture,
          terrainHeightFn: hFn,
        });
        emitArticulatedCharacter(mb, npcPose, npc.style || "harbor-pilot");
      });
    }

    // 3. Autonomous Gyroscopic Sentinel Patrol Drone (metallic rings + pulsing emissive core):
    const a = this.moverAngle + t * 0.45;
    const orbitR = this.stageMode === "blank" ? 4.8 : 6.5;
    const mx = Math.cos(a) * orbitR;
    const mz = Math.sin(a) * orbitR;
    const my = hFn(mx, mz) + (this.stageMode === "blank" ? 1.85 : 2.15) + 0.24 * Math.sin(t * 2.2);
    const droneAccent = this.domainIdx === 3 ? matMetal(0.72, 0.76, 0.84) : matMetal(0.92, 0.72, 0.28);
    const droneCore = this.domainIdx === 3 ? matEmissive(0.98, 0.44, 0.22) : matEmissive(0.24, 0.90, 0.98);
    addSentinelDrone(mb, mx, my, mz, -a, t, droneAccent, droneCore);

    // 4. World-specific dynamic living mechanisms (Fresnel lighthouse, sailboats, seabirds, armillary, fireflies, plasma rings):
    emitWorldDynamicMechanisms(mb, this.stageMode, this.domainIdx, t, hFn);

    this.dynMesh = mb.finish(this.dynEpoch);
  }

  configureInstanced(count) {
    this.instCount = Math.max(0, Math.min(65535, count | 0));
    this.instEpoch++;
    if (this.instCount === 0) {
      this.instMesh = null;
      return;
    }
    const mb = createMeshBuilder();
    mb.addBox(0, 0.5, 0, 0.6, 1.0, 0.6, [2.42, 0.72, 0.54]);
    const base = mb.finish(this.instEpoch);
    const data = new Float32Array(this.instCount * 16);
    const side = Math.ceil(Math.sqrt(this.instCount));
    for (let i = 0; i < this.instCount; i++) {
      const gx = ((i % side) - side * 0.5) * 1.4;
      const gz = (Math.floor(i / side) - side * 0.5) * 1.4;
      const gy = this.terrainHeight(gx, gz);
      const o = i * 16;
      data[o + 0] = 1; data[o + 3] = 1;
      data[o + 5] = 1; data[o + 7] = 1;
      data[o + 10] = 1; data[o + 11] = 1;
      data[o + 12] = gx; data[o + 13] = gy; data[o + 14] = gz; data[o + 15] = 1;
    }
    this.instMesh = { ...base, instCount: this.instCount, data };
  }

  getSplitViews() {
    const s = this.staticMesh;
    const d = this.dynMesh;
    const i = this.instMesh;
    const tris = (s?.tris || 0) + (d?.tris || 0) + (i ? i.tris * i.instCount : 0);
    return { staticViews: s, dynViews: d, instViews: i, tris };
  }

  solveCamera() {
    const yaw = this.pose.yaw / 1000;
    const pitch = Math.max(-1.2, Math.min(1.42, this.pose.pitch / 1000));
    const dist = Math.max(1.2, Math.min(120.0, this.pose.distMm / 1000));
    const target = this.camMode === 0
      ? [this.player.x, this.player.y, this.player.z]
      : [this.anchor[0], this.anchor[1], this.anchor[2]];
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    let ex = target[0] + Math.sin(yaw) * cp * dist;
    let ey = target[1] + sp * dist;
    let ez = target[2] + Math.cos(yaw) * cp * dist;
    const minGround = Math.max(-0.1, this.terrainHeight(ex, ez)) + 0.65;
    let obstructed = false;
    if (ey < minGround) {
      ey = minGround;
      obstructed = true;
    }
    const clearanceMm = Math.max(0, Math.round((ey - Math.max(-0.32, this.terrainHeight(ex, ez))) * 1000));
    return {
      eye: [ex, ey, ez],
      lookTarget: target,
      yawRad: yaw,
      camMode: this.camMode,
      obstructed,
      clearanceMm,
    };
  }

  applyCameraIntent(dYawM, dPitchM, dDistM, aspectMilli) {
    this.pose.yaw = (this.pose.yaw + dYawM) | 0;
    this.pose.pitch = Math.max(-1150, Math.min(1400, (this.pose.pitch + dPitchM) | 0));
    this.pose.distMm = Math.max(1500, Math.min(95000, (this.pose.distMm + dDistM) | 0));
    if (aspectMilli > 0) this.pose.aspectMilli = aspectMilli;
  }

  stepPhysics(dtMicros, fwd, strafe, lookAzimuth, speedScale, jump) {
    const dt = Math.min(0.05, Math.max(0.001, dtMicros / 1_000_000));
    const spd = 6.2 * (speedScale || 1.0);
    const fx = Math.sin(lookAzimuth), fz = Math.cos(lookAzimuth);
    // Right-handed screen-right vector: R = F x Up = (-fz, 0, +fx)
    const rx = -Math.cos(lookAzimuth), rz = Math.sin(lookAzimuth);
    const vx = (fx * fwd + rx * strafe) * spd;
    const vz = (fz * fwd + rz * strafe) * spd;
    this.player.vx = vx;
    this.player.vz = vz;
    this.player.speed = Math.hypot(vx, vz);
    if (this.player.speed > 0.15) {
      const targetYaw = Math.atan2(vx, vz);
      let diff = targetYaw - this.player.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.player.facingYaw += diff * Math.min(1, dt * 12.0);
    }
    this.player.x += vx * dt;
    this.player.z += vz * dt;
    const groundY = Math.max(-0.28, this.terrainHeight(this.player.x, this.player.z)) + 1.55;
    if (jump && Math.abs(this.player.y - groundY) < 0.12) {
      this.player.vy = 5.8;
      this.player.airborne = true;
    }
    this.player.vy -= 14.5 * dt;
    this.player.y += this.player.vy * dt;
    if (this.player.y <= groundY) {
      this.player.y = groundY;
      this.player.vy = 0;
      this.player.airborne = false;
    }
    this.moverAngle += dt * 0.45;
  }

  encodeSnapshotBytes() {
    const obj = {
      magic: "OMSN01",
      seed: Number(this.seed),
      lodRank: this.lodRank,
      stageMode: this.stageMode,
      domainIdx: this.domainIdx,
      anchor: this.anchor,
      pose: this.pose,
      objects: this.objects,
    };
    return encoder.encode(JSON.stringify(obj));
  }

  restoreSnapshotBytes(raw) {
    try {
      const txt = decoder.decode(raw);
      const parsed = JSON.parse(txt);
      if (parsed?.magic !== "OMSN01") return false;
      this.seed = BigInt(Math.max(1, Number(parsed.seed) || 7));
      this.lodRank = Math.max(0, Math.min(4, Number(parsed.lodRank) || 3));
      this.stageMode = parsed.stageMode || "blank";
      this.domainIdx = Math.max(0, Math.min(3, Number(parsed.domainIdx) || 0));
      if (Array.isArray(parsed.anchor) && parsed.anchor.length === 3) this.anchor = parsed.anchor.map(Number);
      if (parsed.pose) this.pose = { ...this.pose, ...parsed.pose };
      this.objects = Array.isArray(parsed.objects) ? parsed.objects : [];
      this.nextObjId = this.objects.reduce((m, o) => Math.max(m, (o.id | 0) + 1), 1);
      this.rebuildStatic();
      this.rebuildDynamic(this.lastSimClockSec);
      return true;
    } catch {
      return false;
    }
  }

  getObserverSnapshot() {
    const pack = DOMAIN_PACKS[this.domainIdx] || DOMAIN_PACKS[0];
    return {
      backend: "pure-om-2",
      domainSlug: this.stageMode === "blank" ? "studio-blank" : pack.slug,
      domainTitle: this.stageMode === "blank" ? "Blank Studio Stage" : pack.title,
      seed: Number(this.seed),
      npcs: pack.npcs,
      streams: this.streams,
      hostEnvelope: this.hostEnvelope,
      skyLabel: this.skyLabel,
      knowledgePassages: this.knowledgeCount,
      modelsCount: this.projectModels.length,
      parts: [
        { slot: "stage-environment", source: "omega-verdant", label: this.skyLabel, tier: 4 },
        { slot: "hero-props", source: "omega-verdant", label: `${this.objects.length} Studio Objects`, tier: 3 },
      ],
    };
  }
}

// Pure Drake GLB 2.0 binary parser with full keyframe & LBS skeletal rig extraction:
export function parseGlbToMesh(rawBytes, appendTo = null) {
  const rig = parseGlbRig(rawBytes);
  if (!rig) return null;
  const evaluated = evaluateGlbAnimation(rig, 0, !appendTo);
  if (!appendTo) {
    return { ...evaluated, rig, hasAnimation: rig.hasAnimation };
  }
  // Compose/append onto existing mesh:
  const vBase = appendTo.pos.length / 3;
  const pos = new Float32Array(appendTo.pos.length + evaluated.pos.length);
  pos.set(appendTo.pos, 0);
  // Offset composed asset cleanly beside the existing stage geometry:
  for (let i = 0; i < evaluated.pos.length; i += 3) {
    pos[appendTo.pos.length + i] = evaluated.pos[i] + 5.2;
    pos[appendTo.pos.length + i + 1] = evaluated.pos[i + 1];
    pos[appendTo.pos.length + i + 2] = evaluated.pos[i + 2];
  }
  const norm = new Float32Array(appendTo.norm.length + evaluated.norm.length);
  norm.set(appendTo.norm, 0); norm.set(evaluated.norm, appendTo.norm.length);
  const col = new Float32Array(appendTo.col.length + evaluated.col.length);
  col.set(appendTo.col, 0); col.set(evaluated.col, appendTo.col.length);
  const uv = new Float32Array(appendTo.uv.length + evaluated.uv.length);
  uv.set(appendTo.uv, 0); uv.set(evaluated.uv, appendTo.uv.length);
  const idx = new Uint32Array(appendTo.idx.length + evaluated.idx.length);
  idx.set(appendTo.idx, 0);
  for (let k = 0; k < evaluated.idx.length; k++) idx[appendTo.idx.length + k] = vBase + evaluated.idx[k];
  return {
    epoch: (appendTo.epoch || 1) + 1,
    pos, norm, col, uv, idx,
    tris: Math.floor(idx.length / 3),
    rig: null,
    hasAnimation: false,
  };
}

// Pure Drake GLB 2.0 binary exporter
export function exportMeshToGlb(mesh) {
  if (!mesh || !mesh.pos?.length || !mesh.idx?.length) return null;
  const posBytes = new Uint8Array(mesh.pos.buffer, mesh.pos.byteOffset, mesh.pos.byteLength);
  const normBytes = new Uint8Array(mesh.norm.buffer, mesh.norm.byteOffset, mesh.norm.byteLength);
  const idxBytes = new Uint8Array(mesh.idx.buffer, mesh.idx.byteOffset, mesh.idx.byteLength);
  const binLen = posBytes.byteLength + normBytes.byteLength + idxBytes.byteLength;
  const binPad = (4 - (binLen & 3)) & 3;
  const vCount = mesh.pos.length / 3;
  const jsonObj = {
    asset: { version: "2.0", generator: "Omega Helix Pure-OM-2" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 }] }],
    buffers: [{ byteLength: binLen }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.byteLength },
      { buffer: 0, byteOffset: posBytes.byteLength, byteLength: normBytes.byteLength },
      { buffer: 0, byteOffset: posBytes.byteLength + normBytes.byteLength, byteLength: idxBytes.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vCount, type: "VEC3" },
      { bufferView: 1, componentType: 5126, count: vCount, type: "VEC3" },
      { bufferView: 2, componentType: 5125, count: mesh.idx.length, type: "SCALAR" },
    ],
  };
  const jsonRaw = encoder.encode(JSON.stringify(jsonObj));
  const jsonPad = (4 - (jsonRaw.byteLength & 3)) & 3;
  const total = 12 + 8 + jsonRaw.byteLength + jsonPad + 8 + binLen + binPad;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonRaw.byteLength + jsonPad, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonRaw, 20);
  for (let i = 0; i < jsonPad; i++) out[20 + jsonRaw.byteLength + i] = 0x20;
  const bOff = 20 + jsonRaw.byteLength + jsonPad;
  dv.setUint32(bOff, binLen + binPad, true);
  dv.setUint32(bOff + 4, 0x004e4942, true);
  let cur = bOff + 8;
  out.set(posBytes, cur); cur += posBytes.byteLength;
  out.set(normBytes, cur); cur += normBytes.byteLength;
  out.set(idxBytes, cur);
  return out;
}

// Pure-OM 2-of-3 STCH parity sharding (paired with live /api/omega/mesh STCH2 4-of-8 verification)
export function encodeStitchShards2of3(source) {
  const half = Math.ceil(source.byteLength / 2);
  const makeShard = (idx, payload) => {
    const out = new Uint8Array(12 + payload.byteLength);
    const dv = new DataView(out.buffer);
    out[0] = 0x53; out[1] = 0x54; out[2] = 0x43; out[3] = 0x48; // "STCH"
    dv.setUint32(4, source.byteLength, true);
    dv.setUint32(8, idx, true);
    out.set(payload, 12);
    return out;
  };
  const s0 = new Uint8Array(half);
  const s1 = new Uint8Array(half);
  const s2 = new Uint8Array(half);
  s0.set(source.subarray(0, Math.min(half, source.byteLength)));
  if (source.byteLength > half) s1.set(source.subarray(half));
  for (let i = 0; i < half; i++) s2[i] = s0[i] ^ s1[i];
  return [makeShard(0, s0), makeShard(1, s1), makeShard(2, s2)];
}

export function recoverStitchShards2of3(shardA, shardB) {
  if (shardA.byteLength < 12 || shardB.byteLength < 12) return null;
  const dvA = new DataView(shardA.buffer, shardA.byteOffset, shardA.byteLength);
  const dvB = new DataView(shardB.buffer, shardB.byteOffset, shardB.byteLength);
  const origLen = dvA.getUint32(4, true);
  if (origLen !== dvB.getUint32(4, true)) return null;
  const idxA = dvA.getUint32(8, true), idxB = dvB.getUint32(8, true);
  if (idxA === idxB) return null;
  const pA = shardA.subarray(12), pB = shardB.subarray(12);
  if (pA.byteLength !== pB.byteLength) return null;
  const half = pA.byteLength;
  const map = new Map([[idxA, pA], [idxB, pB]]);
  const d0 = map.get(0) || new Uint8Array(half).map((_, i) => map.get(1)[i] ^ map.get(2)[i]);
  const d1 = map.get(1) || new Uint8Array(half).map((_, i) => map.get(0)[i] ^ map.get(2)[i]);
  const full = new Uint8Array(half * 2);
  full.set(d0, 0);
  full.set(d1, half);
  return full.subarray(0, origLen).slice();
}
