/** Sky dome: gradient, sun, drifting clouds, distant ridges. The same gradient function tints far haze. */
import * as THREE from 'three';
import type { DayState } from '@/core/day';
import type { LightState } from './palette';
import { detailTextures } from './noiseTex';

export const skyUniforms = {
  uZenith: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
  uGlow: { value: new THREE.Color() }, uGlowI: { value: 0 }, uSkySun: { value: new THREE.Vector3(0, 1, 0) },
  uSkySunColor: { value: new THREE.Color() }, uFogDensity: { value: 0.004 },
};

/** skyGradient(dir): sky without clouds or sun disc. aerial(color, worldPos, cam): distance haze toward that gradient. */
export const SKY_GLSL = /* glsl */`
uniform vec3 uZenith, uMid, uHorizon, uGlow, uSkySun, uSkySunColor; uniform float uGlowI, uFogDensity;
vec3 skyBase(vec3 d, float gl){
  float y = max(d.y, 0.);
  vec3 c = mix(uHorizon, uMid, smoothstep(0., .30, y));
  c = mix(c, uZenith, smoothstep(.12, .85, y));
  float s = max(dot(d, uSkySun), 0.);
  float az = max(dot(normalize(d.xz + 1e-5), normalize(uSkySun.xz + 1e-5)), 0.);
  c += uGlow * gl * (pow(s, 5.) * .30 + pow(s, 28.) * .42 + pow(az, 3.) * exp(-y * 7.) * .26 * (1. - smoothstep(.3, .75, uSkySun.y)));
  return c;
}
vec3 skyGradient(vec3 d){ return skyBase(d, uGlowI); }
vec3 aerial(vec3 col, vec3 wp, vec3 cam){
  vec3 v = wp - cam; float dist = length(v);
  float f = 1. - exp(-pow(dist * uFogDensity, 1.25) * exp(-max(wp.y - 1., 0.) * .035));
  vec3 d = normalize(vec3(v.x, max(v.y, 0.) + dist * .035, v.z));
  return mix(col, mix(skyBase(d, uGlowI * .6), uMid, .30), clamp(f, 0., 1.));
}
`;

