// Pure-Omega Articulated 22-Joint Skeletal Character/NPC Rig, 2-Bone Foot IK,
// and Full glTF 2.0 Keyframe + Linear Blend Skinning (LBS) Animation Engine.
// Authored by M. Drake Stapleton (Omega Helix / omega-verdant).

const decoder = new TextDecoder();

export const HUMANOID_JOINT_NAMES = [
  "root", "pelvis", "spine_lower", "spine_upper", "neck", "head",
  "clavicle_L", "shoulder_L", "elbow_L", "wrist_L",
  "clavicle_R", "shoulder_R", "elbow_R", "wrist_R",
  "hip_L", "knee_L", "ankle_L", "toe_L",
  "hip_R", "knee_R", "ankle_R", "toe_R",
];

// Material class helpers matching WebGL2 (scene-hd-renderer / scene-renderer) & WebGPU (scene-webgpu-renderer):
//   floor(r) === 0 -> matte/stone/cloth/skin
//   floor(r) === 1 -> animated shimmering water
//   floor(r) === 2 -> metallic PBR (brass, copper, forged steel)
//   floor(r) === 3 -> emissive / self-lit crystal / visor / lantern
export const matMatte = (r, g, b) => [Math.min(0.99, Math.max(0.01, r)), g, b];
export const matWater = (r, g, b) => [1.0 + Math.min(0.99, Math.max(0.01, r)), g, b];
export const matMetal = (r, g, b) => [2.0 + Math.min(0.99, Math.max(0.01, r)), g, b];
export const matEmissive = (r, g, b) => [3.0 + Math.min(0.99, Math.max(0.01, r)), g, b];

export const CHARACTER_STYLES = {
  explorer: {
    coat: matMatte(0.16, 0.44, 0.72),
    trousers: matMatte(0.14, 0.19, 0.27),
    accent: matMetal(0.86, 0.68, 0.30),
    boots: matMatte(0.22, 0.16, 0.12),
    skin: matMatte(0.88, 0.74, 0.62),
    helmet: matMetal(0.24, 0.34, 0.48),
    emissive: matEmissive(0.22, 0.88, 0.96),
    cape: matMatte(0.82, 0.32, 0.18),
    hasCape: true,
    hasPack: true,
  },
  "harbor-pilot": {
    coat: matMatte(0.12, 0.24, 0.46),
    trousers: matMatte(0.16, 0.18, 0.24),
    accent: matMetal(0.92, 0.74, 0.32),
    boots: matMatte(0.18, 0.13, 0.10),
    skin: matMatte(0.84, 0.68, 0.56),
    helmet: matMatte(0.10, 0.18, 0.34),
    emissive: matEmissive(0.96, 0.78, 0.34),
    cape: matMatte(0.16, 0.34, 0.58),
    hasCape: true,
    hasPack: false,
  },
  "wind-warden": {
    coat: matMatte(0.74, 0.34, 0.20),
    trousers: matMatte(0.22, 0.20, 0.18),
    accent: matMetal(0.88, 0.64, 0.28),
    boots: matMatte(0.24, 0.17, 0.12),
    skin: matMatte(0.86, 0.72, 0.60),
    helmet: matMetal(0.76, 0.52, 0.26),
    emissive: matEmissive(0.32, 0.92, 0.68),
    cape: matMatte(0.62, 0.26, 0.16),
    hasCape: false,
    hasPack: true,
  },
  astronomer: {
    coat: matMatte(0.18, 0.16, 0.42),
    trousers: matMatte(0.12, 0.12, 0.24),
    accent: matMetal(0.92, 0.76, 0.36),
    boots: matMatte(0.15, 0.14, 0.22),
    skin: matMatte(0.88, 0.76, 0.66),
    helmet: matMetal(0.84, 0.68, 0.32),
    emissive: matEmissive(0.54, 0.82, 0.98),
    cape: matMatte(0.24, 0.20, 0.52),
    hasCape: true,
    hasPack: false,
  },
  archivist: {
    coat: matMatte(0.18, 0.46, 0.30),
    trousers: matMatte(0.26, 0.22, 0.16),
    accent: matMetal(0.82, 0.62, 0.30),
    boots: matMatte(0.28, 0.19, 0.13),
    skin: matMatte(0.86, 0.72, 0.60),
    helmet: matMatte(0.64, 0.36, 0.22),
    emissive: matEmissive(0.94, 0.84, 0.36),
    cape: matMatte(0.22, 0.52, 0.34),
    hasCape: true,
    hasPack: true,
  },
  arbiter: {
    coat: matMetal(0.26, 0.30, 0.38),
    trousers: matMatte(0.14, 0.16, 0.22),
    accent: matMetal(0.76, 0.80, 0.88),
    boots: matMetal(0.22, 0.24, 0.30),
    skin: matMatte(0.80, 0.68, 0.58),
    helmet: matMetal(0.20, 0.24, 0.32),
    emissive: matEmissive(0.96, 0.42, 0.24),
    cape: matMatte(0.56, 0.14, 0.18),
    hasCape: true,
    hasPack: true,
  },
};

