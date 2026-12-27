/**
 * One small material library for all yard art. GLBs carry geometry, vertex tint*AO and material *names* only;
 * textures are shared tiles from public/textures/env, so every static object merges into a handful of draws.
 */
import * as THREE from 'three';
import type { RenderApi } from '@/core/contracts';
import { applySnowShading, type SnowShadingHandle } from '@/render/snowShading';

export type MatName = 'paint' | 'wood' | 'bark' | 'stone' | 'metal' | 'fabric' | 'gloss' | 'needles' | 'ice' | 'window' | 'bulb' | 'snowcap';
type Surf = { tile: number; rough: number; metal: number; bump: number; frost: number; env?: number };
/** tile = repeats per metre of UV */
const SURF: Partial<Record<MatName, Surf>> = {
  paint: { tile: 0.9, rough: 1, metal: 0, bump: 0.7, frost: 0.55 },
  wood: { tile: 1.1, rough: 1, metal: 0, bump: 0.9, frost: 0.8 },
  bark: { tile: 0.9, rough: 1, metal: 0, bump: 1.6, frost: 0.55 },
  stone: { tile: 1.2, rough: 1, metal: 0, bump: 1, frost: 0.8 },
  metal: { tile: 1, rough: 1, metal: 0.75, bump: 0.6, frost: 0.4, env: 1.4 },
  fabric: { tile: 3.2, rough: 1, metal: 0, bump: 1, frost: 0.5 },
  gloss: { tile: 1.6, rough: 1, metal: 0, bump: 0.6, frost: 0.35, env: 1.3 },
};

export interface WorldUniforms {
  uTime: THREE.IUniform<number>; uThaw: THREE.IUniform<number>;
  /** xyz = point to keep visible, w = 1 when active */
  uSee: THREE.IUniform<THREE.Vector4>;
  /** 0 fresh .. 1 caps nearly gone */
  uMelt: THREE.IUniform<number>;
  uWind: THREE.IUniform<number>;
  /** 0 day .. 1 dusk */
  uDusk: THREE.IUniform<number>;
}
export interface Materials {
  get(name: string): THREE.MeshStandardMaterial;
  uniforms: WorldUniforms; snow: SnowShadingHandle;
  textures: Record<string, THREE.Texture>;
}

/** Things between the lens and the kid dissolve in a dithered tunnel. No per-object bookkeeping, works on merged meshes. */
const SEE_PARS = /* glsl */`
uniform vec4 uSee; varying vec3 vWorldP;
void seeThrough(){
  vec3 a = uSee.xyz - cameraPosition; float L = length(a); a /= L;
  vec3 q = vWorldP - cameraPosition; float t = dot(q, a);
  if (uSee.w < .5 || t > L - .75 || t < 0.) return;
  float r = length(q - a * t) / (.12 + 1.6 * t / L);
  float keep = smoothstep(.62, 1.1, r);
  float ign = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));
  if (keep <= ign) discard;
}
`;
const WORLD_POS = /* glsl */`
{ vec4 wp = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  vWorldP = (modelMatrix * wp).xyz; }
`;
/** `sway` in 0..1; everything on one bough shares phase through its world position. */
const WIND = /* glsl */`
uniform float uTime, uWind;
vec3 windOffset(vec3 p, float sway){
  vec3 o = (modelMatrix * vec4(0., 0., 0., 1.)).xyz;
  #ifdef USE_INSTANCING
    o = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
  #endif
  float ph = o.x * .7 + o.z * .9, gust = .55 + .45 * sin(uTime * .37 + ph * .23) * sin(uTime * .23 + 1.7);
  float a = sin(uTime * 1.25 + ph + p.y * .6) , b = sin(uTime * 2.3 + ph * 1.7 + p.x * 1.3 + p.z * 1.1);
  return vec3(a * .6 + b * .4, b * .45 - .1, a * .35 - b * .5) * (.075 * uWind * gust * sway);
}
`;

const load = (l: THREE.TextureLoader, url: string) => new Promise<THREE.Texture>((ok, no) => l.load(url, ok, undefined, no));

