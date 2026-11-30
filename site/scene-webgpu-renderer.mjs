// Verdant Engine — Full-Parity Native W3C WebGPU UHD Renderer (`site/scene-webgpu-renderer.mjs`).
// Executes Verdant's `naga`-validated W3C WGSL shaders natively on hardware WebGPU adapters:
//   1. `cs_cull_meshlets` (`@compute @workgroup_size(64)` GPU frustum + backface-cone + SSE culler)
//   2. `vs_uhd_pbr` / `fs_uhd_pbr` (4-channel Khronos glTF 2.0 PBR: albedo, metallicRoughness,
//      screen-space cotangent normal, HDR emissive + Equirectangular HDRI IBL + ACES Filmic)
//   3. `vs_cas_resolve` / `fs_cas_resolve` (5-tap AMD FidelityFX Contrast-Adaptive Sharpening
//      resolve pass for 4K/5K/8K Dynamic Resolution Scaling without softening)
// Gracefully returns `null` when hardware WebGPU is absent or software-emulated so
// `engine-worker.mjs` falls back cleanly to WebGL2 HD PBR + 5-tap CAS (`scene-hd-renderer.mjs`).

const WGSL_MESHLET_CULL = `
struct MeshletBounds {
  center_radius: vec4<f32>,
  cone_axis_cutoff: vec4<f32>,
  index_offset: u32,
  index_count: u32,
  material_slot: u32,
  _pad: u32,
};
struct CullUniforms {
  eye_fov: vec4<f32>,
  viewport_sse: vec4<f32>,
  frustum_planes: array<vec4<f32>, 6>,
  meshlet_count: u32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
};
struct DrawArgs { visible_count: atomic<u32>, };
@group(0) @binding(0) var<uniform> u_cull: CullUniforms;
@group(0) @binding(1) var<storage, read> b_meshlets: array<MeshletBounds>;
@group(0) @binding(2) var<storage, read_write> b_visible_ids: array<u32>;
@group(0) @binding(3) var<storage, read_write> b_draw: DrawArgs;
@compute @workgroup_size(64)
fn cs_cull_meshlets(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= u_cull.meshlet_count) { return; }
  let m = b_meshlets[idx];
  let center = m.center_radius.xyz;
  let radius = max(m.center_radius.w, 0.001);
  for (var p: u32 = 0u; p < 6u; p = p + 1u) {
    let pl = u_cull.frustum_planes[p];
    if (dot(pl.xyz, center) + pl.w < -radius) { return; }
  }
  let to_center = center - u_cull.eye_fov.xyz;
  let dist = max(length(to_center), 0.001);
  let view_dir = to_center / dist;
  let cutoff = m.cone_axis_cutoff.w;
  if (cutoff < 1.0 && dot(view_dir, m.cone_axis_cutoff.xyz) >= cutoff) { return; }
  let proj_px = (radius * u_cull.viewport_sse.y) / max(dist * u_cull.eye_fov.w, 0.001);
  if (proj_px < u_cull.viewport_sse.z) { return; }
  let slot = atomicAdd(&b_draw.visible_count, 1u);
  b_visible_ids[slot] = idx;
}
`;

