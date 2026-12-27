/** Shared physical materials for the decorations. GLB meshes carry only a material name; colour is per vertex, uv1 = (AO, mask). */
import * as THREE from 'three';

export interface DecorUniforms {
  uTime: { value: number };
  /** scarf tails: x = lower ball radius, y = its centre height in scarf space (negative), z = neck polar angle on that ball */
  uChest: { value: THREE.Vector3 };
}
export const CHEST_DEFAULT = new THREE.Vector3(0.32, -0.49, 0.5);

type Feature = 'sway' | 'canopy' | 'snow' | 'glow' | 'bubble' | 'cloth' | 'colorRough';
interface Spec { tex?: string; map?: string; repeat?: number; bump?: number; feat?: Feature[]; p: THREE.MeshPhysicalMaterialParameters }
const col = (h: string) => new THREE.Color(h);
const SPECS: Record<string, Spec> = {
  knit: { tex: 'knit', bump: 1.15, feat: ['cloth', 'sway'], p: { roughness: 0.95, sheen: 1, sheenRoughness: 0.42, sheenColor: col('#ffe2cf') } },
  yarn: { tex: 'yarn', bump: 1, feat: ['cloth', 'sway'], p: { roughness: 0.95, sheen: 0.8, sheenRoughness: 0.5, sheenColor: col('#ffeedd') } },
  fuzz: { feat: ['cloth'], p: { roughness: 1, sheen: 1, sheenRoughness: 0.35, sheenColor: col('#ffffff'), side: THREE.DoubleSide } },
  felt: { tex: 'felt', bump: 0.9, feat: ['cloth', 'snow'], p: { roughness: 0.92, sheen: 1, sheenRoughness: 0.4, sheenColor: col('#9a8ac0') } },
  satin: { tex: 'weave', bump: 0.18, feat: ['cloth'], p: { roughness: 0.38, sheen: 0.6, sheenRoughness: 0.3, sheenColor: col('#ffc9b8'), side: THREE.DoubleSide } },
  bow: { tex: 'weave', map: 'dots', bump: 0.55, feat: ['cloth'], p: { roughness: 0.62, sheen: 0.7, sheenRoughness: 0.4, sheenColor: col('#ffe6b0'), side: THREE.DoubleSide } },
  canopy: { tex: 'weave', repeat: 2, bump: 0.35, feat: ['cloth', 'canopy'], p: { roughness: 0.5, sheen: 0.5, sheenRoughness: 0.4, sheenColor: col('#ffd8c8'), side: THREE.DoubleSide } },
  plastic: { tex: 'plastic', bump: 0.5, feat: ['colorRough'], p: { roughness: 0.62, clearcoat: 0.35, clearcoatRoughness: 0.22 } },
  gloss: { p: { roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 } },
  lens: { p: { roughness: 0.07, metalness: 0.85, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.3 } },
  rubber: { tex: 'plastic', bump: 0.35, feat: ['colorRough'], p: { roughness: 0.5, clearcoat: 0.75, clearcoatRoughness: 0.16 } },
  metal: { p: { roughness: 0.28, metalness: 1 } },
  wood: { tex: 'wood', bump: 0.8, p: { roughness: 0.55, clearcoat: 0.45, clearcoatRoughness: 0.35 } },
  bark: { tex: 'bark', bump: 1.2, p: { roughness: 0.93 } },
  cone: { tex: 'straw', bump: 0.9, p: { roughness: 0.72, clearcoat: 0.15, clearcoatRoughness: 0.5 } },
  straw: { tex: 'straw', bump: 0.6, p: { roughness: 0.68, sheen: 0.3, sheenRoughness: 0.5, sheenColor: col('#ffe9a8') } },
  stone: { tex: 'stone', bump: 0.8, p: { roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.4 } },
  coal: { tex: 'coal', bump: 0.55, feat: ['colorRough'], p: { roughness: 0.62, clearcoat: 0.5, clearcoatRoughness: 0.28 } },
  carrot: { tex: 'carrot', bump: 1, p: { roughness: 0.52, clearcoat: 0.22, clearcoatRoughness: 0.45, sheen: 0.25, sheenColor: col('#ffb070'), sheenRoughness: 0.5 } },
  leaf: { p: { roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3, side: THREE.DoubleSide } },
  feather: { tex: 'feather', bump: 0.7, feat: ['cloth'], p: { roughness: 0.78, sheen: 0.8, sheenRoughness: 0.45, sheenColor: col('#ff9a80'), side: THREE.DoubleSide } },
  horn: { p: { roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.25 } },
  eye: { p: { roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 } },
  snow: { tex: 'snow', bump: 0.9, p: { roughness: 0.75, sheen: 0.6, sheenRoughness: 0.6, sheenColor: col('#cfc8ff') } },
  glow: { feat: ['glow'], p: { color: '#5a5a5a', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 } },
  bubble: { feat: ['bubble'], p: { roughness: 0.03, transparent: true, depthWrite: false, iridescence: 1, iridescenceIOR: 1.5, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 520 } },
};
/** textures that hold real colour rather than a multiplier or roughness */
const SRGB = new Set(['carrot', 'dots', 'bark', 'wood', 'stone']);