const FRAG = /* glsl */`
uniform sampler2D uNoise; uniform float uTime, uCloud, uEnv; varying vec3 vDir;
${SKY_GLSL}
float cloudD(vec2 p, float lod){   // explicit LOD: it runs in a branch and a loop
  vec2 w = textureLod(uNoise, p * .11 + 3.1, lod - 3.2).ba - .5;
  float a = textureLod(uNoise, p * .23 + w * .10 + uTime * .0011, lod - 2.1).a;
  float b = textureLod(uNoise, p * .71 - w * .16 + uTime * .0019, lod - .5).a;
  float cover = mix(.60, .40, uCloud);
  return smoothstep(cover, cover + .25, a * .74 + b * .26);
}
// explicit LOD: the azimuth seam would otherwise pick the smallest mip along one column
float n1(float x, float r){ return textureLod(uNoise, vec2(x, r), 0.).a; }
float n3(float x, float r){ return textureLod(uNoise, vec2(x, r), 2.5).a; }
void main(){
  vec3 d = normalize(vDir);
  vec3 sky = skyGradient(d);
  float s = max(dot(d, uSkySun), 0.);
  float alt = max(d.y, 0.);
  // clouds on a gently curved shell so they compress toward the horizon without smearing
  float t = 1. / (alt + .16);
  vec2 cp = d.xz * t + vec2(uTime * .0035, uTime * .0012);
  vec2 cw = fwidth(cp);
  float cl = log2(max(max(cw.x, cw.y), 1e-5) * float(textureSize(uNoise, 0).x));
  float den = cloudD(cp, cl);
  float fade = smoothstep(.035, .22, alt);
  if (den * fade > .003) {
    vec2 ls = normalize(uSkySun.xz + 1e-4) * .10;
    float th = 0.;
    for (int i = 1; i <= 4; i++) th += cloudD(cp + ls * float(i), cl);
    float trans = exp(-th * .62), powder = 1. - exp(-den * 3.2);
    vec3 lit = uSkySunColor * .30 + uHorizon * .52;
    vec3 shade = mix(uMid, uZenith, .25) * .74 + uGlow * .06;
    vec3 cc = mix(shade, lit, clamp(trans * (.45 + .55 * powder), 0., 1.));
    cc += uSkySunColor * pow(s, 9.) * (1. - den) * .55;
    float a = den * fade * mix(.86, .96, uCloud);
    sky = mix(sky, mix(cc, sky, (1. - fade) * .6), a);
  }
  if (uEnv < .5) {
    float disc = smoothstep(.99955, .99985, s);
    float occl = 1. - den * fade * .75;
    sky += uSkySunColor * (disc * 9. + pow(s, 900.) * 1.6 + pow(s, 120.) * .20) * occl;
  }
  // distant ridges: snowy peaks, wooded hills, tree line
  float az = atan(d.z, d.x) / 6.2831853;
  float e = d.y;
  vec3 haze = skyGradient(normalize(vec3(d.x, .03, d.z)));
  float sunSide = dot(normalize(d.xz), normalize(uSkySun.xz));
  float aa = fwidth(e) + 1e-5;
  {
    float h = .020 + .125 * pow(n1(az * 2., .13), 1.35) + .030 * n1(az * 7., .31) + .010 * n1(az * 24., .77);
    float m = smoothstep(-aa, aa, h - e);
        float g1 = textureLod(uNoise, vec2(az * 9. + e * 1.3, e * .8 + .2), 1.).a - textureLod(uNoise, vec2(az * 9. + e * 1.3 + .012, e * .8 + .215), 1.).a;
    float face = smoothstep(-.05, .06, g1 * (uSkySun.x > 0. ? 1. : -1.));
    vec3 snowC = mix(uZenith * .55 + uMid * .32, uSkySunColor * .21 + uHorizon * .34, face * .8);
    float rock = smoothstep(.52, .62, textureLod(uNoise, vec2(az * 9., (e - h) * 2.4), 1.).a) * .35;
    snowC = mix(snowC, uZenith * .32 + uMid * .1, rock);
    sky = mix(sky, mix(snowC, haze, .56 + .34 * smoothstep(h, 0., e)), m);
  }
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float h = mix(.050, .020, fi * .5) + mix(.052, .020, fi * .5) * n1(az * (3. + fi * 2.) + fi * .37, .53 + fi * .11);
    float f = az * (420. + 260. * fi), id = floor(f), fr = fract(f) - .5;
    float r = fract(sin(id * 12.9898 + fi * 7.) * 43758.5453);
    float px = fwidth(f);
    float spike = (1. - abs(fr) * 2.) * (.35 + .65 * r) * mix(.0030, .0052, fi * .5) * (.4 + 1.2 * n1(az * 31., .9));
    h += mix(spike, .0016, smoothstep(.35, 1.1, px));
    float m = smoothstep(-aa, aa, h - e);
    vec3 wood = mix(uZenith * .20 + vec3(.012, .035, .045), uSkySunColor * .05 + uMid * .16, .35 + .3 * n3(az * 60., .2 + fi * .3));
    wood += vec3(.10, .105, .14) * smoothstep(.45, .8, n3(az * 90. + e * 40., .4)) * uMid * 2.;
    float hz = mix(.78, .50, fi * .5) + .10 * max(sunSide, 0.);
    sky = mix(sky, mix(wood, haze, clamp(hz + .25 * smoothstep(h, 0., e), 0., 1.)), m);
  }
  gl_FragColor = vec4(sky, 1.);
}
`;