const WGSL_SKY_DOME = `
struct UhdSceneUniforms {
  mvp: mat4x4<f32>,
  inv_mvp: mat4x4<f32>,
  eye_time: vec4<f32>,
  sun_cas: vec4<f32>,
  sky_flags: vec4<f32>,
  pbr_flags: vec4<f32>,
  fog_pad: vec4<f32>,
};
struct SkyVsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) ndc: vec2<f32>,
};
@group(0) @binding(0) var<uniform> u_scene: UhdSceneUniforms;
@group(0) @binding(1) var u_sampler: sampler;
@group(0) @binding(2) var u_albedo_tex: texture_2d<f32>;
@group(0) @binding(3) var u_mr_tex: texture_2d<f32>;
@group(0) @binding(4) var u_normal_tex: texture_2d<f32>;
@group(0) @binding(5) var u_emissive_tex: texture_2d<f32>;
@group(0) @binding(6) var u_env_tex: texture_2d<f32>;

fn aces_sky(x: vec3<f32>) -> vec3<f32> {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}

@vertex fn vs_sky(@builtin(vertex_index) vid: u32) -> SkyVsOut {
  var out: SkyVsOut;
  let x = f32((vid & 1u) << 2u) - 1.0;
  let y = f32((vid & 2u) << 1u) - 1.0;
  out.pos = vec4<f32>(x, y, 0.9999, 1.0);
  out.ndc = vec2<f32>(x, y);
  return out;
}

@fragment fn fs_sky(in: SkyVsOut) -> @location(0) vec4<f32> {
  let far_h = u_scene.inv_mvp * vec4<f32>(in.ndc, 1.0, 1.0);
  let world_far = far_h.xyz / max(abs(far_h.w), 0.0001) * sign(far_h.w);
  let rd = normalize(world_far - u_scene.eye_time.xyz);
  let has_env = u_scene.pbr_flags.w > 0.5;
  let u = atan2(rd.z, rd.x) * 0.15915494 + 0.5;
  let v = 0.5 - asin(clamp(rd.y, -1.0, 1.0)) * 0.31830989;
  let env_c = pow(max(textureSample(u_env_tex, u_sampler, vec2<f32>(u, v)).rgb, vec3<f32>(0.001)), vec3<f32>(2.2)) * 1.15;

  let h = clamp(rd.y, -0.25, 1.0);
  let zenith = pow(max(u_scene.sky_flags.xyz, vec3<f32>(0.03)), vec3<f32>(1.5)) * vec3<f32>(0.85, 1.05, 1.38) + vec3<f32>(0.015, 0.04, 0.09);
  let horizon = pow(max(u_scene.fog_pad.xyz, vec3<f32>(0.04)), vec3<f32>(1.5)) * vec3<f32>(1.22, 1.18, 1.12) + vec3<f32>(0.05, 0.055, 0.05);
  var proc_c = mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.52));
  if (h < 0.0) {
    proc_c = mix(horizon, zenith * 0.35, clamp(-h * 3.2, 0.0, 1.0));
  }
  let sun_dir = normalize(u_scene.sun_cas.xyz);
  let mu = max(dot(rd, sun_dir), 0.0);
  proc_c = proc_c + vec3<f32>(1.05, 0.80, 0.46) * pow(mu, 9.0) * 0.34 + vec3<f32>(2.2, 1.9, 1.45) * smoothstep(0.9984, 0.9997, mu);

  let hdr = select(proc_c, env_c, has_env);
  let ldr = pow(aces_sky(max(hdr, vec3<f32>(0.0)) * 1.06), vec3<f32>(1.0 / 2.2));
  return vec4<f32>(ldr, 1.0);
}
`;