export async function createMaterials(render: RenderApi): Promise<Materials> {
  const base = `${import.meta.env.BASE_URL}textures/env/`, loader = new THREE.TextureLoader();
  const names = Object.keys(SURF) as MatName[], textures: Record<string, THREE.Texture> = {};
  const files = [...names.flatMap((n) => [`${n}_a.webp`, `${n}_n.png`]), 'needles_a.webp', 'needles_n.webp', 'window_a.webp', 'smoke.webp', 'tracks.webp'];
  await Promise.all(files.map(async (f) => {
    const t = await load(loader, base + f), key = f.replace(/\..*/, '');
    t.flipY = false; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (key.endsWith('_a')) t.colorSpace = THREE.SRGBColorSpace;
    textures[key] = t;
  }));

  const uniforms: WorldUniforms = {
    uTime: render.uniforms.uTime, uThaw: render.uniforms.uThaw, uSee: { value: new THREE.Vector4() },
    uMelt: { value: 0 }, uWind: { value: 1 }, uDusk: { value: 0 },
  };
  const mats: Partial<Record<MatName, THREE.MeshStandardMaterial>> = {};

  for (const n of names) {
    const s = SURF[n]!, m = new THREE.MeshStandardMaterial({
      name: n, map: textures[`${n}_a`], normalMap: textures[`${n}_n`], vertexColors: true, roughness: s.rough, metalness: s.metal,
      side: n === 'fabric' ? THREE.DoubleSide : THREE.FrontSide, envMapIntensity: s.env ?? 1,
    });
    m.normalScale.setScalar(s.bump);
    m.map!.repeat.setScalar(s.tile); m.normalMap!.repeat.setScalar(s.tile);
    const own = { uFrost: { value: s.frost } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms, own);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWorldP;\n${WIND}`)
        .replace('#include <begin_vertex>', n === 'fabric' ? '#include <begin_vertex>\ntransformed += windOffset(transformed, color.a * 2.2);' : '#include <begin_vertex>')
        .replace('#include <fog_vertex>', `#include <fog_vertex>\n${WORLD_POS}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uFrost, uThaw;\n${SEE_PARS}`)
        .replace('#include <map_fragment>', /* glsl */`seeThrough();
          vec4 tx = texture2D(map, vMapUv);
          float aoTint = clamp(max(vColor.r, max(vColor.g, vColor.b)) * 1.5, .25, 1.);
          diffuseColor.rgb = tx.rgb * mix(vec3(aoTint), vColor.rgb, tx.a);`)
        .replace('#include <color_fragment>', '')
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * texture2D(normalMap, vNormalMapUv).b;
          ${s.metal ? 'metalnessFix = tx.a;' : ''}`)
        .replace('void main() {', 'float metalnessFix = 1.;\nvoid main() {')
        .replace('#include <normal_fragment_maps>', /* glsl */`
          vec3 mapN = vec3(texture2D(normalMap, vNormalMapUv).xy * 2. - 1., 0.);
          mapN.z = sqrt(saturate(1. - dot(mapN.xy, mapN.xy))); mapN.xy *= normalScale;
          normal = normalize(tbn * mapN);
          { // rime: a breath of frost on anything that faces the sky, gone once it thaws; wet and dark after that
            float up = (vec4(normal, 0.) * viewMatrix).y;
            float grain = texture2D(normalMap, vWorldP.xz * .9 + vWorldP.y * .3).b;
            float f = smoothstep(.45, 1.05, up + (grain - .6) * .7) * uFrost * (1. - smoothstep(.25, .8, uThaw));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .80, .84) * aoTint, f);
            roughnessFactor = mix(roughnessFactor, .9, f);
            float wet = smoothstep(.45, 1., uThaw) * smoothstep(-.5, .6, up) * ${n === 'fabric' ? '.4' : '1.'};
            diffuseColor.rgb *= 1. - .22 * wet; roughnessFactor *= 1. - .42 * wet;
          }`)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= metalnessFix;');
    };
    m.customProgramCacheKey = () => `env-${n}`;
    mats[n] = m;
  }

  // ── needles
  const nd = new THREE.MeshStandardMaterial({
    name: 'needles', map: textures.needles_a, normalMap: textures.needles_n, vertexColors: true, roughness: 0.62, metalness: 0,
    alphaTest: 0.42, side: THREE.DoubleSide, envMapIntensity: 0.7,
  });
  const sunU = { uSunDir: render.uniforms.uSunDir, uSunColor: render.uniforms.uSunColor };
  nd.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, sunU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldP;\n${WIND}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += windOffset(transformed, color.a);')
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n${WORLD_POS}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uSunDir, uSunColor; uniform float uThaw;\n${SEE_PARS}`)
      .replace('#include <map_fragment>', /* glsl */`seeThrough();
        vec4 tx = texture2D(map, vMapUv);
        vec2 tsz = fwidth(vMapUv) * 1024.; float lod = max(0., log2(max(tsz.x, tsz.y)));
        diffuseColor = vec4(tx.rgb * vec3(.80, .78, .88) * vColor.rgb, tx.a * (1. + lod * .28));`)
      .replace('#include <color_fragment>', '')
      .replace('#include <normal_fragment_maps>', /* glsl */`
        normal = normalize(vNormal);
        vec3 mapN = vec3(texture2D(normalMap, vNormalMapUv).xy * 2. - 1., 0.); mapN.z = .8;
        normal = normalize(normal + (tbn[0] * mapN.x + tbn[1] * mapN.y) * .55);
        { float up = (vec4(normal, 0.) * viewMatrix).y;
          float f = smoothstep(.55, 1.1, up + (tx.g - .1) * 1.6) * .22 * (1. - smoothstep(.2, .7, uThaw));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .78, .82) * (.3 + .7 * vColor.g), f); }`)
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
        { vec3 v = normalize(vWorldP - cameraPosition); float back = pow(max(dot(v, uSunDir), 0.), 4.);
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.1, 1.15, .6) * uSunColor * back * .16 * vColor.g; }`);
  };
  nd.customProgramCacheKey = () => 'env-needles';
  mats.needles = nd;

  // ── snow caps: geometry attribute aCap = (AO, height over support / 0.5 m, -, sway)
  const sc = new THREE.MeshStandardMaterial({ name: 'snowcap' });
  sc.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aCap; varying vec2 vCap; varying vec3 vWorldP; uniform float uMelt;\n${WIND}`)
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        { float h = aCap.g * .5, thin = uMelt * (.72 + .25 * sin(position.x * 3.1 + position.z * 2.3));
          transformed.y -= h * thin + uMelt * .022; transformed -= objectNormal * uMelt * min(.02, h * .3);
          vCap = vec2(aCap.r, h * (1. - thin));
          transformed += windOffset(transformed, aCap.a); }`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n${WORLD_POS}`);
  };
  sc.customProgramCacheKey = () => 'env-cap';
  const snow = applySnowShading(sc, render.uniforms, {
    space: 'world', detail: 1.05, sparkle: 0.9, subsurface: 1, wetness: 0.02,
    pars: `varying vec2 vCap;\n${SEE_PARS}`,
    surface: 'seeThrough(); snow.cavity = max(snow.cavity, (1. - vCap.x) * .85); snow.thin = (1. - smoothstep(.0, .07, vCap.y)) * .45;',
  });
  mats.snowcap = sc;

  // ── ice
  const ice = new THREE.MeshPhysicalMaterial({
    name: 'ice', color: 0xcfe6f5, roughness: 0.07, metalness: 0, transparent: true, opacity: 0.62, envMapIntensity: 2.2, ior: 1.31,
    specularIntensity: 1, emissive: 0x9cc4e6, emissiveIntensity: 0.12, depthWrite: true,
  });
  mats.ice = ice;

  // ── windows: a lit room behind old glass
  const win = new THREE.MeshStandardMaterial({
    name: 'window', color: 0x20161c, roughness: 0.09, metalness: 0, emissive: 0xffffff, emissiveMap: textures.window_a, envMapIntensity: 1.1,
  });
  win.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n${WORLD_POS}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime;\n${SEE_PARS}`)
      .replace('#include <emissivemap_fragment>', /* glsl */`seeThrough();
        // the room sits behind the glass: shift it with the view angle
        vec3 vd = normalize(vViewPosition); vec3 tx = dFdx(-vViewPosition), ty = dFdy(-vViewPosition); vec2 ux = dFdx(vEmissiveMapUv), uy = dFdy(vEmissiveMapUv);
        float det = ux.x * uy.y - ux.y * uy.x; vec3 T = normalize((tx * uy.y - ty * ux.y) * sign(det) + 1e-6), B = normalize((ty * ux.x - tx * uy.x) * sign(det) + 1e-6);
        vec2 local = fract(vEmissiveMapUv);
        vec2 uvr = clamp(local - vec2(dot(vd, T), dot(vd, B)) / max(.35, dot(vd, normalize(vNormal))) * .10, .01, .99);
        vec3 room = texture2D(emissiveMap, vec2(uvr.x, uvr.y)).rgb, near = texture2D(emissiveMap, local).rgb;
        float curtain = smoothstep(.25, .21, min(local.x, 1. - local.x));
        float frost = smoothstep(.36, .72, length((local - .5) * vec2(1., 1.05)) + (texture2D(emissiveMap, local.yx * 3.).r - .5) * .12);
        float flick = 1. + .02 * sin(uTime * 7. + vWorldP.x) * sin(uTime * 3.1);
        totalEmissiveRadiance *= mix(mix(room, near, curtain), vec3(1., .82, .62) * .75, frost * .45) * flick;`);
  };
  win.customProgramCacheKey = () => 'env-window';
  mats.window = win;

  // ── string-light bulbs: tint from vertices, phase in alpha
  const bulb = new THREE.MeshStandardMaterial({ name: 'bulb', vertexColors: true, roughness: 0.25, metalness: 0, emissive: 0xffffff, envMapIntensity: 1.2 });
  bulb.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb;')
      .replace('#include <emissivemap_fragment>', `float tw = .72 + .28 * sin(uTime * (1.3 + fract(vColor.a * 7.3) * 1.4) + vColor.a * 40.);
        totalEmissiveRadiance *= vColor.rgb * tw;`);
  };
  bulb.customProgramCacheKey = () => 'env-bulb';
  mats.bulb = bulb;

  return {
    uniforms, snow, textures,
    get(name) {
      const m = mats[name.replace(/\.\d+$/, '') as MatName];
      if (!m) throw new Error(`world: unknown material "${name}"`);
      return m;
    },
  };
}