const VERT_HEAD = /* glsl */`
attribute vec2 uv1x;
varying vec2 vAux;
varying vec3 vLocalP;
uniform float uTime;
uniform vec3 uChest;
`;
/** moves tails onto the real lower ball, then lets a light wind lift them */
const DISPLACE = /* glsl */`
vAux = uv1x; vLocalP = position;
#ifdef DECOR_SWAY
  float dm = uv1x.y;
  if (dm > 0.001) {
    const float R0 = 0.32; const float Y0 = -0.49; const float PH0 = 0.5;
    vec3 dq = transformed - vec3(0.0, Y0, 0.0);
    float dr = length(dq), dph = acos(clamp(dq.y / dr, -1.0, 1.0)), daz = atan(dq.x, dq.z), dh = dr - R0;
    float ph2 = uChest.z + (dph - PH0) * R0 / uChest.x;
    float fl = smoothstep(0.15, 1.0, dm);
    float gust = 0.6 + 0.4 * sin(uTime * 0.7 + daz);
    float az2 = daz + fl * 0.030 * gust * sin(uTime * 1.35 + dm * 2.6);
    float h2 = dh + fl * 0.010 * gust * (0.6 + 0.4 * sin(uTime * 2.1 - dm * 5.0 + daz * 3.0));
    vec3 q2 = vec3(sin(ph2) * sin(az2), cos(ph2), sin(ph2) * cos(az2)) * (uChest.x + h2) + vec3(0.0, uChest.y, 0.0);
    transformed = mix(transformed, q2, smoothstep(0.0, 0.16, dm));
  }
#endif
#ifdef DECOR_CANOPY
  transformed.y += uv1x.y * (0.0035 * sin(uTime * 2.4 + atan(position.x, position.z) * 3.0) + 0.002 * sin(uTime * 5.3 + position.x * 9.0));
#endif
#ifdef DECOR_BUBBLE
  transformed += normalize(objectNormal) * 0.0007 * sin(uTime * 2.0 + uv1x.y * 40.0);
#endif
`;
const FRAG_HEAD = /* glsl */`
varying vec2 vAux;
varying vec3 vLocalP;
uniform float uTime;
float dHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
const MAP = /* glsl */`
#ifdef USE_MAP
  vec4 dTex = texture2D(map, vMapUv);
  #ifdef DECOR_COLORROUGH
    float dRough = clamp(dTex.g * 1.25, 0.3, 1.4);
  #else
    diffuseColor *= dTex;
  #endif
#endif`;
const COLOR = /* glsl */`#include <color_fragment>
#ifdef DECOR_SNOW
  float dGrain = dNoise(vLocalP * 420.0) * 0.6 + dNoise(vLocalP * 1300.0) * 0.4;
  float dSnow = smoothstep(0.34, 0.52, vAux.y + (dGrain - 0.5) * 0.55);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.90, 0.92), dSnow);
#endif`;
const ROUGH = /* glsl */`float roughnessFactor = roughness;
#ifdef DECOR_COLORROUGH
  roughnessFactor *= dRough;
#endif`;
const PHYS = /* glsl */`#include <lights_physical_fragment>
#if defined(DECOR_CLOTH) && defined(USE_SHEEN) && defined(USE_COLOR)
  material.sheenColor *= (0.25 + 0.9 * vColor.rgb) * (0.3 + 0.7 * vAux.x);
#endif`;
const AO = /* glsl */`#include <aomap_fragment>
  // baked AO, tinted so crevices stay saturated instead of going grey
  float dA = clamp(vAux.x * 1.12, 0.0, 1.0);
  vec3 dAO = pow(vec3(dA), vec3(1.15) - 0.45 * clamp(diffuseColor.rgb, 0.0, 1.0));
  reflectedLight.indirectDiffuse *= dAO;
  reflectedLight.indirectSpecular *= dA * dA;
  reflectedLight.directDiffuse *= mix(vec3(1.0), dAO, 0.5);
  reflectedLight.directSpecular *= dA;
#if defined(DECOR_CANOPY) && NUM_DIR_LIGHTS > 0
  // sun through waxed cotton
  float dBack = max(0.0, dot(-normal, directionalLights[0].direction));
  reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * dBack * 0.16;
#endif`;
const GLOW = /* glsl */`#include <emissivemap_fragment>
#ifdef DECOR_GLOW
  float ph = vAux.y * 37.0;
  float tw = 0.62 + 0.38 * sin(uTime * (1.1 + fract(ph) * 1.4) + ph * 5.0);
  tw *= 0.86 + 0.14 * sin(uTime * 7.0 + ph * 11.0);
  float core = pow(clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 1.6);
  // saturated glass, a small hot filament. Kept under tone-map clipping so red stays red in daylight
  vec3 hot = vColor.rgb * (0.10 + 0.55 * tw + 1.5 * core * tw) + vec3(1.0, 0.72, 0.4) * pow(core, 9.0) * tw * 0.7;
  totalEmissiveRadiance += hot;
#endif`;
const OUT = /* glsl */`
#ifdef DECOR_BUBBLE
  float fr = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.2);
  float lum = dot(outgoingLight, vec3(0.333));
  diffuseColor.a = clamp(0.06 + 0.62 * fr + lum * lum * 0.25, 0.0, 0.95);
#endif
#include <opaque_fragment>`;

