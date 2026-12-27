/** Cloth, skin and eye shading. Base colour and AO live in vertex colours; tiling detail comes from public/textures/kid. */
import * as THREE from 'three';

const BASE = `${import.meta.env.BASE_URL}textures/kid/`;
type Mats = Record<string, THREE.MeshPhysicalMaterial>;

/** Soft light wrap, bounce through thin cloth and a fuzzy or fleshy rim, driven by the real lights and ambient. */
function addSoftness(m: THREE.MeshPhysicalMaterial, o: { rim: [number, number, number]; rimPow: number; wrap: [number, number, number]; key: string }) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = { value: new THREE.Vector4(...o.rim, o.rimPow) }; s.uniforms.uWrap = { value: new THREE.Vector3(...o.wrap) };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uRim; uniform vec3 uWrap;')
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
      {
        float nv = saturate(dot(normal, normalize(vViewPosition))), fz = pow(1. - nv, uRim.w);
        #if NUM_DIR_LIGHTS > 0
          float nl = dot(normal, directionalLights[0].direction);
          // terminator bleed: light keeps going a little past the edge, tinted
          vec3 past = uWrap * (saturate((nl + .45) / 1.45) - saturate(nl)) * smoothstep(-.45, .1, nl);
          reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * past * RECIPROCAL_PI;
        #endif
        reflectedLight.indirectDiffuse *= 1. + uRim.rgb * fz;
        reflectedLight.directDiffuse *= 1. + uRim.rgb * fz * .7;
      }`);
  };
  m.customProgramCacheKey = () => `kid-${o.key}`;
}

/** Eyeball. Parallax iris under a clear cornea, limbal ring, lid shadow, and catchlights that always read. */
function eyeMaterial(): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 0.5 });
  m.userData.uniforms = { uPupil: { value: 0.40 }, uEyeR: { value: 0.0415 }, uEyeC: { value: new THREE.Vector3(0.06, 0.925, 0.099) }, uLid: { value: 0 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, m.userData.uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uEyeC; uniform float uEyeR; varying vec3 vEyeP; varying vec3 vEyeV;')
      .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
        vEyeP = (position - vec3(uEyeC.x * sign(position.x), uEyeC.yz)) / uEyeR;
        #ifdef USE_SKINNING
          vEyeV = transpose(mat3(modelViewMatrix) * mat3(skinMatrix)) * (-mvPosition.xyz);
        #else
          vEyeV = transpose(mat3(modelViewMatrix)) * (-mvPosition.xyz);
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform float uPupil; uniform float uLid; varying vec3 vEyeP; varying vec3 vEyeV; float eyeFar; vec3 eyeSpark;
        float eh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float en(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(eh(i), eh(i+vec2(1,0)), f.x), mix(eh(i+vec2(0,1)), eh(i+1.), f.x), f.y); }`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 P = normalize(vEyeP), V = normalize(vEyeV);
        const float IR = .60;                                   // iris radius on the unit ball
        vec3 rd = refract(-V, P, .76); float plane = .70;       // iris disc sits behind the cornea
        float t = (plane - P.z) / min(rd.z, -.05); vec2 q = (length(P.xy) < IR * 1.12 && P.z > 0.) ? P.xy + rd.xy * max(t, 0.) : P.xy;
        float r = length(q) / IR, a = atan(q.y, q.x), aa = min(length(fwidth(P.xy)) * 1.1 + .004, .30), far = smoothstep(.035, .16, aa), edge = 1. - smoothstep(1. - .05 - aa * .5, 1. + .02 + aa * 1.1, length(P.xy) / IR);
        float fib = en(vec2(a * 9.5, r * 2.2)) * .6 + en(vec2(a * 23., r * 4. + 7.)) * .4;
        vec3 deep = vec3(.050, .017, .006), mid = vec3(.24, .085, .020), lit = vec3(.74, .33, .070);
        vec3 iris = mix(deep, mid, smoothstep(.95, .45, r)); iris = mix(iris, lit, smoothstep(.85, .1, r) * .5 * fib);
        iris += lit * 1.25 * pow(saturate(dot(normalize(q + 1e-4), vec2(.12, -1.))), 1.7) * smoothstep(uPupil, .72, r) * smoothstep(1.02, .78, r) * (.55 + .6 * fib);  // light pooling opposite the key
        iris *= mix(1., .16, smoothstep(.80, 1., r));
        float pup = 1. - smoothstep(uPupil - aa, uPupil + .05 + aa, r); iris = mix(iris, vec3(.006, .004, .005), pup); iris *= 1. - .72 * far;   // small on screen: graphic dark eye, one clean glint
        vec3 white = mix(vec3(.90, .87, .84), vec3(.80, .52, .44), smoothstep(.62, 1., length(P.xy) * .92) * .55);
        diffuseColor.rgb = mix(white, iris, edge);
        float lidY = P.y - .03 * P.x; float sh = smoothstep(.92, .30, lidY + uLid * .5) * .72 + .28; diffuseColor.rgb *= mix(sh, 1., .15);
        // two catchlights, anchored to the eye direction but sliding a touch with the view
        vec2 c = P.xy - V.xy * .10; float k1 = length((c - vec2(-.17, .25)) * vec2(1., .82)), k2 = length(c - vec2(.21, -.20));
        eyeSpark = vec3(1., .98, .95) * (1. - smoothstep(.105 - aa, .125 + aa, k1)) * pow(.118 / (.118 + aa * .6), 1.5) + vec3(.80, .88, 1.) * .42 * (1. - smoothstep(.040, .075 + aa, k2)) * .06 / (.06 + aa);
        eyeSpark *= step(0., P.z) * (1. - .35 * far); eyeFar = far;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += eyeSpark * uSparkK + diffuseColor.rgb * .05;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.clearcoat *= 1. - .85 * eyeFar; material.specularColor *= 1. - .85 * eyeFar;')
      .replace('uniform float uPupil;', 'uniform float uPupil; uniform float uSparkK;');
    s.uniforms.uSparkK = m.userData.uniforms.uSparkK = { value: 0.95 };
  };
  m.customProgramCacheKey = () => 'kid-eye';
  return m;
}