// Analytic 2-bone IK solver for leg (hip -> knee -> ankle) with forward pole vector:
function solveTwoBoneIK(hip, target, len1, len2, poleDir) {
  const dx = target[0] - hip[0];
  const dy = target[1] - hip[1];
  const dz = target[2] - hip[2];
  const rawDist = Math.hypot(dx, dy, dz) || 1e-4;
  const maxReach = (len1 + len2) * 0.992;
  const minReach = Math.abs(len1 - len2) + 0.04;
  const dist = Math.max(minReach, Math.min(maxReach, rawDist));
  const ux = dx / rawDist, uy = dy / rawDist, uz = dz / rawDist;
  const cosA = Math.max(-1, Math.min(1, (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  // Orthogonalize pole vector against hip->target axis:
  const pd = poleDir[0] * ux + poleDir[1] * uy + poleDir[2] * uz;
  let px = poleDir[0] - pd * ux;
  let py = poleDir[1] - pd * uy;
  let pz = poleDir[2] - pd * uz;
  const pl = Math.hypot(px, py, pz) || 1;
  px /= pl; py /= pl; pz /= pl;
  const knee = [
    hip[0] + (ux * cosA + px * sinA) * len1,
    hip[1] + (uy * cosA + py * sinA) * len1,
    hip[2] + (uz * cosA + pz * sinA) * len1,
  ];
  const ankle = [
    hip[0] + ux * dist,
    hip[1] + uy * dist,
    hip[2] + uz * dist,
  ];
  return { knee, ankle };
}

// Compute all 22 world-space joints for an articulated humanoid with procedural gait + 2-bone Foot IK:
export function evaluateHumanoid22Pose({
  x,
  z,
  groundY,
  yaw = 0,
  speed = 0,
  vy = 0,
  airborne = false,
  timeSec = 0,
  phaseOffset = 0,
  gesture = "idle",
  terrainHeightFn = null,
  lookYawOffset = 0,
  scale = 1.0,
}) {
  const s = scale;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);

  const moveFactor = Math.min(1.0, speed / 3.6);
  const sprintFactor = Math.max(0, Math.min(1.0, (speed - 4.5) / 4.0));
  const strideFreq = 3.2 + speed * 1.15;
  const phase = timeSec * strideFreq + phaseOffset;
  const breath = Math.sin(timeSec * 2.1 + phaseOffset) * 0.018 * s;

  // Pelvis bounce, sway & forward lean:
  const bob = airborne ? 0.06 * s : (Math.abs(Math.sin(phase)) * 0.065 * moveFactor + breath * 0.6) * s;
  const sway = Math.sin(phase) * 0.042 * moveFactor * s;
  const leanFwd = (moveFactor * 0.14 + sprintFactor * 0.10 + (airborne ? 0.08 : 0)) * s;
  const twist = Math.sin(phase) * 0.24 * moveFactor;

  const toWorld = (lx, ly, lz) => [
    x + rx * lx + fx * lz,
    groundY + ly,
    z + rz * lx + fz * lz,
  ];

  const root = [x, groundY, z];
  const pelvis = toWorld(sway, 0.94 * s + bob, 0);
  const spineLower = toWorld(sway * 0.6, 1.16 * s + bob, leanFwd * 0.35);
  const spineUpper = toWorld(sway * 0.2, 1.44 * s + bob + breath, leanFwd * 0.85);
  const neck = toWorld(0, 1.58 * s + bob + breath, leanFwd * 1.05);

  const headScan = Math.sin(timeSec * 0.85 + phaseOffset * 1.7) * 0.28 * (1 - moveFactor * 0.7) + lookYawOffset;
  const headPitch = gesture === "inspect" ? -0.18 : gesture === "sky" ? 0.28 : Math.sin(timeSec * 1.3 + phaseOffset) * 0.05;
  const head = [
    neck[0] + (fx * Math.cos(headScan) + rx * Math.sin(headScan)) * 0.04 * s,
    neck[1] + (0.16 + headPitch * 0.06) * s,
    neck[2] + (fz * Math.cos(headScan) + rz * Math.sin(headScan)) * 0.04 * s,
  ];

  // Shoulders & Arms (clavicle -> shoulder -> elbow -> wrist):
  const armTwistX = Math.cos(twist), armTwistZ = Math.sin(twist);
  const shOffX = 0.24 * s;
  const clavL = [spineUpper[0] + rx * (0.10 * s), spineUpper[1] + 0.05 * s, spineUpper[2] + rz * (0.10 * s)];
  const clavR = [spineUpper[0] - rx * (0.10 * s), spineUpper[1] + 0.05 * s, spineUpper[2] - rz * (0.10 * s)];
  const shL = [
    spineUpper[0] + rx * (shOffX * armTwistX) + fx * (shOffX * armTwistZ),
    spineUpper[1] + 0.03 * s,
    spineUpper[2] + rz * (shOffX * armTwistX) + fz * (shOffX * armTwistZ),
  ];
  const shR = [
    spineUpper[0] - rx * (shOffX * armTwistX) - fx * (shOffX * armTwistZ),
    spineUpper[1] + 0.03 * s,
    spineUpper[2] - rz * (shOffX * armTwistX) - fz * (shOffX * armTwistZ),
  ];

  const armSwingL = airborne ? 0.65 : -Math.sin(phase) * (0.55 + sprintFactor * 0.35) * moveFactor;
  const armSwingR = airborne ? 0.55 : Math.sin(phase) * (0.55 + sprintFactor * 0.35) * moveFactor;

  const evalArm = (sh, side, swing, isGestureArm) => {
    const uLen = 0.30 * s, fLen = 0.28 * s;
    let sw = swing;
    let out = 0.06 * s * side;
    let bendFwd = 0.14 + Math.max(0, swing) * 0.45 + moveFactor * 0.28;
    if (isGestureArm && moveFactor < 0.25 && !airborne) {
      if (gesture === "inspect" || gesture === "spyglass") {
        sw = 0.95 + Math.sin(timeSec * 1.9 + phaseOffset) * 0.08;
        bendFwd = 0.85;
        out = 0.02 * s * side;
      } else if (gesture === "sky") {
        sw = 1.25 + Math.sin(timeSec * 1.4 + phaseOffset) * 0.12;
        bendFwd = 0.45;
      } else if (gesture === "salute") {
        sw = 0.72 + Math.sin(timeSec * 2.4) * 0.1;
        bendFwd = 0.65;
      }
    }
    const el = [
      sh[0] + rx * out + fx * (Math.sin(sw) * uLen),
      sh[1] - Math.cos(sw) * uLen,
      sh[2] + rz * out + fz * (Math.sin(sw) * uLen),
    ];
    const fwAng = sw + bendFwd;
    const wr = [
      el[0] + rx * (out * 0.3) + fx * (Math.sin(fwAng) * fLen),
      el[1] - Math.cos(fwAng) * fLen,
      el[2] + rz * (out * 0.3) + fz * (Math.sin(fwAng) * fLen),
    ];
    return { el, wr };
  };

  const armL = evalArm(shL, 1, armSwingL, false);
  const armR = evalArm(shR, -1, armSwingR, true);

  // Hips & Legs with Analytic 2-Bone Foot IK:
  const hipW = 0.115 * s;
  const hipL = [pelvis[0] + rx * hipW, pelvis[1] - 0.05 * s, pelvis[2] + rz * hipW];
  const hipR = [pelvis[0] - rx * hipW, pelvis[1] - 0.05 * s, pelvis[2] - rz * hipW];

  const thighLen = 0.45 * s;
  const shinLen = 0.44 * s;
  const strideLen = (0.34 + sprintFactor * 0.22) * moveFactor * s;
  const stepLift = (0.18 + sprintFactor * 0.12) * moveFactor * s;

  const evalLeg = (hip, side, legPhase) => {
    const stride = airborne ? (side > 0 ? 0.18 : -0.14) * s : Math.sin(legPhase) * strideLen;
    const lift = airborne
      ? (0.22 + Math.max(-0.1, Math.min(0.25, vy * 0.04))) * s
      : Math.max(0, Math.cos(legPhase)) * stepLift;
    const footX = hip[0] + fx * stride + rx * (0.02 * side * s);
    const footZ = hip[2] + fz * stride + rz * (0.02 * side * s);
    const sampledG = (!airborne && terrainHeightFn) ? terrainHeightFn(footX, footZ) : groundY;
    const footY = sampledG + 0.06 * s + lift;
    const pole = [fx + rx * (0.12 * side), 0.12, fz + rz * (0.12 * side)];
    const { knee, ankle } = solveTwoBoneIK(hip, [footX, footY, footZ], thighLen, shinLen, pole);
    const toe = [
      ankle[0] + fx * 0.14 * s,
      Math.max(sampledG + 0.02 * s, ankle[1] - 0.04 * s),
      ankle[2] + fz * 0.14 * s,
    ];
    return { knee, ankle, toe };
  };

  const legL = evalLeg(hipL, 1, phase);
  const legR = evalLeg(hipR, -1, phase + Math.PI);

  return {
    joints: [
      root, pelvis, spineLower, spineUpper, neck, head,
      clavL, shL, armL.el, armL.wr,
      clavR, shR, armR.el, armR.wr,
      hipL, legL.knee, legL.ankle, legL.toe,
      hipR, legR.knee, legR.ankle, legR.toe,
    ],
    yaw,
    fx,
    fz,
    rx,
    rz,
    headScan,
    speed,
    timeSec,
    scale: s,
  };
}

// Helper: emit a smooth tapered limb segment between two 3D points into mesh builder `mb`:
function addLimbSegment(mb, a, b, radA, radB, color, segs = 7) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const ux = dx / len, uy = dy / len, uz = dz / len;
  // Build orthonormal basis (tx, ty, tz) & (bx, by, bz) perpendicular to axis u:
  const refX = Math.abs(uy) < 0.9 ? 0 : 1;
  const refY = Math.abs(uy) < 0.9 ? 1 : 0;
  const refZ = 0;
  let tx = refY * uz - refZ * uy;
  let ty = refZ * ux - refX * uz;
  let tz = refX * uy - refY * ux;
  const tl = Math.hypot(tx, ty, tz) || 1;
  tx /= tl; ty /= tl; tz /= tl;
  const bx = uy * tz - uz * ty;
  const by = uz * tx - ux * tz;
  const bz = ux * ty - uy * tx;

  const [r, g, bCol] = color;
  const ringA = [];
  const ringB = [];
  for (let i = 0; i <= segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    const ct = Math.cos(th), st = Math.sin(th);
    const nx = tx * ct + bx * st;
    const ny = ty * ct + by * st;
    const nz = tz * ct + bz * st;
    ringA.push(mb.pushVert(a[0] + nx * radA, a[1] + ny * radA, a[2] + nz * radA, nx, ny, nz, r, g, bCol, i / segs, 0));
    ringB.push(mb.pushVert(b[0] + nx * radB, b[1] + ny * radB, b[2] + nz * radB, nx, ny, nz, r, g, bCol, i / segs, 1));
  }
  for (let i = 0; i < segs; i++) {
    mb.addQuad(ringA[i], ringA[i + 1], ringB[i + 1], ringB[i]);
  }
}

// Emit a complete sculpted articulated 22-joint character with coat, pauldrons, visor, boots & animated cape:
export function emitArticulatedCharacter(mb, pose, styleKey = "explorer") {
  const st = CHARACTER_STYLES[styleKey] || CHARACTER_STYLES.explorer;
  const j = pose.joints;
  const s = pose.scale || 1.0;
  const [
    _root, pelvis, spineLower, spineUpper, neck, head,
    _clavL, shL, elL, wrL,
    _clavR, shR, elR, wrR,
    hipL, kneeL, ankleL, toeL,
    hipR, kneeR, ankleR, toeR,
  ] = j;

  // Sculpted torso (pelvis -> lower spine -> upper chest) + metallic belt & chest core:
  addLimbSegment(mb, pelvis, spineLower, 0.145 * s, 0.155 * s, st.coat, 8);
  addLimbSegment(mb, spineLower, spineUpper, 0.16 * s, 0.195 * s, st.coat, 8);
  // Belt trim:
  addLimbSegment(mb, [pelvis[0], pelvis[1] + 0.04 * s, pelvis[2]], [pelvis[0], pelvis[1] + 0.11 * s, pelvis[2]], 0.162 * s, 0.162 * s, st.accent, 8);
  // Glowing chest emblem/compass core:
  const chestCore = [
    spineUpper[0] + pose.fx * 0.18 * s,
    spineUpper[1] - 0.06 * s,
    spineUpper[2] + pose.fz * 0.18 * s,
  ];
  mb.addSphere(chestCore[0], chestCore[1], chestCore[2], 0.055 * s, 0.055 * s, 0.04 * s, st.emissive, 8, 6);

  // Neck, sculpted head, helmet crest & glowing visor:
  addLimbSegment(mb, spineUpper, neck, 0.075 * s, 0.065 * s, st.skin, 7);
  mb.addSphere(head[0], head[1], head[2], 0.125 * s, 0.14 * s, 0.13 * s, st.skin, 10, 8);
  // Cap/helmet dome:
  mb.addSphere(head[0], head[1] + 0.045 * s, head[2], 0.135 * s, 0.11 * s, 0.14 * s, st.helmet, 10, 7);
  // Glowing visor / eyewear facing head direction:
  const hYaw = pose.yaw + pose.headScan;
  const hfx = Math.sin(hYaw), hfz = Math.cos(hYaw);
  mb.addBox(
    head[0] + hfx * 0.105 * s,
    head[1] + 0.015 * s,
    head[2] + hfz * 0.105 * s,
    0.16 * s,
    0.042 * s,
    0.05 * s,
    st.emissive,
    hYaw,
  );

  // Metallic shoulder pauldrons & articulated arms:
  mb.addSphere(shL[0], shL[1] + 0.02 * s, shL[2], 0.088 * s, 0.075 * s, 0.088 * s, st.accent, 8, 6);
  mb.addSphere(shR[0], shR[1] + 0.02 * s, shR[2], 0.088 * s, 0.075 * s, 0.088 * s, st.accent, 8, 6);
  addLimbSegment(mb, shL, elL, 0.062 * s, 0.052 * s, st.coat, 7);
  addLimbSegment(mb, elL, wrL, 0.050 * s, 0.042 * s, st.accent, 7);
  mb.addSphere(wrL[0], wrL[1], wrL[2], 0.048 * s, 0.048 * s, 0.048 * s, st.skin, 6, 5);

  addLimbSegment(mb, shR, elR, 0.062 * s, 0.052 * s, st.coat, 7);
  addLimbSegment(mb, elR, wrR, 0.050 * s, 0.042 * s, st.accent, 7);
  mb.addSphere(wrR[0], wrR[1], wrR[2], 0.048 * s, 0.048 * s, 0.048 * s, st.skin, 6, 5);

  // Articulated legs, knee guards & boots:
  addLimbSegment(mb, hipL, kneeL, 0.082 * s, 0.066 * s, st.trousers, 7);
  mb.addSphere(kneeL[0], kneeL[1], kneeL[2], 0.064 * s, 0.064 * s, 0.064 * s, st.accent, 6, 5);
  addLimbSegment(mb, kneeL, ankleL, 0.062 * s, 0.052 * s, st.boots, 7);
  addLimbSegment(mb, ankleL, toeL, 0.054 * s, 0.046 * s, st.boots, 6);

  addLimbSegment(mb, hipR, kneeR, 0.082 * s, 0.066 * s, st.trousers, 7);
  mb.addSphere(kneeR[0], kneeR[1], kneeR[2], 0.064 * s, 0.064 * s, 0.064 * s, st.accent, 6, 5);
  addLimbSegment(mb, kneeR, ankleR, 0.062 * s, 0.052 * s, st.boots, 7);
  addLimbSegment(mb, ankleR, toeR, 0.054 * s, 0.046 * s, st.boots, 6);

  // Optional explorer/engineer pack with metallic beacon fin:
  if (st.hasPack) {
    const px = spineUpper[0] - pose.fx * 0.19 * s;
    const py = spineUpper[1] - 0.12 * s;
    const pz = spineUpper[2] - pose.fz * 0.19 * s;
    mb.addBox(px, py, pz, 0.24 * s, 0.34 * s, 0.14 * s, st.helmet, pose.yaw);
    mb.addSphere(px, py + 0.19 * s, pz, 0.045 * s, 0.045 * s, 0.045 * s, st.emissive, 6, 5);
  }

  // Flowing multi-segment animated cape/scarf reacting to speed & wind:
  if (st.hasCape) {
    const wind = 0.18 + Math.min(0.45, pose.speed * 0.085);
    const [cr, cg, cb] = st.cape;
    const rows = 4;
    const capeIds = [];
    for (let k = 0; k <= rows; k++) {
      const t = k / rows;
      const flutter = Math.sin(pose.timeSec * (4.2 + pose.speed * 0.6) - k * 1.15) * (0.04 + 0.09 * t) * s;
      const back = (0.16 + t * (0.28 + wind * 0.85)) * s;
      const drop = t * 0.78 * s;
      const halfW = (0.17 + t * 0.11) * s;
      const cx = spineUpper[0] - pose.fx * back + pose.rx * flutter;
      const cy = spineUpper[1] - drop + t * wind * 0.16 * s;
      const cz = spineUpper[2] - pose.fz * back + pose.rz * flutter;
      const vL = mb.pushVert(cx + pose.rx * halfW, cy, cz + pose.rz * halfW, -pose.fx, 0.25, -pose.fz, cr, cg, cb, 0, t);
      const vR = mb.pushVert(cx - pose.rx * halfW, cy, cz - pose.rz * halfW, -pose.fx, 0.25, -pose.fz, cr, cg, cb, 1, t);
      capeIds.push([vL, vR]);
    }
    for (let k = 0; k < rows; k++) {
      const [a0, a1] = capeIds[k];
      const [b0, b1] = capeIds[k + 1];
      mb.addQuad(a0, a1, b1, b0);
      mb.addQuad(a1, a0, b0, b1); // double-sided cape
    }
  }
}

// Compute NPC patrol position, heading, speed & gesture from world waypoints + directive:
export function evaluateNpcState(npc, npcIdx, timeSec, player, terrainHeightFn) {
  const directive = (npc.directiveIdx ?? 0) | 0;
  const waypoints = npc.waypoints || [
    [-4.5, 4.5],
    [4.5, 4.5],
    [4.5, -4.5],
    [-4.5, -4.5],
  ];
  if (directive === 3) {
    // Hold station at waypoint 0 with active idle inspection
    const [wx, wz] = waypoints[0];
    const gy = terrainHeightFn(wx, wz);
    return { x: wx, z: wz, groundY: gy, yaw: Math.atan2(-wx, -wz), speed: 0, gesture: "inspect" };
  }
  if (directive === 2 && player) {
    // Escort explorer at a respectful flank offset
    const ang = timeSec * 0.45 + npcIdx * 2.1;
    const tx = player.x + Math.cos(ang) * 2.6;
    const tz = player.z + Math.sin(ang) * 2.6;
    const gy = terrainHeightFn(tx, tz);
    return { x: tx, z: tz, groundY: gy, yaw: Math.atan2(player.x - tx, player.z - tz), speed: 1.8, gesture: "idle" };
  }
  const speed = directive === 1 ? 1.55 : 2.15;
  const n = waypoints.length;
  const segDur = 4.2;
  const totalT = (timeSec * (speed / 2.0) + npcIdx * 3.1) % (n * segDur);
  const seg = Math.floor(totalT / segDur);
  const frac = (totalT - seg * segDur) / segDur;
  // Smooth pause at each waypoint to inspect:
  const moveFrac = frac < 0.78 ? (frac / 0.78) : 1.0;
  const smooth = moveFrac * moveFrac * (3 - 2 * moveFrac);
  const a = waypoints[seg % n];
  const b = waypoints[(seg + 1) % n];
  const x = a[0] + (b[0] - a[0]) * smooth;
  const z = a[1] + (b[1] - a[1]) * smooth;
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const yaw = Math.atan2(dx, dz);
  const isPausing = frac >= 0.78;
  const groundY = terrainHeightFn(x, z);
  return {
    x,
    z,
    groundY,
    yaw,
    speed: isPausing ? 0.0 : speed,
    gesture: isPausing ? (npc.defaultGesture || "inspect") : "idle",
  };
}

// ==================== TRUE glTF 2.0 KEYFRAME + LINEAR BLEND SKINNING (LBS) ENGINE ====================

function mat4Identity() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

function mat4MulLocal(a, b, out = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function mat4FromTRS(t, q, s) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const sx = s[0], sy = s[1], sz = s[2];
  return new Float32Array([
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    t[0], t[1], t[2], 1,
  ]);
}

function quatSlerp(a, b, t) {
  let ax = a[0], ay = a[1], az = a[2], aw = a[3];
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) { dot = -dot; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  if (dot > 0.9995) {
    const rx = ax + (bx - ax) * t, ry = ay + (by - ay) * t, rz = az + (bz - az) * t, rw = aw + (bw - aw) * t;
    const l = Math.hypot(rx, ry, rz, rw) || 1;
    return [rx / l, ry / l, rz / l, rw / l];
  }
  const th0 = Math.acos(Math.min(1, Math.max(-1, dot)));
  const th = th0 * t;
  const sinTh0 = Math.sin(th0) || 1;
  const s0 = Math.cos(th) - dot * Math.sin(th) / sinTh0;
  const s1 = Math.sin(th) / sinTh0;
  return [s0 * ax + s1 * bx, s0 * ay + s1 * by, s0 * az + s1 * bz, s0 * aw + s1 * bw];
}

export function parseGlbRig(rawBytes) {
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
  const readAcc = (accIdx) => {
    const acc = accessors[accIdx];
    if (!acc || acc.bufferView == null) return null;
    const bv = bufferViews[acc.bufferView];
    if (!bv) return null;
    const cc = acc.type === "SCALAR" ? 1 : acc.type === "VEC2" ? 2 : acc.type === "VEC3" ? 3 : acc.type === "VEC4" ? 4 : acc.type === "MAT4" ? 16 : 1;
    const cb = acc.componentType === 5126 || acc.componentType === 5125 ? 4 : acc.componentType === 5123 || acc.componentType === 5122 ? 2 : 1;
    const stride = bv.byteStride || (cc * cb);
    const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const isFloat = acc.componentType === 5126;
    const out = isFloat ? new Float32Array(acc.count * cc) : new Uint32Array(acc.count * cc);
    for (let i = 0; i < acc.count; i++) {
      const base = start + i * stride;
      for (let c = 0; c < cc; c++) {
        const o = base + c * cb;
        if (o + cb > bin.byteLength) continue;
        if (acc.componentType === 5126) out[i * cc + c] = bdv.getFloat32(o, true);
        else if (acc.componentType === 5125) out[i * cc + c] = bdv.getUint32(o, true);
        else if (acc.componentType === 5123) out[i * cc + c] = bdv.getUint16(o, true);
        else if (acc.componentType === 5122) out[i * cc + c] = bdv.getInt16(o, true);
        else out[i * cc + c] = bdv.getUint8(o);
      }
    }
    return { data: out, count: acc.count, cc, normalized: Boolean(acc.normalized), componentType: acc.componentType };
  };

  const nodes = (gltf.nodes || []).map((n, idx) => ({
    idx,
    children: n.children || [],
    mesh: n.mesh ?? null,
    skin: n.skin ?? null,
    matrix: n.matrix ? new Float32Array(n.matrix) : null,
    translation: n.translation ? [...n.translation] : [0, 0, 0],
    rotation: n.rotation ? [...n.rotation] : [0, 0, 0, 1],
    scale: n.scale ? [...n.scale] : [1, 1, 1],
  }));

  const parentOf = new Int32Array(nodes.length).fill(-1);
  nodes.forEach((n, p) => { for (const ch of n.children) if (ch < nodes.length) parentOf[ch] = p; });
  const roots = [];
  for (let i = 0; i < nodes.length; i++) if (parentOf[i] === -1) roots.push(i);

  const skins = (gltf.skins || []).map((sk) => {
    const ibmAcc = sk.inverseBindMatrices != null ? readAcc(sk.inverseBindMatrices) : null;
    const ibms = [];
    for (let i = 0; i < (sk.joints?.length || 0); i++) {
      if (ibmAcc && ibmAcc.data.length >= (i + 1) * 16) {
        ibms.push(ibmAcc.data.subarray(i * 16, i * 16 + 16));
      } else {
        ibms.push(mat4Identity());
      }
    }
    return { joints: sk.joints || [], ibms };
  });

  const animations = (gltf.animations || []).map((anim) => {
    let duration = 0;
    const samplers = (anim.samplers || []).map((smp) => {
      const inp = readAcc(smp.input);
      const out = readAcc(smp.output);
      if (inp && inp.count > 0) duration = Math.max(duration, inp.data[inp.count - 1]);
      return {
        interpolation: smp.interpolation || "LINEAR",
        times: inp ? inp.data : new Float32Array(0),
        values: out ? out.data : new Float32Array(0),
        cc: out ? out.cc : 3,
      };
    });
    const channels = (anim.channels || [])
      .filter((ch) => ch.target && ch.target.node != null && ch.target.path)
      .map((ch) => ({ node: ch.target.node, path: ch.target.path, sampler: ch.sampler }));
    return { name: anim.name || "clip", duration: Math.max(0.001, duration), samplers, channels };
  });

  // Collect mesh primitives bound to their owning nodes:
  const materials = gltf.materials || [];
  const primitives = [];
  const meshNodes = nodes.filter((n) => n.mesh != null);
  const sources = meshNodes.length
    ? meshNodes.map((n) => ({ nodeIdx: n.idx, meshIdx: n.mesh, skinIdx: n.skin }))
    : (gltf.meshes || []).map((_, mIdx) => ({ nodeIdx: -1, meshIdx: mIdx, skinIdx: null }));

  for (const src of sources) {
    const mesh = (gltf.meshes || [])[src.meshIdx];
    if (!mesh) continue;
    for (const prim of (mesh.primitives || [])) {
      const pAcc = readAcc(prim.attributes?.POSITION);
      if (!pAcc || !pAcc.count) continue;
      const nAcc = prim.attributes?.NORMAL != null ? readAcc(prim.attributes.NORMAL) : null;
      const uvAcc = prim.attributes?.TEXCOORD_0 != null ? readAcc(prim.attributes.TEXCOORD_0) : null;
      const jAcc = prim.attributes?.JOINTS_0 != null ? readAcc(prim.attributes.JOINTS_0) : null;
      const wAcc = prim.attributes?.WEIGHTS_0 != null ? readAcc(prim.attributes.WEIGHTS_0) : null;
      const iAcc = prim.indices != null ? readAcc(prim.indices) : null;
      const mat = materials[prim.material] || {};
      const bc = mat.pbrMetallicRoughness?.baseColorFactor || [0.80, 0.82, 0.86, 1.0];
      const metal = mat.pbrMetallicRoughness?.metallicFactor ?? 0.0;
      const emis = mat.emissiveFactor || [0, 0, 0];
      const matClass = (emis[0] + emis[1] + emis[2] > 0.35) ? 3.0 : (metal > 0.5 ? 2.0 : 0.0);
      const colRgb = [matClass + Math.min(0.99, Math.max(0.01, bc[0])), bc[1], bc[2]];

      // Normalize weights if integer-encoded:
      let weights = null;
      if (wAcc) {
        weights = new Float32Array(wAcc.data.length);
        const div = wAcc.componentType === 5121 ? 255 : wAcc.componentType === 5123 ? 65535 : 1;
        for (let k = 0; k < wAcc.data.length; k++) weights[k] = wAcc.data[k] / div;
      }

      const vCount = pAcc.count;
      const norm = nAcc ? nAcc.data : new Float32Array(vCount * 3);
      if (!nAcc) for (let v = 0; v < vCount; v++) norm[v * 3 + 1] = 1;
      const uv = uvAcc ? uvAcc.data : new Float32Array(vCount * 2).fill(-2);
      const idx = iAcc ? iAcc.data : Uint32Array.from({ length: vCount }, (_, k) => k);

      primitives.push({
        nodeIdx: src.nodeIdx,
        skinIdx: src.skinIdx,
        vCount,
        pos: pAcc.data,
        norm,
        uv,
        idx,
        joints: jAcc ? jAcc.data : null,
        weights,
        colRgb,
      });
    }
  }
  if (!primitives.length) return null;

  const rig = {
    nodes,
    roots,
    skins,
    animations,
    primitives,
    hasAnimation: animations.length > 0,
    normCenter: [0, 0, 0],
    normMinY: 0,
    normScale: 1,
    epoch: 1,
  };

  // Compute rest-pose bounds once to normalize onto the Studio stage cleanly:
  const rest = evaluateGlbAnimation(rig, 0, false);
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < rest.pos.length; i += 3) {
    const px = rest.pos[i], py = rest.pos[i + 1], pz = rest.pos[i + 2];
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (py < minY) minY = py; if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
  }
  rig.normCenter = [(minX + maxX) * 0.5, 0, (minZ + maxZ) * 0.5];
  rig.normMinY = Number.isFinite(minY) ? minY : 0;
  const span = Math.max(0.001, maxX - minX, maxY - minY, maxZ - minZ);
  rig.normScale = 6.5 / span;
  return rig;
}

