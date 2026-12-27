/**
 * The one snow look. `applySnowShading` patches a MeshStandardMaterial / MeshPhysicalMaterial so it gets
 * subsurface wrap + translucency, lilac shadow depth, multi-scale crystal normals, stable sparkle and wetness.
 * The ground uses exactly the same code (groundMaterial.ts), so balls and yard always agree.
 */
import * as THREE from 'three';
import type { RenderApi } from '@/core/contracts';
import { detailTextures } from './noiseTex';

export interface SnowShadingOptions {
  /** 'object': pattern sticks to the mesh (balls). 'world': triplanar in world space (caps on props). 'planar': world xz only. */
  space?: 'object' | 'world' | 'planar';
  detail?: number;       // normal strength, 1 = ground
  sparkle?: number;      // 0..2, 1 = ground
  subsurface?: number;   // 0..2, 1 = ground
  wetness?: number;      // liquid fraction 0..0.2
  packing?: number;      // 0 fluffy .. 1 smooth, icy
  dirt?: number;         // 0..1
  /** Extra GLSL at file scope of the fragment shader. */
  pars?: string;
  /** GLSL statements run before lighting; edit `snow` (see SnowSurface) and `normal` (view space). */
  surface?: string;
  /** Extra uniforms used by `pars` / `surface`. */
  uniforms?: Record<string, THREE.IUniform>;
}
/** Live handles: write .value any time, no recompile. */
export interface SnowShadingHandle {
  uSnowWet: THREE.IUniform<number>; uSnowPack: THREE.IUniform<number>; uSnowDirt: THREE.IUniform<number>;
  uSnowDetail: THREE.IUniform<number>; uSnowSparkle: THREE.IUniform<number>; uSnowSss: THREE.IUniform<number>;
}

/** Sky-facing values that only the render module writes; exported for the ground. */
export const snowGlobals = {
  uSnowGrain: { value: null as THREE.Texture | null },
  uSnowSoft: { value: null as THREE.Texture | null },
  /** linear tint of light that has travelled through snow */
  uSnowScatter: { value: new THREE.Color(0xffb796) },
  uSnowDeep: { value: new THREE.Color(0x8fa6ff) },
};

/** Albedo of clean dry snow, linear. */
export const SNOW_ALBEDO = 'vec3(0.90, 0.875, 0.845)';

export const SNOW_VERTEX_PARS = /* glsl */`
varying vec3 vSnowP; varying vec3 vSnowN; varying vec3 vSnowW;
`;