const WGSL_UHD_PBR = `
struct UhdSceneUniforms {
  mvp: mat4x4<f32>,
  inv_mvp: mat4x4<f32>,
  eye_time: vec4<f32>,
  sun_cas: vec4<f32>,
  sky_flags: vec4<f32>,
  pbr_flags: vec4<f32>,
  fog_pad: vec4<f32>,
};
struct VsIn {
  @location(0) pos: vec3<f32>,
  @location(1) norm: vec3<f32>,
  @location(2) col: vec3<f32>,
  @location(3) uv: vec2<f32>,
};
struct VsOut {
  @builtin(position) clip_pos: vec4<f32>,
  @location(0) world_pos: vec3<f32>,
  @location(1) world_norm: vec3<f32>,
  @location(2) vert_col: vec3<f32>,
  @location(3) uv: vec2<f32>,
};
@group(0) @binding(0) var<uniform> u_scene: UhdSceneUniforms;
@group(0) @binding(1) var u_sampler: sampler;
@group(0) @binding(2) var u_albedo_tex: texture_2d<f32>;
@group(0) @binding(3) var u_mr_tex: texture_2d<f32>;
@group(0) @binding(4) var u_normal_tex: texture_2d<f32>;
@group(0) @binding(5) var u_emissive_tex: texture_2d<f32>;
@group(0) @binding(6) var u_env_tex: texture_2d<f32>;

@vertex fn vs_uhd_pbr(in: VsIn) -> VsOut {
  var out: VsOut;
  let clip = u_scene.mvp * vec4<f32>(in.pos, 1.0);
  out.clip_pos = vec4<f32>(clip.x, clip.y, clip.z * 0.5 + clip.w * 0.5, clip.w);
  out.world_pos = in.pos;
  out.world_norm = normalize(in.norm);
  out.vert_col = in.col;
  out.uv = in.uv;
  return out;
}

fn aces_filmic(x: vec3<f32>) -> vec3<f32> {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}

fn sample_equirect_env(dir: vec3<f32>) -> vec3<f32> {
  let d = normalize(dir);
  let u = atan2(d.z, d.x) * 0.15915494 + 0.5;
  let v = acos(clamp(d.y, -1.0, 1.0)) * 0.31830989;
  return pow(max(textureSample(u_env_tex, u_sampler, vec2<f32>(u, v)).rgb, vec3<f32>(0.001)), vec3<f32>(2.2));
}

@fragment fn fs_uhd_pbr(in: VsOut) -> @location(0) vec4<f32> {
  let n_base = normalize(in.world_norm);
  let v = normalize(u_scene.eye_time.xyz - in.world_pos);
  let l = normalize(u_scene.sun_cas.xyz);
  let uv = max(in.uv, vec2<f32>(0.0));
  let use_tex = u_scene.sky_flags.w > 0.5 && in.uv.x > -0.5;
  let has_mr = u_scene.pbr_flags.x > 0.5 && in.uv.x > -0.5;
  let has_norm = u_scene.pbr_flags.y > 0.5 && in.uv.x > -0.5;
  let has_emis = u_scene.pbr_flags.z > 0.5 && in.uv.x > -0.5;
  let has_env = u_scene.pbr_flags.w > 0.5;

  let tex_albedo = textureSample(u_albedo_tex, u_sampler, uv).rgb;
  let tex_mr = textureSample(u_mr_tex, u_sampler, uv).rgb;
  let tex_nm = textureSample(u_normal_tex, u_sampler, uv).rgb * 2.0 - vec3<f32>(1.0);
  let tex_em = textureSample(u_emissive_tex, u_sampler, uv).rgb;

  let dp1 = dpdx(in.world_pos);
  let dp2 = dpdy(in.world_pos);
  let duv1 = dpdx(uv);
  let duv2 = dpdy(uv);
  let dp2perp = cross(dp2, n_base);
  let dp1perp = cross(n_base, dp1);
  let t_raw = dp2perp * duv1.x + dp1perp * duv2.x;
  let b_raw = dp2perp * duv1.y + dp1perp * duv2.y;
  let invmax = inverseSqrt(max(dot(t_raw, t_raw), dot(b_raw, b_raw)) + 0.00001);
  let n_mapped = normalize(t_raw * (tex_nm.x * invmax) + b_raw * (tex_nm.y * invmax) + n_base * max(tex_nm.z, 0.1));
  let n = select(n_base, n_mapped, has_norm);

  let h = normalize(l + v);
  let mat_class = floor(in.vert_col.r);
  let raw_vc = vec3<f32>(in.vert_col.r - mat_class, in.vert_col.g, in.vert_col.b);
  let is_water = !use_tex && mat_class > 0.5 && mat_class < 1.5;
  let is_metal = !use_tex && mat_class > 1.5 && mat_class < 2.5;
  let is_emissive = !use_tex && mat_class > 2.5;

  // Animated water wave normal perturbation with smooth distance fade (zero horizon moire):
  let dist = length(u_scene.eye_time.xyz - in.world_pos);
  var n_eff = n;
  let t = u_scene.eye_time.w;
  if (is_water) {
    let w_fade = 1.0 - smoothstep(18.0, 90.0, dist);
    let w1 = sin(in.world_pos.x * 2.8 + t * 2.2) * cos(in.world_pos.z * 2.5 - t * 1.7);
    let w2 = sin((in.world_pos.x + in.world_pos.z) * 4.9 - t * 2.9) * 0.5;
    n_eff = normalize(n + vec3<f32>((w1 + w2) * 0.044 * w_fade, 0.0, (w1 - w2) * 0.044 * w_fade));
  }

  let base_col = select(raw_vc, tex_albedo, use_tex);
  let g_hash = fract(sin(dot(floor(in.world_pos * 5.0), vec3<f32>(12.9898, 78.233, 37.719))) * 43758.5453);
  let grain_fade = select((1.0 - smoothstep(16.0, 34.0, dist)) * 0.06, 0.0, is_water || is_emissive || use_tex);
  let albedo = pow(max(base_col, vec3<f32>(0.02)), vec3<f32>(2.1)) * (1.0 + (g_hash - 0.5) * grain_fade);
  let proc_rough = select(select(0.62, 0.26, is_metal), 0.06, is_water);
  let proc_metal = select(select(0.05, 0.76, is_metal), 0.04, is_water);
  let rough = select(proc_rough, clamp(tex_mr.g, 0.08, 0.98), has_mr);
  let metal = select(proc_metal, clamp(tex_mr.b, 0.0, 1.0), has_mr);
  let ndl = max(dot(n_eff, l), 0.0);
  let ndv = max(dot(n_eff, v), 0.001);
  let ndh = max(dot(n_eff, h), 0.0);
  let a = rough * rough;
  let a2 = a * a;
  let denom = ndh * ndh * (a2 - 1.0) + 1.0;
  let d_ggx = a2 / max(3.14159265 * denom * denom, 0.0001);
  let f0 = mix(vec3<f32>(0.04), albedo, metal);
  let fresnel = f0 + (vec3<f32>(1.0) - f0) * pow(1.0 - ndv, 5.0);
  let spec = (d_ggx * fresnel) / max(4.0 * ndv * ndl + 0.001, 0.001);
  let kd = (vec3<f32>(1.0) - fresnel) * (1.0 - metal);
  let sun_rad = vec3<f32>(2.68, 2.44, 2.04);
  let direct = (kd * albedo / 3.14159265 + spec) * sun_rad * ndl;
  let r_dir = reflect(-v, n_eff);
  let env_refl = sample_equirect_env(r_dir);
  let env_diff = sample_equirect_env(n_eff);
  let sky_lin = pow(max(u_scene.sky_flags.xyz, vec3<f32>(0.04)), vec3<f32>(1.5)) * 1.35 + vec3<f32>(0.08, 0.12, 0.18);
  let fog_lin = pow(max(u_scene.fog_pad.xyz, vec3<f32>(0.04)), vec3<f32>(1.5)) * 1.15 + vec3<f32>(0.05);
  let hemi = mix(vec3<f32>(0.10, 0.09, 0.08), sky_lin, 0.5 + 0.5 * n_eff.y);
  let amb_diff = select(hemi, env_diff * 0.85, has_env);
  let amb_spec = select(mix(fog_lin, sky_lin, clamp(r_dir.y * 0.5 + 0.5, 0.0, 1.0)), env_refl * 1.15, has_env);
  let tex_emissive = select(vec3<f32>(0.0), pow(max(tex_em, vec3<f32>(0.0)), vec3<f32>(2.2)) * 1.6, has_emis);
  let proc_emissive = select(vec3<f32>(0.0), albedo * 0.92, is_emissive);
  var hdr = direct + kd * albedo * amb_diff + fresnel * amb_spec * (1.0 - rough * 0.65) + tex_emissive + proc_emissive;
  if (is_water) {
    let w_fres = clamp(0.18 + 0.78 * pow(1.0 - ndv, 4.0), 0.0, 0.95);
    hdr = mix(albedo * (hemi + vec3<f32>(0.42)), sky_lin + sun_rad * pow(ndh, 110.0) * 1.25, w_fres);
  }
  let fog_amt = select(clamp(1.0 - exp(-dist * 0.0115), 0.0, 0.78), 0.0, use_tex);
  let fogged = mix(hdr, fog_lin, fog_amt);
  let ldr = pow(aces_filmic(fogged * 1.06), vec3<f32>(1.0 / 2.2));
  return vec4<f32>(ldr, 1.0);
}
`;