export function evaluateGlbAnimation(rig, timeSec = 0, normalize = true) {
  const nCount = rig.nodes.length;
  const localT = rig.nodes.map((n) => [...n.translation]);
  const localR = rig.nodes.map((n) => [...n.rotation]);
  const localS = rig.nodes.map((n) => [...n.scale]);
  const animatedNode = new Uint8Array(nCount);

  if (rig.animations.length > 0) {
    const anim = rig.animations[0];
    const t = anim.duration > 0 ? (timeSec % anim.duration) : 0;
    for (const ch of anim.channels) {
      const smp = anim.samplers[ch.sampler];
      if (!smp || !smp.times.length || ch.node >= nCount) continue;
      const times = smp.times;
      let k0 = 0;
      let k1 = 0;
      let frac = 0;
      if (t <= times[0]) {
        k0 = k1 = 0;
      } else if (t >= times[times.length - 1]) {
        k0 = k1 = times.length - 1;
      } else {
        for (let i = 0; i < times.length - 1; i++) {
          if (t >= times[i] && t <= times[i + 1]) {
            k0 = i;
            k1 = i + 1;
            const span = times[k1] - times[k0];
            frac = span > 1e-6 ? (t - times[k0]) / span : 0;
            break;
          }
        }
      }
      if (smp.interpolation === "STEP") frac = 0;
      const cc = smp.cc;
      const isCubic = smp.interpolation === "CUBICSPLINE";
      const stride = isCubic ? cc * 3 : cc;
      const off0 = k0 * stride + (isCubic ? cc : 0);
      const off1 = k1 * stride + (isCubic ? cc : 0);
      const dt = k1 > k0 ? (times[k1] - times[k0]) : 0;
      const t2 = frac * frac, t3 = t2 * frac;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + frac;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      animatedNode[ch.node] = 1;
      if (ch.path === "rotation" && cc === 4) {
        if (isCubic && dt > 1e-6) {
          const outT0 = k0 * stride + cc * 2;
          const inT1 = k1 * stride;
          const q = [0, 0, 0, 0];
          for (let c = 0; c < 4; c++) {
            q[c] = h00 * smp.values[off0 + c] + h10 * dt * smp.values[outT0 + c] + h01 * smp.values[off1 + c] + h11 * dt * smp.values[inT1 + c];
          }
          const ql = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
          localR[ch.node] = [q[0] / ql, q[1] / ql, q[2] / ql, q[3] / ql];
        } else {
          const qa = [smp.values[off0], smp.values[off0 + 1], smp.values[off0 + 2], smp.values[off0 + 3]];
          const qb = [smp.values[off1], smp.values[off1 + 1], smp.values[off1 + 2], smp.values[off1 + 3]];
          localR[ch.node] = quatSlerp(qa, qb, frac);
        }
      } else if ((ch.path === "translation" || ch.path === "scale") && cc === 3) {
        let res;
        if (isCubic && dt > 1e-6) {
          const outT0 = k0 * stride + cc * 2;
          const inT1 = k1 * stride;
          res = [
            h00 * smp.values[off0] + h10 * dt * smp.values[outT0] + h01 * smp.values[off1] + h11 * dt * smp.values[inT1],
            h00 * smp.values[off0 + 1] + h10 * dt * smp.values[outT0 + 1] + h01 * smp.values[off1 + 1] + h11 * dt * smp.values[inT1 + 1],
            h00 * smp.values[off0 + 2] + h10 * dt * smp.values[outT0 + 2] + h01 * smp.values[off1 + 2] + h11 * dt * smp.values[inT1 + 2],
          ];
        } else {
          res = [
            smp.values[off0] + (smp.values[off1] - smp.values[off0]) * frac,
            smp.values[off0 + 1] + (smp.values[off1 + 1] - smp.values[off0 + 1]) * frac,
            smp.values[off0 + 2] + (smp.values[off1 + 2] - smp.values[off0 + 2]) * frac,
          ];
        }
        if (ch.path === "translation") localT[ch.node] = res;
        else localS[ch.node] = res;
      }
    }
  }

  // Compute world matrices for all nodes:
  const worldMats = new Array(nCount);
  const visit = (idx, parentMat) => {
    const n = rig.nodes[idx];
    const loc = (!animatedNode[idx] && n.matrix) ? n.matrix : mat4FromTRS(localT[idx], localR[idx], localS[idx]);
    const wm = parentMat ? mat4MulLocal(parentMat, loc) : loc;
    worldMats[idx] = wm;
    for (const ch of n.children) if (ch < nCount) visit(ch, wm);
  };
  for (const r of rig.roots) visit(r, null);

  // Precompute skin joint matrices = worldMat[joint] * inverseBindMatrix:
  const skinJointMats = rig.skins.map((sk) =>
    sk.joints.map((jIdx, k) => mat4MulLocal(worldMats[jIdx] || mat4Identity(), sk.ibms[k])),
  );

  let totalV = 0, totalI = 0;
  for (const p of rig.primitives) { totalV += p.vCount; totalI += p.idx.length; }
  const outPos = new Float32Array(totalV * 3);
  const outNorm = new Float32Array(totalV * 3);
  const outCol = new Float32Array(totalV * 3);
  const outUv = new Float32Array(totalV * 2);
  const outIdx = new Uint32Array(totalI);

  const cx = normalize ? rig.normCenter[0] : 0;
  const minY = normalize ? rig.normMinY : 0;
  const cz = normalize ? rig.normCenter[2] : 0;
  const sc = normalize ? rig.normScale : 1;

  let vOff = 0, iOff = 0;
  for (const prim of rig.primitives) {
    const jm = prim.skinIdx != null ? skinJointMats[prim.skinIdx] : null;
    const nodeMat = prim.nodeIdx >= 0 ? (worldMats[prim.nodeIdx] || mat4Identity()) : mat4Identity();
    const useLbs = Boolean(jm && prim.joints && prim.weights);
    const [cr, cg, cb] = prim.colRgb;

    for (let v = 0; v < prim.vCount; v++) {
      const px = prim.pos[v * 3], py = prim.pos[v * 3 + 1], pz = prim.pos[v * 3 + 2];
      const nx = prim.norm[v * 3], ny = prim.norm[v * 3 + 1], nz = prim.norm[v * 3 + 2];
      let wx = 0, wy = 0, wz = 0, wnx = 0, wny = 0, wnz = 0;
      if (useLbs) {
        const jBase = v * 4;
        let wSum = 0;
        for (let inf = 0; inf < 4; inf++) {
          const wi = prim.weights[jBase + inf];
          if (wi <= 1e-5) continue;
          const m = jm[prim.joints[jBase + inf]];
          if (!m) continue;
          wSum += wi;
          wx += wi * (m[0] * px + m[4] * py + m[8] * pz + m[12]);
          wy += wi * (m[1] * px + m[5] * py + m[9] * pz + m[13]);
          wz += wi * (m[2] * px + m[6] * py + m[10] * pz + m[14]);
          wnx += wi * (m[0] * nx + m[4] * ny + m[8] * nz);
          wny += wi * (m[1] * nx + m[5] * ny + m[9] * nz);
          wnz += wi * (m[2] * nx + m[6] * ny + m[10] * nz);
        }
        if (wSum < 1e-4) { wx = px; wy = py; wz = pz; wnx = nx; wny = ny; wnz = nz; }
      } else {
        const m = nodeMat;
        wx = m[0] * px + m[4] * py + m[8] * pz + m[12];
        wy = m[1] * px + m[5] * py + m[9] * pz + m[13];
        wz = m[2] * px + m[6] * py + m[10] * pz + m[14];
        wnx = m[0] * nx + m[4] * ny + m[8] * nz;
        wny = m[1] * nx + m[5] * ny + m[9] * nz;
        wnz = m[2] * nx + m[6] * ny + m[10] * nz;
      }
      const nl = Math.hypot(wnx, wny, wnz) || 1;
      const o3 = (vOff + v) * 3;
      outPos[o3] = (wx - cx) * sc;
      outPos[o3 + 1] = (wy - minY) * sc;
      outPos[o3 + 2] = (wz - cz) * sc;
      outNorm[o3] = wnx / nl;
      outNorm[o3 + 1] = wny / nl;
      outNorm[o3 + 2] = wnz / nl;
      outCol[o3] = cr;
      outCol[o3 + 1] = cg;
      outCol[o3 + 2] = cb;
      outUv[(vOff + v) * 2] = prim.uv[v * 2];
      outUv[(vOff + v) * 2 + 1] = prim.uv[v * 2 + 1];
    }
    for (let k = 0; k < prim.idx.length; k++) outIdx[iOff + k] = vOff + prim.idx[k];
    vOff += prim.vCount;
    iOff += prim.idx.length;
  }

  rig.epoch = (rig.epoch + 1) >>> 0;
  return {
    epoch: rig.epoch,
    pos: outPos,
    norm: outNorm,
    col: outCol,
    uv: outUv,
    idx: outIdx,
    tris: Math.floor(outIdx.length / 3),
  };
}