export const SNOW_FRAGMENT_PARS = /* glsl */`
varying vec3 vSnowP; varying vec3 vSnowN; varying vec3 vSnowW;
uniform sampler2D uSnowGrain, uSnowSoft;
uniform vec3 uSnowScatter, uSnowDeep, uSunDir, uSunColor;
uniform float uSnowWet, uSnowPack, uSnowDirt, uSnowDetail, uSnowSparkle, uSnowSss, uThaw, uTime;
struct SnowSurface {
  vec3 albedo; float wet; float pack; float dirt;
  float detail; float sparkle; float sss;
  float thin;      // 0 bulk .. 1 thin edge that light can pass through
  float cavity;    // 0 open .. 1 deep hole: tints and dims ambient
  float sun;       // extra sun visibility, multiplies the shadow map
  float rough;
  float snow;      // 1 snow, 0 something else (grass, ice): turns all snow-only terms off
};
SnowSurface snow; float snowPx; vec3 snowPos;
float snowHash1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 snowHash3(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
mat2 snowRot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

/** Tangent-plane perturbation (xy) at three scales; z = height for cavity/albedo breakup. dist fades fine detail before it aliases. */
vec3 snowDetail2(vec2 p, float dist, float pack, float wet){
  float fine = (1. - smoothstep(5., 26., dist)) * (1. - .55 * pack) * (1. - .6 * wet);
  float mid = 1. - .5 * smoothstep(20., 70., dist);
  vec4 a = texture2D(uSnowGrain, p * 2.3);
  vec4 b = texture2D(uSnowGrain, snowRot(1.1) * p * .61 + .37);
  vec4 c = texture2D(uSnowSoft, snowRot(.5) * p * .173 + .11);
  vec2 n = (a.xy * 2. - 1.) * .34 * fine;
  n += (transpose(snowRot(1.1)) * (b.xy * 2. - 1.)) * .26 * mid * (1. - .4 * pack);
  n += (transpose(snowRot(.5)) * (c.xy * 2. - 1.)) * .17;
  return vec3(n, (a.z * .45 + b.z * .55) * fine + b.z * (1. - fine));
}
/** Perturb a pattern-space normal. Returns new normal, h = grain height 0..1 */
vec3 snowDetailNormal(vec3 p, vec3 n, float dist, float k, float pack, float wet, out float h){
#ifdef SNOW_PLANAR
  vec3 d = snowDetail2(p.xz, dist, pack, wet); h = d.z;
  return normalize(n + vec3(d.x, 0., d.y) * k);
#else
  vec3 w = pow(abs(n), vec3(5.)); w /= w.x + w.y + w.z;
  vec3 dx = vec3(0.), dy = vec3(0.), dz = vec3(0.);
  if (w.x > .02) dx = snowDetail2(p.zy + 3.7, dist, pack, wet);
  if (w.y > .02) dy = snowDetail2(p.xz, dist, pack, wet);
  if (w.z > .02) dz = snowDetail2(p.xy + 9.1, dist, pack, wet);
  h = dx.z * w.x + dy.z * w.y + dz.z * w.z;
  vec3 o = vec3(0., dx.y, dx.x) * w.x + vec3(dy.x, 0., dy.y) * w.y + vec3(dz.x, dz.y, 0.) * w.z;
  o -= n * dot(o, n);
  return normalize(n + o * k);
#endif
}
float snowGlintLayer(vec2 p, float cell, vec3 h, vec3 n, float dens){
  vec2 ip = floor(p / cell), fp = p / cell - ip;
  vec3 r = snowHash3(ip + cell * 917.);
  if (r.z > dens) return 0.;
  vec2 c = .3 + .4 * r.xy;
  float d = length(fp - c);
  vec3 r2 = snowHash3(ip.yx * 1.7 + 41.3 + cell * 311.);
  vec3 facet = normalize(n + (r2 - .5) * 1.7);
  float a = max(dot(facet, h), 0.);
  a *= a; a *= a; a *= a; a *= a; a *= a;   // ^32
  a *= a * a; a *= a;                        // ^192
  return a * smoothstep(.26, .06, d);
}
/** World-anchored facets. Cell size follows the pixel footprint in octaves, cross-faded, so glints never crawl or pop. */
float snowGlints(vec3 p, vec3 pn, vec3 h, vec3 n){
  vec3 an = abs(pn);
  vec2 q = an.y >= an.x && an.y >= an.z ? p.xz : (an.x > an.z ? p.zy + 17. : p.xy + 31.);
  float px = snowPx * 1.05;
  float l = max(log2(px * 3.4 / .0035), 0.), i = floor(l), f = l - i;
  float c = .0035 * exp2(i);
  float g = snowGlintLayer(q, c, h, n, .5) * (1. - f) + snowGlintLayer(q, c * 2., h, n, .5) * f;
  return g * exp(-.55 * l);
}
`;