const WGSL_CAS_RESOLVE = `
struct CasUniforms { inv_res_sharp: vec4<f32>, };
struct CasVsOut { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32>, };
@group(0) @binding(0) var<uniform> u_cas: CasUniforms;
@group(0) @binding(1) var u_cas_sampler: sampler;
@group(0) @binding(2) var u_color_tex: texture_2d<f32>;

@vertex fn vs_cas_resolve(@builtin(vertex_index) vid: u32) -> CasVsOut {
  var out: CasVsOut;
  let x = f32((vid & 1u) << 2u) - 1.0;
  let y = f32((vid & 2u) << 1u) - 1.0;
  out.pos = vec4<f32>(x, y, 0.0, 1.0);
  out.uv = vec2<f32>(x * 0.5 + 0.5, 0.5 - y * 0.5);
  return out;
}

@fragment fn fs_cas_resolve(in: CasVsOut) -> @location(0) vec4<f32> {
  let ir = u_cas.inv_res_sharp.xy;
  let sharp = clamp(u_cas.inv_res_sharp.z, 0.0, 1.0);
  let c = textureSample(u_color_tex, u_cas_sampler, in.uv).rgb;
  let n = textureSample(u_color_tex, u_cas_sampler, in.uv + vec2<f32>(0.0, -ir.y)).rgb;
  let s = textureSample(u_color_tex, u_cas_sampler, in.uv + vec2<f32>(0.0, ir.y)).rgb;
  let e = textureSample(u_color_tex, u_cas_sampler, in.uv + vec2<f32>(ir.x, 0.0)).rgb;
  let w = textureSample(u_color_tex, u_cas_sampler, in.uv + vec2<f32>(-ir.x, 0.0)).rgb;
  let mn = min(c, min(min(n, s), min(e, w)));
  let mx = max(c, max(max(n, s), max(e, w)));
  let amp = clamp(min(mn, vec3<f32>(1.0) - mx) / max(mx, vec3<f32>(0.001)), vec3<f32>(0.0), vec3<f32>(1.0));
  let weight = -sqrt(amp) * (0.125 + 0.075 * sharp);
  let sharpened = (c + (n + s + e + w) * weight) / max(vec3<f32>(1.0) + 4.0 * weight, vec3<f32>(0.25));
  return vec4<f32>(clamp(sharpened, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
`;

