// Pure-Omega Scene, Camera, Physics, Procedural Geometry, GLB 2.0 & Snapshot Core
// Authored by M. Drake Stapleton (Omega Helix / omega-verdant).
// Replaces third-party Rust verdant-wasm.wasm & verdant-uorc.wasm with Pure-OM backend calls
// plus Pure-OM compiled WebAssembly SIMD128 (/api/omega/wasm/v128).

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const DOMAIN_PACKS = [
  {
    idx: 0,
    slug: "sunspire-regatta",
    title: "Sunspire Regatta",
    seed: 101,
    groundColor: [0.16, 0.44, 0.56],
    accentColor: [0.92, 0.72, 0.34],
    sky: [0.16, 0.34, 0.52],
    fog: [0.34, 0.52, 0.64],
    anchor: [0.0, 2.2, 0.0],
    dist: 18.0,
    npcs: [
      { id: "harbor-pilot", name: "Harbor Pilot", directive: "Chart regatta buoys" },
      { id: "wind-warden", name: "Wind Warden", directive: "Monitor gust shear" },
    ],
  },
  {
    idx: 1,
    slug: "aethelgard-citadel",
    title: "Aethelgard Citadel",
    seed: 202,
    groundColor: [0.22, 0.38, 0.28],
    accentColor: [0.76, 0.72, 0.64],
    sky: [0.14, 0.24, 0.38],
    fog: [0.26, 0.34, 0.42],
    anchor: [2.2, 3.8, 9.2],
    dist: 18.5,
    npcs: [
      { id: "gate-keeper", name: "Citadel Keeper", directive: "Patrol outer ramparts" },
      { id: "archivist", name: "Stone Archivist", directive: "Index vault tablets" },
    ],
  },
  {
    idx: 2,
    slug: "sky-sanctuary",
    title: "Sky Sanctuary",
    seed: 303,
    groundColor: [0.34, 0.54, 0.44],
    accentColor: [0.88, 0.86, 0.78],
    sky: [0.24, 0.46, 0.68],
    fog: [0.56, 0.68, 0.78],
    anchor: [0.0, 4.5, 0.0],
    dist: 19.0,
    npcs: [
      { id: "sky-herald", name: "Sky Herald", directive: "Maintain cloud beacons" },
    ],
  },
  {
    idx: 3,
    slug: "neon-spire",
    title: "Neon Spire",
    seed: 404,
    groundColor: [0.12, 0.14, 0.20],
    accentColor: [0.22, 0.82, 0.94],
    sky: [0.05, 0.07, 0.14],
    fog: [0.08, 0.11, 0.18],
    anchor: [0.0, 4.0, 0.0],
    dist: 20.0,
    npcs: [
      { id: "grid-courier", name: "Grid Courier", directive: "Route optical packets" },
    ],
  },
];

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

  function pushVert(px, py, pz, nx, ny, nz, r, g, b, u = 0, v = 0) {
    const id = pos.length / 3;
    pos.push(px, py, pz);
    norm.push(nx, ny, nz);
    col.push(r, g, b);
    uv.push(u, v);
    return id;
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
      const ids = f.v.map((pt, k) => {
        const [px, py, pz] = xform(pt[0], pt[1], pt[2]);
        return pushVert(px, py, pz, nx, ny, nz, r, g, b, k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0);
      });
      addQuad(ids[0], ids[1], ids[2], ids[3]);
    }
  }

  function addSphere(cx, cy, cz, rx, ry, rz, color, segU = 14, segV = 10) {
    const [r, g, b] = color;
    const base = pos.length / 3;
    for (let j = 0; j <= segV; j++) {
      const phi = (j / segV) * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let i = 0; i <= segU; i++) {
        const th = (i / segU) * Math.PI * 2;
        const nx = sp * Math.cos(th), ny = cp, nz = sp * Math.sin(th);
        pushVert(cx + nx * rx, cy + ny * ry, cz + nz * rz, nx, ny, nz, r, g, b, i / segU, j / segV);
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

  function addCylinder(cx, cy, cz, rad, h, color, segs = 16) {
    const [r, g, b] = color;
    const hy = h * 0.5;
    const base = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      const nx = Math.cos(th), nz = Math.sin(th);
      pushVert(cx + nx * rad, cy - hy, cz + nz * rad, nx, 0, nz, r, g, b, i / segs, 0);
      pushVert(cx + nx * rad, cy + hy, cz + nz * rad, nx, 0, nz, r, g, b, i / segs, 1);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const topC = pushVert(cx, cy + hy, cz, 0, 1, 0, r, g, b, 0.5, 0.5);
    for (let i = 0; i < segs; i++) {
      const th0 = (i / segs) * Math.PI * 2;
      const th1 = ((i + 1) / segs) * Math.PI * 2;
      const v0 = pushVert(cx + Math.cos(th0) * rad, cy + hy, cz + Math.sin(th0) * rad, 0, 1, 0, r, g, b, 0, 0);
      const v1 = pushVert(cx + Math.cos(th1) * rad, cy + hy, cz + Math.sin(th1) * rad, 0, 1, 0, r, g, b, 1, 1);
      idx.push(topC, v1, v0);
    }
  }

  function addCone(cx, cy, cz, rad, h, color, segs = 16) {
    const [r, g, b] = color;
    const hy = h * 0.5;
    for (let i = 0; i < segs; i++) {
      const th0 = (i / segs) * Math.PI * 2;
      const th1 = ((i + 1) / segs) * Math.PI * 2;
      const thM = (th0 + th1) * 0.5;
      const nx = Math.cos(thM), nz = Math.sin(thM);
      const apex = pushVert(cx, cy + hy, cz, nx, 0.45, nz, r, g, b, 0.5, 1);
      const v0 = pushVert(cx + Math.cos(th0) * rad, cy - hy, cz + Math.sin(th0) * rad, Math.cos(th0), 0.35, Math.sin(th0), r, g, b, 0, 0);
      const v1 = pushVert(cx + Math.cos(th1) * rad, cy - hy, cz + Math.sin(th1) * rad, Math.cos(th1), 0.35, Math.sin(th1), r, g, b, 1, 0);
      idx.push(apex, v1, v0);
    }
  }

  function addPrimitive(obj) {
    const [x, y, z] = obj.pos || [0, 0, 0];
    const [sx, sy, sz] = obj.scale || [1.5, 1.5, 1.5];
    const colRgb = obj.color || [0.82, 0.35, 0.18];
    const yaw = (obj.yawMilli || 0) / 1000;
    const k = obj.primKind | 0;
    if (k === 1) {
      addSphere(x, y + sy * 0.5, z, sx * 0.5, sy * 0.5, sz * 0.5, colRgb);
    } else if (k === 2 || k === 3) {
      addCylinder(x, y + sy * 0.5, z, Math.max(sx, sz) * 0.45, sy, colRgb);
    } else if (k === 4) {
      addCone(x, y + sy * 0.5, z, Math.max(sx, sz) * 0.5, sy, colRgb);
    } else {
      addBox(x, y + sy * 0.5, z, sx, sy, sz, colRgb, yaw);
    }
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

  return { pushVert, addQuad, addBox, addSphere, addCylinder, addCone, addPrimitive, finish };
}

export class OmegaSceneState {
  constructor() {
    this.seed = 7n;
    this.lodRank = 3;
    this.stageMode = "blank"; // "blank" | "domain" | "glb"
    this.domainIdx = 0;
    this.staticEpoch = 1;
    this.instEpoch = 1;
    this.instCount = 0;
    this.camMode = 1; // 0=explorer, 1=orbit/landmark
    this.anchorActive = true;
    this.anchor = [0.0, 1.2, 0.0];
    this.pose = { yaw: 460, pitch: 280, distMm: 16500, aspectMilli: 1600 };
    this.player = { x: 0.0, y: 1.55, z: 6.0, vy: 0.0 };
    this.moverAngle = 0.0;
    this.nextObjId = 1;
    this.objects = [];
    this.customMesh = null;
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
    if (this.stageMode === "blank") return 0.0;
    const s = Number(this.seed % 997n) * 0.017;
    if (this.domainIdx === 0) {
      const r = Math.hypot(x, z);
      return r < 8.5 ? 0.4 + 0.15 * Math.cos(r * 0.5) : -0.15 + 0.12 * Math.sin(x * 0.25 + s) * Math.cos(z * 0.25);
    }
    if (this.domainIdx === 2) {
      return 1.2 + 0.45 * Math.sin(x * 0.16 + s) * Math.cos(z * 0.16);
    }
    if (this.domainIdx === 3) {
      return 0.0 + (Math.abs(x) < 12 && Math.abs(z) < 12 ? 0.0 : 0.4 * Math.sin(x * 0.2));
    }
    return 0.55 * Math.sin(x * 0.14 + s) * Math.cos(z * 0.14) + 0.25 * Math.cos((x + z) * 0.09);
  }

  rebuildStatic() {
    this.staticEpoch++;
    if (this.stageMode === "glb" && this.customMesh) {
      this.staticMesh = { ...this.customMesh, epoch: this.staticEpoch };
      return;
    }
    const mb = createMeshBuilder();
    const gridN = this.lodRank >= 3 ? 28 : this.lodRank === 2 ? 20 : 12;
    const halfSpan = this.stageMode === "blank" ? 18.0 : 28.0;
    const pack = DOMAIN_PACKS[this.domainIdx] || DOMAIN_PACKS[0];
    const gc = this.stageMode === "blank" ? [0.22, 0.24, 0.28] : pack.groundColor;

    // Ground grid
    const stride = gridN + 1;
    for (let j = 0; j <= gridN; j++) {
      for (let i = 0; i <= gridN; i++) {
        const u = i / gridN, v = j / gridN;
        const x = (u * 2 - 1) * halfSpan;
        const z = (v * 2 - 1) * halfSpan;
        const y = this.terrainHeight(x, z);
        const hL = this.terrainHeight(x - 0.4, z), hR = this.terrainHeight(x + 0.4, z);
        const hD = this.terrainHeight(x, z - 0.4), hU = this.terrainHeight(x, z + 0.4);
        const nx = hL - hR, ny = 0.8, nz = hD - hU;
        const nl = Math.hypot(nx, ny, nz) || 1;
        const checker = ((i + j) & 1) ? 1.0 : 0.90;
        mb.pushVert(x, y, z, nx / nl, ny / nl, nz / nl, gc[0] * checker, gc[1] * checker, gc[2] * checker, u * 8, v * 8);
      }
    }
    for (let j = 0; j < gridN; j++) {
      for (let i = 0; i < gridN; i++) {
        const a = j * stride + i;
        mb.addQuad(a, a + stride, a + stride + 1, a + 1);
      }
    }

    if (this.stageMode === "blank") {
      // Subtle stage plinth & axis markers so the Studio viewport looks crisp immediately
      mb.addBox(0, 0.04, 0, 10, 0.08, 10, [0.28, 0.31, 0.36]);
      mb.addBox(0, 0.09, 0, 9.6, 0.02, 0.06, [0.46, 0.52, 0.62]);
      mb.addBox(0, 0.09, 0, 0.06, 0.02, 9.6, [0.46, 0.52, 0.62]);
    } else {
      const ac = pack.accentColor;
      const h0 = this.terrainHeight(0, 0);
      // Central architectural spire / pavilion
      mb.addBox(0, h0 + 0.5, 0, 6.2, 1.0, 6.2, [ac[0] * 0.72, ac[1] * 0.72, ac[2] * 0.72]);
      mb.addCylinder(0, h0 + 3.8, 0, 1.4, 5.6, ac, 16);
      mb.addCone(0, h0 + 8.0, 0, 1.9, 3.0, [ac[0] * 0.95, ac[1] * 0.88, ac[2] * 0.78], 16);
      // Surrounding colonnade pillars
      const nPil = this.lodRank >= 2 ? 8 : 4;
      for (let k = 0; k < nPil; k++) {
        const a = (k / nPil) * Math.PI * 2;
        const px = Math.cos(a) * 8.5, pz = Math.sin(a) * 8.5;
        const py = this.terrainHeight(px, pz);
        mb.addCylinder(px, py + 2.2, pz, 0.45, 4.4, [ac[0] * 0.85, ac[1] * 0.85, ac[2] * 0.85], 12);
        mb.addSphere(px, py + 4.7, pz, 0.6, 0.6, 0.6, [0.94, 0.78, 0.42], 10, 8);
      }
    }

    // Studio placed objects
    for (const obj of this.objects) {
      mb.addPrimitive(obj);
    }
    this.staticMesh = mb.finish(this.staticEpoch);
  }

  rebuildDynamic(simClockSec = 0) {
    const mb = createMeshBuilder();
    const px = this.player.x, pz = this.player.z;
    const py = Math.max(this.terrainHeight(px, pz), this.player.y - 1.55);
    // Explorer avatar silhouette
    mb.addCylinder(px, py + 0.75, pz, 0.32, 1.1, [0.22, 0.58, 0.86], 10);
    mb.addSphere(px, py + 1.5, pz, 0.26, 0.26, 0.26, [0.92, 0.82, 0.72], 10, 8);
    // Autonomous orbiting world droid beacon
    const a = this.moverAngle + simClockSec * 0.45;
    const mx = Math.cos(a) * 6.5, mz = Math.sin(a) * 6.5;
    const my = this.terrainHeight(mx, mz) + 1.4 + 0.25 * Math.sin(simClockSec * 2.0);
    mb.addSphere(mx, my, mz, 0.42, 0.42, 0.42, [0.95, 0.58, 0.18], 10, 8);
    this.dynMesh = mb.finish(1);
  }

  configureInstanced(count) {
    this.instCount = Math.max(0, Math.min(65535, count | 0));
    this.instEpoch++;
    if (this.instCount === 0) {
      this.instMesh = null;
      return;
    }
    const mb = createMeshBuilder();
    mb.addBox(0, 0.5, 0, 0.6, 1.0, 0.6, [0.42, 0.72, 0.54]);
    const base = mb.finish(this.instEpoch);
    const data = new Float32Array(this.instCount * 16);
    const side = Math.ceil(Math.sqrt(this.instCount));
    for (let i = 0; i < this.instCount; i++) {
      const gx = ((i % side) - side * 0.5) * 1.4;
      const gz = (Math.floor(i / side) - side * 0.5) * 1.4;
      const gy = this.terrainHeight(gx, gz);
      const o = i * 16;
      data[o + 0] = 1; data[o + 5] = 1; data[o + 10] = 1; data[o + 15] = 1;
      data[o + 12] = gx; data[o + 13] = gy; data[o + 14] = gz;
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
    const minGround = this.terrainHeight(ex, ez) + 0.65;
    let obstructed = false;
    if (ey < minGround) {
      ey = minGround;
      obstructed = true;
    }
    const clearanceMm = Math.max(0, Math.round((ey - this.terrainHeight(ex, ez)) * 1000));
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
    const rx = Math.cos(lookAzimuth), rz = -Math.sin(lookAzimuth);
    this.player.x += (fx * fwd + rx * strafe) * spd * dt;
    this.player.z += (fz * fwd + rz * strafe) * spd * dt;
    const groundY = this.terrainHeight(this.player.x, this.player.z) + 1.55;
    if (jump && Math.abs(this.player.y - groundY) < 0.08) {
      this.player.vy = 5.6;
    }
    this.player.vy -= 14.5 * dt;
    this.player.y += this.player.vy * dt;
    if (this.player.y <= groundY) {
      this.player.y = groundY;
      this.player.vy = 0;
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
      this.rebuildDynamic(0);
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

// Pure Drake GLB 2.0 binary parser -> split mesh views (zero third-party Rust gltf crate)
export function parseGlbToMesh(rawBytes, appendTo = null) {
  if (!(rawBytes instanceof Uint8Array) || rawBytes.byteLength < 20) return null;
  const dv = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) return null;
  const jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a || 20 + jsonLen > rawBytes.byteLength) return null;
  let gltf;
  try {
    gltf = JSON.parse(decoder.decode(rawBytes.subarray(20, 20 + jsonLen)));
  } catch {
    return null;
  }
  const binHdr = 20 + jsonLen;
  if (binHdr + 8 > rawBytes.byteLength || dv.getUint32(binHdr + 4, true) !== 0x004e4942) return null;
  const binLen = dv.getUint32(binHdr, true);
  const binOff = binHdr + 8;
  const bin = rawBytes.subarray(binOff, Math.min(rawBytes.byteLength, binOff + binLen));
  const bdv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);

  const accessors = gltf.accessors || [];
  const bufferViews = gltf.bufferViews || [];
  const meshes = gltf.meshes || [];
  const materials = gltf.materials || [];

  const readAccessor = (accIdx) => {
    const acc = accessors[accIdx];
    if (!acc) return null;
    const bv = bufferViews[acc.bufferView];
    if (!bv) return null;
    const compCount = acc.type === "SCALAR" ? 1 : acc.type === "VEC2" ? 2 : acc.type === "VEC3" ? 3 : acc.type === "VEC4" ? 4 : 1;
    const compBytes = acc.componentType === 5126 || acc.componentType === 5125 ? 4 : acc.componentType === 5123 || acc.componentType === 5122 ? 2 : 1;
    const stride = bv.byteStride || (compCount * compBytes);
    const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const out = acc.componentType === 5126 ? new Float32Array(acc.count * compCount) : new Uint32Array(acc.count * compCount);
    for (let i = 0; i < acc.count; i++) {
      const base = start + i * stride;
      for (let c = 0; c < compCount; c++) {
        const o = base + c * compBytes;
        if (o + compBytes > bin.byteLength) continue;
        if (acc.componentType === 5126) out[i * compCount + c] = bdv.getFloat32(o, true);
        else if (acc.componentType === 5125) out[i * compCount + c] = bdv.getUint32(o, true);
        else if (acc.componentType === 5123) out[i * compCount + c] = bdv.getUint16(o, true);
        else out[i * compCount + c] = bdv.getUint8(o);
      }
    }
    return out;
  };

  const posAll = appendTo ? Array.from(appendTo.pos) : [];
  const normAll = appendTo ? Array.from(appendTo.norm) : [];
  const colAll = appendTo ? Array.from(appendTo.col) : [];
  const uvAll = appendTo ? Array.from(appendTo.uv) : [];
  const idxAll = appendTo ? Array.from(appendTo.idx) : [];

  for (const mesh of meshes) {
    for (const prim of (mesh.primitives || [])) {
      const pArr = readAccessor(prim.attributes?.POSITION);
      if (!pArr || !pArr.length) continue;
      const nArr = prim.attributes?.NORMAL != null ? readAccessor(prim.attributes.NORMAL) : null;
      const tArr = prim.attributes?.TEXCOORD_0 != null ? readAccessor(prim.attributes.TEXCOORD_0) : null;
      const iArr = prim.indices != null ? readAccessor(prim.indices) : null;
      const baseColor = materials[prim.material]?.pbrMetallicRoughness?.baseColorFactor || [0.78, 0.80, 0.84, 1.0];
      const vBase = posAll.length / 3;
      const vCount = pArr.length / 3;
      for (let v = 0; v < vCount; v++) {
        posAll.push(pArr[v * 3], pArr[v * 3 + 1], pArr[v * 3 + 2]);
        normAll.push(nArr ? nArr[v * 3] : 0, nArr ? nArr[v * 3 + 1] : 1, nArr ? nArr[v * 3 + 2] : 0);
        colAll.push(baseColor[0], baseColor[1], baseColor[2]);
        uvAll.push(tArr ? tArr[v * 2] : 0, tArr ? tArr[v * 2 + 1] : 0);
      }
      if (iArr) {
        for (let k = 0; k < iArr.length; k++) idxAll.push(vBase + iArr[k]);
      } else {
        for (let k = 0; k < vCount; k++) idxAll.push(vBase + k);
      }
    }
  }
  if (!idxAll.length) return null;

  // Normalize scale & center onto stage cleanly if fresh import
  if (!appendTo) {
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < posAll.length; i += 3) {
      minX = Math.min(minX, posAll[i]); maxX = Math.max(maxX, posAll[i]);
      minY = Math.min(minY, posAll[i + 1]); maxY = Math.max(maxY, posAll[i + 1]);
      minZ = Math.min(minZ, posAll[i + 2]); maxZ = Math.max(maxZ, posAll[i + 2]);
    }
    const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
    const span = Math.max(0.001, maxX - minX, maxY - minY, maxZ - minZ);
    const scale = 6.5 / span;
    for (let i = 0; i < posAll.length; i += 3) {
      posAll[i] = (posAll[i] - cx) * scale;
      posAll[i + 1] = (posAll[i + 1] - minY) * scale;
      posAll[i + 2] = (posAll[i + 2] - cz) * scale;
    }
  }

  return {
    epoch: 1,
    pos: new Float32Array(posAll),
    norm: new Float32Array(normAll),
    col: new Float32Array(colAll),
    uv: new Float32Array(uvAll),
    idx: new Uint32Array(idxAll),
    tris: Math.floor(idxAll.length / 3),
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