/** Runs after <normal_fragment_maps>: fills `snow`, perturbs `normal`, writes diffuseColor and roughnessFactor. */
export const snowSurfaceChunk = (surface: string) => /* glsl */`
{
  float snowDist = length(vViewPosition);
  snowPx = max(length(fwidth(vSnowW)) * .7, 1e-5);
  vec3 snowPN = normalize(vSnowN);
  #ifdef DOUBLE_SIDED
    snowPN *= faceDirection;
  #endif
  snowPos = vSnowP;
  snow.albedo = diffuseColor.rgb; snow.wet = smoothstep(.02, .15, uSnowWet); snow.pack = uSnowPack; snow.dirt = uSnowDirt;
  snow.detail = uSnowDetail; snow.sparkle = uSnowSparkle; snow.sss = uSnowSss;
  snow.thin = 0.; snow.cavity = 0.; snow.sun = 1.; snow.rough = .82; snow.snow = 1.;
  ${surface}
  float snowH;
  vec3 snowNN = snowDetailNormal(snowPos, snowPN, snowDist, snow.detail * snow.snow, snow.pack, snow.wet, snowH);
  vec3 snowDelta = snowNN - snowPN;
  #ifdef SNOW_OBJECT
    normal = normalize(normal + normalMatrix * snowDelta / max(length(normalMatrix[0]), 1e-4));
  #else
    normal = normalize(normal + mat3(viewMatrix) * snowDelta);
  #endif
  float g = (snowH - .5) * snow.snow;
  vec3 dirtCol = mix(vec3(.23,.15,.085), vec3(.17,.19,.07), smoothstep(.4,.7,texture2D(uSnowSoft, vSnowP.xz * 1.3 + vSnowP.y).a));
  float dirtMask = snow.dirt * smoothstep(.75 - snow.dirt * .55, .95 - snow.dirt * .4, texture2D(uSnowGrain, vSnowP.xz * 1.1 + vSnowP.yy * .7).b * .6 + texture2D(uSnowSoft, vSnowP.zy * 2.7).a * .5);
  snow.albedo *= 1. + g * .10;
  // liquid water swaps air for water between grains: darker, bluer, glossier
  snow.albedo *= mix(vec3(1.), vec3(.80, .87, .94), snow.wet * snow.snow);
  snow.albedo = mix(snow.albedo, snow.albedo * vec3(.80, .87, 1.03), snow.cavity * .75 * snow.snow);
  snow.albedo = mix(snow.albedo, dirtCol, dirtMask * .85);
  snow.sss *= 1. - dirtMask;
  snow.cavity = clamp(snow.cavity + max(-g, 0.) * .3, 0., 1.);
  diffuseColor.rgb = snow.albedo;
  float r = mix(snow.rough, .34, snow.wet * snow.snow);
  roughnessFactor = clamp(r - .16 * snow.pack * snow.snow, .05, 1.);
}
`;

/** Runs after <lights_physical_pars_fragment>. */
export const SNOW_LIGHTING_PARS = /* glsl */`
void RE_Direct_Snow(const in IncidentLight dl, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 gc, const in PhysicalMaterial m, inout ReflectedLight rl){
  vec3 sunV = normalize((viewMatrix * vec4(uSunDir, 0.)).xyz);
  float isSun = step(.9995, dot(dl.direction, sunV));
  IncidentLight l = dl;
  l.color *= mix(1., snow.sun, isSun);
  RE_Direct_Physical(l, gp, gn, gv, gc, m, rl);
  float k = snow.sss * snow.snow;
  if (k <= 0.) return;
  float ndl = dot(gn, l.direction), lit = max(ndl, 0.);
  // red travels furthest through snow: a warm band past the terminator, then nothing
  vec3 w = vec3(.42, .24, .17);
  vec3 wrap = clamp((vec3(ndl) + w) / (1. + w), 0., 1.); wrap *= wrap;
  vec3 extra = max(wrap - lit, 0.) * .85;
  float back = pow(clamp(dot(gv, -normalize(l.direction + gn * .45)), 0., 1.), 3.);
  float rim = pow(1. - clamp(dot(gn, gv), 0., 1.), 2.5) * clamp(.35 - ndl, 0., 1.);
  extra += uSnowScatter * (back * (.16 + 1.3 * snow.thin) + rim * .35 + snow.thin * .32);
  rl.directDiffuse += extra * l.color * BRDF_Lambert(m.diffuseColor) * k;
  if (isSun > .5) {
    // penumbra bleed: light leaking sideways under a shadow edge
    float s = clamp(l.color.g / max(uSunColor.g, 1e-3), 0., 1.);
    rl.directDiffuse += uSnowScatter * uSunColor * (s * (1. - s)) * .30 * lit * BRDF_Lambert(m.diffuseColor) * k;
    if (snow.sparkle > 0. && s > .02) {
      vec3 hv = normalize(l.direction + gv);
      vec3 hw = (vec4(hv, 0.) * viewMatrix).xyz, nw = (vec4(gn, 0.) * viewMatrix).xyz;
      float gl = snowGlints(snowPos, normalize(vSnowN), hw, nw) * snow.sparkle * (1. - .7 * snow.wet) * (1. - .5 * snow.dirt);
      vec3 tint = .75 + .25 * cos(6.283 * (snowHash1(floor(vSnowP.xz * 180.)) + vec3(0., .33, .67)));
      rl.directSpecular += tint * l.color * gl * 5.5 * smoothstep(-.05, .25, ndl);
    }
  }
}
#undef RE_Direct
#define RE_Direct RE_Direct_Snow
`;