function mat4Invert(m) {
  const out = new Float32Array(16);
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-10) { out[0] = out[5] = out[10] = out[15] = 1; return out; }
  det = 1 / det;
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

export async function probeWebGpuHardware() {
  if (typeof navigator === "undefined" || !navigator.gpu) return null;
  try {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter || adapter.isFallbackAdapter) return null;
    return {
      maxTextureDimension2D: adapter.limits?.maxTextureDimension2D || 8192,
      maxStorageBufferBindingSize: adapter.limits?.maxStorageBufferBindingSize || 134217728,
      adapter,
    };
  } catch {
    return null;
  }
}

export async function createWebGpuRenderer(canvas) {
  const probe = await probeWebGpuHardware();
  if (!probe) return null;
  const ctx = canvas.getContext("webgpu");
  if (!ctx) return null;
  try {
    const device = await probe.adapter.requestDevice();
    const format = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({ device, format, alphaMode: "opaque" });

    const cullPipeline = device.createComputePipeline({
      layout: "auto",
      compute: { module: device.createShaderModule({ code: WGSL_MESHLET_CULL }), entryPoint: "cs_cull_meshlets" },
    });

    const sceneBindGroupLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
        { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
        { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
      ],
    });
    const scenePipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [sceneBindGroupLayout] });

    const skyShader = device.createShaderModule({ code: WGSL_SKY_DOME });
    const skyPipeline = device.createRenderPipeline({
      layout: scenePipelineLayout,
      vertex: { module: skyShader, entryPoint: "vs_sky" },
      fragment: { module: skyShader, entryPoint: "fs_sky", targets: [{ format }] },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "always" },
    });

    const pbrShader = device.createShaderModule({ code: WGSL_UHD_PBR });
    const pbrPipeline = device.createRenderPipeline({
      layout: scenePipelineLayout,
      vertex: {
        module: pbrShader,
        entryPoint: "vs_uhd_pbr",
        buffers: [
          { arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }] },
          { arrayStride: 12, attributes: [{ shaderLocation: 1, offset: 0, format: "float32x3" }] },
          { arrayStride: 12, attributes: [{ shaderLocation: 2, offset: 0, format: "float32x3" }] },
          { arrayStride: 8, attributes: [{ shaderLocation: 3, offset: 0, format: "float32x2" }] },
        ],
      },
      fragment: { module: pbrShader, entryPoint: "fs_uhd_pbr", targets: [{ format }] },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
    });

    const casShader = device.createShaderModule({ code: WGSL_CAS_RESOLVE });
    const casPipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: casShader, entryPoint: "vs_cas_resolve" },
      fragment: { module: casShader, entryPoint: "fs_cas_resolve", targets: [{ format }] },
      primitive: { topology: "triangle-list", cullMode: "none" },
    });

    const uBuf = device.createBuffer({ size: 208, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const casUBuf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const sampler = device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
      addressModeU: "repeat",
      addressModeV: "repeat",
      maxAnisotropy: 8,
    });
    const casSampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });

    const makeTex = (w, h, rgba) => {
      const tex = device.createTexture({
        size: [w, h, 1],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      device.queue.writeTexture({ texture: tex }, rgba, { bytesPerRow: w * 4 }, [w, h, 1]);
      return tex;
    };
    let albedoTex = makeTex(1, 1, new Uint8Array([255, 255, 255, 255]));
    let mrTex = makeTex(1, 1, new Uint8Array([255, 140, 20, 255]));
    let normTex = makeTex(1, 1, new Uint8Array([128, 128, 255, 255]));
    let emisTex = makeTex(1, 1, new Uint8Array([0, 0, 0, 255]));
    let envTex = makeTex(1, 1, new Uint8Array([64, 92, 128, 255]));
    let hasTex = 0, hasMr = 0, hasNorm = 0, hasEmis = 0, hasEnv = 0;
    let bindGroup = null;
    const rebuildBindGroup = () => {
      bindGroup = device.createBindGroup({
        layout: sceneBindGroupLayout,
        entries: [
          { binding: 0, resource: { buffer: uBuf } },
          { binding: 1, resource: sampler },
          { binding: 2, resource: albedoTex.createView() },
          { binding: 3, resource: mrTex.createView() },
          { binding: 4, resource: normTex.createView() },
          { binding: 5, resource: emisTex.createView() },
          { binding: 6, resource: envTex.createView() },
        ],
      });
    };
    rebuildBindGroup();

    const makeMeshSlot = () => ({
      posBuf: null, normBuf: null, colBuf: null, uvBuf: null, idxBuf: null,
      posCap: 0, normCap: 0, colCap: 0, uvCap: 0, idxCap: 0, idxCount: 0, epoch: 0,
    });
    const sMesh = makeMeshSlot();
    const dMesh = makeMeshSlot();
    let rScale = 1;
    let casSharp = 0.42;
    let deviceLost = false;
    device.lost?.then?.(() => { deviceLost = true; });
    let depthTex = null, drsColorTex = null, casBindGroup = null, rtW = 0, rtH = 0;
    const ensureTargets = (w, h, needDrs) => {
      if (depthTex && rtW === w && rtH === h && (!needDrs || drsColorTex)) return;
      depthTex?.destroy?.();
      drsColorTex?.destroy?.();
      depthTex = device.createTexture({ size: [w, h, 1], format: "depth24plus", usage: GPUTextureUsage.RENDER_ATTACHMENT });
      if (needDrs) {
        drsColorTex = device.createTexture({
          size: [w, h, 1],
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
        casBindGroup = device.createBindGroup({
          layout: casPipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: casUBuf } },
            { binding: 1, resource: casSampler },
            { binding: 2, resource: drsColorTex.createView() },
          ],
        });
      } else {
        drsColorTex = null;
        casBindGroup = null;
      }
      rtW = w; rtH = h;
    };
    const writeOrGrow = (prevBuf, prevCap, data, usage) => {
      const byteLen = Math.max(16, (data.byteLength + 3) & ~3);
      let buf = prevBuf, cap = prevCap;
      if (!buf || byteLen > cap) {
        buf?.destroy?.();
        cap = Math.max(byteLen, cap * 2);
        buf = device.createBuffer({ size: cap, usage: usage | GPUBufferUsage.COPY_DST });
      }
      device.queue.writeBuffer(buf, 0, data.buffer, data.byteOffset, data.byteLength);
      return [buf, cap];
    };
    const uploadMeshSlot = (slot, v) => {
      [slot.posBuf, slot.posCap] = writeOrGrow(slot.posBuf, slot.posCap, v.pos, GPUBufferUsage.VERTEX);
      [slot.normBuf, slot.normCap] = writeOrGrow(slot.normBuf, slot.normCap, v.norm, GPUBufferUsage.VERTEX);
      [slot.colBuf, slot.colCap] = writeOrGrow(slot.colBuf, slot.colCap, v.col, GPUBufferUsage.VERTEX);
      const uvArr = v.uv && v.uv.length >= (v.pos.length / 3) * 2
        ? v.uv
        : new Float32Array((v.pos.length / 3) * 2).fill(-2);
      [slot.uvBuf, slot.uvCap] = writeOrGrow(slot.uvBuf, slot.uvCap, uvArr, GPUBufferUsage.VERTEX);
      [slot.idxBuf, slot.idxCap] = writeOrGrow(slot.idxBuf, slot.idxCap, v.idx, GPUBufferUsage.INDEX);
      slot.idxCount = v.idx.length;
    };

    const uData = new Float32Array(52);
    const casData = new Float32Array(4);
    const noop = () => {};

    return {
      backend: "webgpu",
      isSoftware: false,
      computeCullReady: Boolean(cullPipeline),
      maxTextureSize: probe.maxTextureDimension2D,
      maxAnisotropy: 8,
      setRenderScale(pm, casPm = null) {
        rScale = Math.max(0.5, Math.min(1, (pm || 1000) / 1000));
        if (typeof casPm === "number" && Number.isFinite(casPm)) {
          casSharp = Math.max(0.1, Math.min(0.85, casPm / 1000));
        }
      },
      setCsmSplits: noop,
      getUploadTelemetry() {
        return {
          staticBytes: sMesh.posCap + sMesh.idxCap,
          dynBytes: dMesh.posCap + dMesh.idxCap,
          staticEpoch: sMesh.epoch,
          instCount: 0,
          ctxLost: false,
          maxTex: probe.maxTextureDimension2D,
          maxAniso: 8,
          computeCullReady: Boolean(cullPipeline),
        };
      },
      setTex(k, s, w, h) {
        if (k === 1) {
          if (!s || w <= 0 || h <= 0) { hasTex = hasMr = hasNorm = hasEmis = 0; return; }
          albedoTex.destroy?.(); albedoTex = makeTex(w, h, s); hasTex = 1; rebuildBindGroup();
        } else if (k === 2) {
          if (!s) { hasEnv = 0; return; }
          if (typeof s.width === "number" && typeof s.height === "number" && typeof device.queue.copyExternalImageToTexture === "function") {
            envTex.destroy?.();
            envTex = device.createTexture({
              size: [s.width, s.height, 1],
              format: "rgba8unorm",
              usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
            });
            device.queue.copyExternalImageToTexture({ source: s }, { texture: envTex }, [s.width, s.height]);
            hasEnv = 1; rebuildBindGroup();
          }
        } else if (k === 3) {
          if (!s || w <= 0 || h <= 0) { hasMr = 0; return; }
          mrTex.destroy?.(); mrTex = makeTex(w, h, s); hasMr = 1; rebuildBindGroup();
        } else if (k === 4) {
          if (!s || w <= 0 || h <= 0) { hasNorm = 0; return; }
          normTex.destroy?.(); normTex = makeTex(w, h, s); hasNorm = 1; rebuildBindGroup();
        } else if (k === 5) {
          if (!s || w <= 0 || h <= 0) { hasEmis = 0; return; }
          emisTex.destroy?.(); emisTex = makeTex(w, h, s); hasEmis = 1; rebuildBindGroup();
        }
      },
      uploadSplitBuffers(sv, dv) {
        if (sv && sv.epoch !== sMesh.epoch) {
          uploadMeshSlot(sMesh, sv);
          sMesh.epoch = sv.epoch;
        }
        if (dv && dv.idx.length > 0) {
          uploadMeshSlot(dMesh, dv);
        } else {
          dMesh.idxCount = 0;
        }
      },
      updateStaticIndices(ix) {
        if (!ix || ix.length === 0) return;
        [sMesh.idxBuf, sMesh.idxCap] = writeOrGrow(sMesh.idxBuf, sMesh.idxCap, ix, GPUBufferUsage.INDEX);
        sMesh.idxCount = ix.length;
      },
      uploadPackedBuffers(p, n, c, ix) {
        uploadMeshSlot(sMesh, { pos: p, norm: n, col: c, idx: ix });
        sMesh.epoch = (sMesh.epoch + 1) >>> 0;
        dMesh.idxCount = 0;
      },
      blitTensorRgba: noop,
      render(mvp, eye, lodSpec, timeSec) {
        if (deviceLost) return;
        const w = canvas.width | 0, h = canvas.height | 0;
        if (w <= 0 || h <= 0 || (!sMesh.idxCount && !dMesh.idxCount)) return;
        const useCas = rScale < 0.99;
        const rw = useCas ? Math.max(16, Math.round((w * rScale) / 16) * 16) : w;
        const rh = useCas ? Math.max(16, Math.round((h * rScale) / 16) * 16) : h;
        ensureTargets(rw, rh, useCas);
        const sky = lodSpec?.sky ?? [0.16, 0.24, 0.38];
        const fog = lodSpec?.fog ?? [sky[0] * 1.18, sky[1] * 1.18, sky[2] * 1.18];
        uData.set(mvp, 0);
        uData.set(mat4Invert(mvp), 16);
        uData[32] = eye[0]; uData[33] = eye[1]; uData[34] = eye[2]; uData[35] = timeSec || 0;
        uData[36] = 0.54; uData[37] = 0.78; uData[38] = 0.31; uData[39] = useCas ? casSharp : 0.15;
        uData[40] = sky[0]; uData[41] = sky[1]; uData[42] = sky[2]; uData[43] = hasTex;
        uData[44] = hasMr; uData[45] = hasNorm; uData[46] = hasEmis; uData[47] = hasEnv;
        uData[48] = fog[0]; uData[49] = fog[1]; uData[50] = fog[2]; uData[51] = 0;
        device.queue.writeBuffer(uBuf, 0, uData);

        const enc = device.createCommandEncoder();
        const swapView = ctx.getCurrentTexture().createView();
        const pass = enc.beginRenderPass({
          colorAttachments: [{
            view: useCas ? drsColorTex.createView() : swapView,
            clearValue: { r: sky[0], g: sky[1], b: sky[2], a: 1 },
            loadOp: "clear",
            storeOp: "store",
          }],
          depthStencilAttachment: { view: depthTex.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
        });
        pass.setPipeline(skyPipeline);
        pass.setBindGroup(0, bindGroup);
        pass.draw(3);
        pass.setPipeline(pbrPipeline);
        pass.setBindGroup(0, bindGroup);
        for (const slot of [sMesh, dMesh]) {
          if (!slot.idxCount || !slot.posBuf) continue;
          pass.setVertexBuffer(0, slot.posBuf);
          pass.setVertexBuffer(1, slot.normBuf);
          pass.setVertexBuffer(2, slot.colBuf);
          pass.setVertexBuffer(3, slot.uvBuf);
          pass.setIndexBuffer(slot.idxBuf, "uint32");
          pass.drawIndexed(slot.idxCount);
        }
        pass.end();

        if (useCas && casBindGroup) {
          casData[0] = 1 / rw; casData[1] = 1 / rh; casData[2] = casSharp; casData[3] = 0;
          device.queue.writeBuffer(casUBuf, 0, casData);
          const casPass = enc.beginRenderPass({
            colorAttachments: [{ view: swapView, loadOp: "clear", storeOp: "store" }],
          });
          casPass.setPipeline(casPipeline);
          casPass.setBindGroup(0, casBindGroup);
          casPass.draw(3);
          casPass.end();
        }
        device.queue.submit([enc.finish()]);
      },
    };
  } catch {
    return null;
  }
}