export function createSky(scene: THREE.Scene, uTime: { value: number }) {
  const uniforms = { ...skyUniforms, uNoise: { value: detailTextures().soft }, uTime, uCloud: { value: 0.2 }, uEnv: { value: 0 } };
  const vert = (far: boolean) => /* glsl */`varying vec3 vDir;
    void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = ${far ? 'p.xyww' : 'p'}; ${far ? 'gl_Position.z *= .999999;' : ''} }`;
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: vert(true), fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false });
  const geo = new THREE.SphereGeometry(1, 48, 32);
  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false; dome.renderOrder = 900; dome.name = 'sky';   // after opaque: only uncovered pixels are shaded
  scene.add(dome);

  // environment: same sky plus a snow floor, no sun disc (the sun is the directional light)
  const envScene = new THREE.Scene();
  const envMat = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uEnv: { value: 1 } }, vertexShader: vert(false), fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false });
  const envDome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), envMat); envDome.frustumCulled = false;
  const floorMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(49, 48), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.2;
  envScene.add(envDome, floor);

  return {
    dome,
    update(day: DayState, l: LightState) {
      const s = skyUniforms;
      s.uZenith.value.copy(l.zenith); s.uMid.value.copy(l.mid); s.uHorizon.value.copy(l.horizon);
      s.uGlow.value.copy(l.glow); s.uGlowI.value = l.glowI; s.uSkySun.value.set(day.sunDir.x, day.sunDir.y, day.sunDir.z);
      s.uSkySunColor.value.copy(l.sunColor).multiplyScalar(l.sunIntensity); s.uFogDensity.value = l.fogDensity;
      uniforms.uCloud.value = Math.min(1, day.config.cloud + day.config.snowfall * 1.2);
    },
    envScene,
    /** Snow floor radiance seen by reflections */
    setFloor(l: LightState) { floorMat.color.copy(l.bounce).multiplyScalar(0.55); },
  };
}
export type Sky = ReturnType<typeof createSky>;

/** The few PMREMGenerator internals the sliced refresh drives. */
interface PmremParts {
  _sourceTarget: THREE.WebGLCubeRenderTarget; _ggxMaterial: THREE.ShaderMaterial; _integrationMaterial: THREE.ShaderMaterial;
  _renderCube(target: THREE.WebGLCubeRenderTarget, lod: number, material: THREE.ShaderMaterial): void;
}
const GGX_SAMPLES = 256, INTEGRATED = 3;   // as in PMREMGenerator

/**
 * Image-based light. A whole PMREM bake is one long frame, and a new texture makes three re-key every lit material, so
 * after the first bake one target is refreshed in place: a sky face per frame, then a blur level per frame.
 */
export function createEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sky: Sky) {
  const pmrem = new THREE.PMREMGenerator(renderer), parts = pmrem as unknown as PmremParts;
  let rt: THREE.WebGLCubeRenderTarget | null = null, cams: THREE.CubeCamera | null = null, hour = -99, cfg = '', step = -1;

  const face = (i: number) => {
    const src = parts._sourceTarget, cam = cams!.children[i] as THREE.PerspectiveCamera;
    src.texture.generateMipmaps = i === 5;
    renderer.setRenderTarget(src, i); renderer.render(sky.envScene, cam);
    src.texture.generateMipmaps = true;
    renderer.setRenderTarget(rt!, i, 0); renderer.render(sky.envScene, cam);
  };
  const blur = (lod: number) => {
    const top = rt!.texture.mipmaps!.length - 1, size = rt!.width, rough = 1 - Math.sqrt(1 - lod / top);
    const exact = lod > top - INTEGRATED, m = exact ? parts._integrationMaterial : parts._ggxMaterial;
    m.uniforms.envMap.value = parts._sourceTarget.texture; m.uniforms.roughness.value = rough;
    if (!exact) m.uniforms.lodBias.value = Math.log2(size) + 0.5 * Math.log2(6 / (GGX_SAMPLES * rough ** 4)) + 0.5;
    parts._renderCube(rt!, lod, m);
  };
  const bake = () => {
    rt?.dispose(); rt = pmrem.fromScene(sky.envScene, 0, 0.1, 100) as unknown as THREE.WebGLCubeRenderTarget;
    if (!cams) { cams = new THREE.CubeCamera(0.1, 100, rt); cams.coordinateSystem = renderer.coordinateSystem; cams.updateCoordinateSystem(); cams.updateMatrixWorld(true); }
    scene.environment = rt.texture;
  };
  return {
    update(day: DayState, l: LightState) {
      const jump = cfg !== day.config.id || Math.abs(day.hour - hour) > 1.5;
      if (step < 0 && !jump && Math.abs(day.hour - hour) < 0.04) return;
      const was = renderer.getRenderTarget();
      sky.setFloor(l);
      if (jump) { bake(); step = -1; hour = day.hour; cfg = day.config.id; } else {
        if (step < 0) { step = 0; hour = day.hour; }
        if (step < 6) face(step); else blur(step - 5);
        if (++step - 5 >= rt!.texture.mipmaps!.length) step = -1;
      }
      renderer.setRenderTarget(was);
    },
  };
}