function patch(m: THREE.MeshPhysicalMaterial, spec: Spec, u: DecorUniforms) {
  const defs = (spec.feat ?? []).map((k) => `#define DECOR_${k.toUpperCase()}`).join('\n') + '\n';
  m.customProgramCacheKey = () => 'decor:' + defs;
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = u.uTime; s.uniforms.uChest = u.uChest;
    s.vertexShader = defs + s.vertexShader.replace('#include <common>', '#include <common>' + VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + DISPLACE);
    s.fragmentShader = defs + s.fragmentShader.replace('#include <common>', '#include <common>' + FRAG_HEAD)
      .replace('#include <map_fragment>', MAP).replace('#include <color_fragment>', COLOR)
      .replace('#include <roughnessmap_fragment>', ROUGH).replace('#include <lights_physical_fragment>', PHYS)
      .replace('#include <aomap_fragment>', AO).replace('#include <emissivemap_fragment>', GLOW).replace('#include <opaque_fragment>', OUT);
  };
}

export class DecorMaterials {
  private cache = new Map<string, THREE.MeshPhysicalMaterial>();
  private tex = new Map<string, THREE.Texture>();
  readonly tailDepth: THREE.MeshDepthMaterial;
  constructor(private base: string, readonly u: DecorUniforms, private aniso: number, private loader: THREE.TextureLoader) {
    this.tailDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    this.tailDepth.onBeforeCompile = (s) => {
      s.uniforms.uTime = u.uTime; s.uniforms.uChest = u.uChest;
      s.vertexShader = '#define DECOR_SWAY\n' + s.vertexShader.replace('#include <common>', '#include <common>' + VERT_HEAD)
        .replace('#include <begin_vertex>', '#include <begin_vertex>' + DISPLACE);
    };
    this.tailDepth.customProgramCacheKey = () => 'decor-tail-depth';
  }
  private texture(file: string, srgb: boolean, repeat = 1): THREE.Texture {
    const key = `${file}:${repeat}`;
    let t = this.tex.get(key);
    if (!t) {
      t = this.loader.load(`${this.base}textures/decor/${file}.webp`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.anisotropy = this.aniso; t.repeat.setScalar(repeat);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      this.tex.set(key, t);
    }
    return t;
  }
  get(name: string, tint?: string): THREE.MeshPhysicalMaterial {
    const key = name + (tint ?? '');
    let m = this.cache.get(key);
    if (m) return m;
    const s = SPECS[name] ?? SPECS.plastic;
    m = new THREE.MeshPhysicalMaterial({ vertexColors: true, ...s.p });
    m.name = `decor_${key}`;
    if (s.tex) {
      const c = s.map ?? s.tex;
      m.map = this.texture(`${c}_c`, SRGB.has(c), s.map ? 1 : s.repeat);
      m.normalMap = this.texture(`${s.tex}_n`, false, s.map ? 3 : s.repeat);
      m.normalScale.set(s.bump ?? 1, -(s.bump ?? 1));       // glTF uv (v down) without tangents
    }
    if (tint) m.color.set(tint);
    patch(m, s, this.u);
    this.cache.set(key, m);
    return m;
  }
}