/** Runs after <lights_fragment_end>: ambient depth. Light deep in snow is bluer, never grey. */
export const SNOW_AMBIENT_CHUNK = /* glsl */`
{
  vec3 cav = mix(vec3(1.), mix(vec3(.42, .48, .72), vec3(.4), 1. - snow.snow), snow.cavity);
  reflectedLight.indirectDiffuse *= cav;
  reflectedLight.indirectSpecular *= 1. - .8 * snow.cavity;
}
`;

type Uniforms = RenderApi['uniforms'];

export function snowUniforms(u: Uniforms, o: SnowShadingOptions = {}): SnowShadingHandle & Record<string, THREE.IUniform> {
  if (!snowGlobals.uSnowGrain.value) {
    const t = detailTextures();
    snowGlobals.uSnowGrain.value = t.grain; snowGlobals.uSnowSoft.value = t.soft;
  }
  return {
    ...u, ...snowGlobals,
    uSnowWet: { value: o.wetness ?? 0.03 }, uSnowPack: { value: o.packing ?? 0 }, uSnowDirt: { value: o.dirt ?? 0 },
    uSnowDetail: { value: o.detail ?? 1 }, uSnowSparkle: { value: o.sparkle ?? 1 }, uSnowSss: { value: o.subsurface ?? 1 },
    ...o.uniforms,
  };
}

/** Patches fragment includes. Split out so the ground can share it while owning its vertex stage. */
export function patchSnowFragment(src: string, pars: string, surface: string): string {
  return src
    .replace('#include <common>', `#include <common>\nuniform mat3 normalMatrix;\n${SNOW_FRAGMENT_PARS}\n${pars}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${snowSurfaceChunk(surface)}`)
    .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${SNOW_LIGHTING_PARS}`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${SNOW_AMBIENT_CHUNK}`);
}

let nextKey = 0;
/**
 * Call once per material, before first render. Chains any onBeforeCompile already set (vertex displacement etc. keeps
 * working as long as it edits `transformed` / `objectNormal`). Returns live uniforms.
 */
export function applySnowShading(material: THREE.MeshStandardMaterial, uniforms: Uniforms, opts: SnowShadingOptions = {}): SnowShadingHandle {
  const space = opts.space ?? 'object', u = snowUniforms(uniforms, opts);
  if (material.color.getHex() === 0xffffff && !material.map) material.color.setRGB(0.90, 0.875, 0.845);
  material.defines = { ...material.defines, ...(space === 'object' ? { SNOW_OBJECT: '' } : space === 'planar' ? { SNOW_PLANAR: '' } : {}) };
  const prev = material.onBeforeCompile.bind(material), prevKey = material.customProgramCacheKey.bind(material)(), key = `snow${nextKey++}`;
  const own = opts.pars || opts.surface;
  material.onBeforeCompile = (s, r) => {
    prev(s, r);
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${SNOW_VERTEX_PARS}`)
      .replace('#include <fog_vertex>', /* glsl */`#include <fog_vertex>
        {
          vec4 snowWP = vec4(transformed, 1.); vec3 snowON = objectNormal;
          #ifdef USE_INSTANCING
            snowWP = instanceMatrix * snowWP; snowON = mat3(instanceMatrix) * snowON;
          #endif
          vSnowW = (modelMatrix * snowWP).xyz;
          #ifdef SNOW_OBJECT
            vSnowP = transformed * length(modelMatrix[0].xyz); vSnowN = objectNormal;
          #else
            vSnowP = vSnowW; vSnowN = normalize(mat3(modelMatrix) * snowON);
          #endif
        }`);
    s.fragmentShader = patchSnowFragment(s.fragmentShader, opts.pars ?? '', opts.surface ?? '');
  };
  // materials with the same chain and no custom GLSL can share one program
  material.customProgramCacheKey = () => `${prevKey}|snow|${own ? key : space}`;
  // back-face shadow maps leak a bright crescent where a ball meets the ground
  material.shadowSide ??= THREE.FrontSide;
  material.needsUpdate = true;
  return u;
}