export async function loadKidMaterials(anisotropy: number): Promise<Mats> {
  const L = new THREE.TextureLoader();
  const tex = async (n: string, srgb = false, rx = 1, ry = 1) => {
    const t = await L.loadAsync(`${BASE}${n}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.repeat.set(rx, ry);
    t.anisotropy = anisotropy; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  // knit UVs count stitches: one tile holds 8
  const [knN, knA, puN, caN, leN, haN, scC, scN, paC, paN, shN, shA] = await Promise.all([
    tex('knit_n', false, 1 / 8, 1 / 8), tex('knit_a', false, 1 / 8, 1 / 8), tex('puffer_n', false, 0.5, 0.5), tex('canvas_n'), tex('leather_n'),
    tex('hair_n'), tex('scarf_c', true), tex('scarf_n'), tex('patch_c', true), tex('patch_n'), tex('sherpa_n'), tex('sherpa_a')]);
  const mk = (p: THREE.MeshPhysicalMaterialParameters, k: number, soft?: Parameters<typeof addSoftness>[1]) => {
    const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0, ...p }); if (p.normalMap) m.normalScale.set(k, k); if (soft) addSoftness(m, soft); return m;
  };
  const wool = { rim: [0.9, 0.7, 0.62] as [number, number, number], rimPow: 2.4, wrap: [0.55, 0.42, 0.36] as [number, number, number], key: 'wool' };
  return {
    skin: mk({ roughness: 0.52, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffb08a), specularIntensity: 0.55 }, 1, { rim: [0.55, 0.26, 0.16], rimPow: 3, wrap: [0.95, 0.34, 0.2], key: 'skin' }),
    mouth: mk({ roughness: 0.38, clearcoat: 0.2, clearcoatRoughness: 0.2 }, 1),
    eye: eyeMaterial(),
    brow: mk({ roughness: 0.75 }, 1),
    hair: mk({ roughness: 0.42, normalMap: haN, sheen: 0.5, sheenRoughness: 0.35, sheenColor: new THREE.Color(0xa8623a) }, 0.8),
    fur: mk({ roughness: 0.95 }, 1, { rim: [0.8, 0.72, 0.66], rimPow: 2, wrap: [0.7, 0.55, 0.45], key: 'fur' }),
    sherpa: mk({ roughness: 1, normalMap: shN, map: shA }, 1.1, { rim: [0.9, 0.8, 0.72], rimPow: 2, wrap: [0.7, 0.55, 0.45], key: 'fur' }),
    knit: mk({ roughness: 0.92, normalMap: knN, map: knA }, 1.0, wool),
    scarf: mk({ roughness: 0.9, normalMap: scN, map: scC }, 0.9, wool),
    puffer: mk({ roughness: 0.46, normalMap: puN, sheen: 0.4, sheenRoughness: 0.4, sheenColor: new THREE.Color(0xffc45c), clearcoat: 0.25, clearcoatRoughness: 0.42 }, 2.1, { rim: [0.4, 0.3, 0.16], rimPow: 3, wrap: [0.6, 0.36, 0.14], key: 'puff' }),
    canvas: mk({ roughness: 0.7, normalMap: caN }, 0.8, { rim: [0.35, 0.4, 0.42], rimPow: 3, wrap: [0.3, 0.38, 0.36], key: 'canvas' }),
    leather: mk({ roughness: 0.55, normalMap: leN }, 0.6),
    rubber: mk({ roughness: 0.34, clearcoat: 0.4, clearcoatRoughness: 0.3 }, 1),
    metal: mk({ roughness: 0.28, metalness: 0.9 }, 1),
    patch: mk({ roughness: 0.62, normalMap: paN, map: paC, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color(0xffffff) }, 1),
  };
}
