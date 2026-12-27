/**
 * Crisp boot prints: a ring of a few hundred prints drawn into one small height map that follows the focus.
 * The sim field only knows 9 cm cells, so it carries the trodden dip and this layer carries sole, heel, lugs and rim.
 * R: height offset in metres (negative = pressed), G: how much of the texel is trodden sole.
 */
import * as THREE from 'three';
import type { SnowField, V3 } from '@/core/contracts';
import type { DayState } from '@/core/day';
import { FIELD_CELL, FIELD_RES } from '@/core/terrain';

const MAX = 320, SIZE = 2048, SPAN = 14, STEP = 2, CHECKS = 12;
const HALF = SPAN / 2;

export const printUniforms = {
  uPrintTex: { value: null as THREE.Texture | null },
  /** xy window centre, z 1 / span, w 1 when any print exists */
  uPrintWin: { value: new THREE.Vector4(0, 0, 1 / SPAN, 0) },
};

/** printAt(p, lod): height offset and sole mask, faded at the window edge. */
export const PRINT_GLSL = /* glsl */`
uniform sampler2D uPrintTex; uniform vec4 uPrintWin;
vec2 printAt(vec2 p, float lod){ return textureLod(uPrintTex, (p - uPrintWin.xy) * uPrintWin.z + .5, lod).rg; }
`;

const VERT = /* glsl */`
attribute vec4 aPose; attribute vec3 aForm; uniform vec2 uCentre;
varying vec2 vP; varying vec3 vForm;
void main(){
  vec2 q = position.xy * vec2(.105, .185); float c = cos(aPose.z), s = sin(aPose.z);
  vP = vec2(q.x * aForm.y, q.y); vForm = vec3(aForm.x, aPose.w, aForm.z);
  vec2 w = aPose.xy + q.x * vec2(c, -s) + q.y * vec2(s, c);
  gl_Position = vec4((w - uCentre) / ${HALF.toFixed(1)}, 0., 1.);
  if (aPose.w <= 0.) gl_Position = vec4(2., 2., 2., 1.);
}`;
const FRAG = /* glsl */`
varying vec2 vP; varying vec3 vForm;   // depth, strength, seed
float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
// sole outline of a left boot, x outward: ball and heel lobes joined by a waist
float sole(vec2 p){
  float bow = .008 * (1. - p.y * p.y / .012);
  float hw = p.y > 0. ? mix(.034, .049, smoothstep(-.01, .05, p.y)) : mix(.034, .040, smoothstep(.01, -.06, p.y));
  float tip = p.y > .055 ? length(vec2((p.x - bow * .4) / hw, (p.y - .055) / .058)) : p.y < -.072 ? length(vec2(p.x / hw, (p.y + .072) / .036)) : abs(p.x - bow * .4) / hw;
  return (tip - 1.) * hw;              // about metres, negative inside
}
void main(){
  float n = vn(vP * 90. + vForm.z * 37.), n2 = vn(vP * 230. + vForm.z * 11.);
  float d = sole(vP) + (n - .5) * .007;
  float in0 = smoothstep(.004, -.004, d), deep = clamp(vForm.x / .14, .25, 1.);
  // lugs: chevrons under the ball, bars under the heel, a smooth waist between
  float wx = vP.y > 0. ? abs(vP.x) * .75 : 0.;
  float bar = smoothstep(.22, .42, abs(fract((vP.y + wx) / .027) - .5) * 2.) * smoothstep(-.004, -.011, d);
  float heel = smoothstep(-.030, -.040, vP.y), ball = smoothstep(-.012, .0, vP.y);
  float lug = bar * max(heel, ball) * step(.0035, abs(vP.x) + ball);
  float press = -(.013 + .017 * deep) - .006 * heel * deep + (1. - lug) * .0075 * in0 + (n2 - .5) * .002;
  // snow squeezed up around the edge, lumpy, stronger behind the toe-off
  float rim = smoothstep(.0, .010, d) * smoothstep(.044, .012, d) * (.35 + .95 * n) * (.7 + .5 * smoothstep(.05, -.11, vP.y));
  float h = mix(rim * (.006 + .010 * deep), press, in0);
  float a = max(in0, smoothstep(.046, .014, d)) * vForm.y;
  gl_FragColor = vec4(h * a, in0 * a, 0., a);
}`;

export function createFootprints(renderer: THREE.WebGLRenderer) {
  const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  printUniforms.uPrintTex.value = rt.texture;
  const pose = new Float32Array(MAX * 4), form = new Float32Array(MAX * 3), ref = new Float32Array(MAX).fill(-1), age = new Float32Array(MAX), cell = new Int32Array(MAX);
  const geo = new THREE.InstancedBufferGeometry(); geo.instanceCount = 0;
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const aPose = new THREE.InstancedBufferAttribute(pose, 4), aForm = new THREE.InstancedBufferAttribute(form, 3);
  geo.setAttribute('aPose', aPose); geo.setAttribute('aForm', aForm);
  const centre = new THREE.Vector2(1e9, 0);
  // new prints replace what they cover instead of adding to it
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uCentre: { value: centre } }, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const quad = new THREE.Mesh(geo, mat); quad.frustumCulled = false;
  const scene = new THREE.Scene(), cam = new THREE.Camera(), clear = new THREE.Color(); scene.add(quad);
  let next = 0, count = 0, scan = 0, dirty = true, dayId = '', hour = 0;

  const wipe = () => { pose.fill(0); next = count = scan = 0; dirty = true; };
  return {
    stamp(x: number, z: number, yaw: number, foot: 'L' | 'R', depth: number) {
      if (!(depth > 0.02) || !Number.isFinite(x + z + yaw)) return;
      const i = next, k = i * 4, j = i * 3; next = (next + 1) % MAX; count = Math.max(count, i + 1);
      pose[k] = x; pose[k + 1] = z; pose[k + 2] = yaw; pose[k + 3] = 1;
      form[j] = depth; form[j + 1] = foot === 'L' ? 1 : -1; form[j + 2] = Math.random();
      ref[i] = -1; age[i] = 0;
      const cx = Math.floor((x + 24) / FIELD_CELL), cz = Math.floor((z + 24) / FIELD_CELL);
      cell[i] = cx < 0 || cz < 0 || cx >= FIELD_RES || cz >= FIELD_RES ? -1 : cz * FIELD_RES + cx;
      dirty = true;
    },
    wipe,
    update(dt: number, day: DayState, field: SnowField, focus: V3) {
      if (day.config.id !== dayId || day.hour < hour - 0.2) wipe();   // new day or restart
      dayId = day.config.id; hour = day.hour;
      for (let i = 0; i < count; i++) age[i] += dt;
      for (let n = Math.min(CHECKS, count); n > 0; n--) {
        const i = scan = (scan + 1) % count, k = i * 4 + 3;
        if (pose[k] <= 0 || cell[i] < 0 || age[i] < 0.7) continue;
        const now = field.depth[cell[i]];
        if (ref[i] < 0) { ref[i] = now; continue; }       // the boot's own dip has settled by now
        // rolled over, scooped, buried or melted: the print goes with its snow
        const keep = Math.min(1 - THREE.MathUtils.smoothstep(Math.abs(now - ref[i]), 0.03, 0.09), THREE.MathUtils.smoothstep(now, 0.01, 0.04));
        if (keep < pose[k] - 0.06 || (keep <= 0 && pose[k] > 0)) { pose[k] = keep; dirty = true; }
      }
      const cx = Math.round(focus.x / STEP) * STEP, cz = Math.round(focus.z / STEP) * STEP;
      if (cx !== centre.x || cz !== centre.y) { centre.set(cx, cz); dirty = true; }
      if (!dirty) return;
      dirty = false;
      printUniforms.uPrintWin.value.set(cx, cz, 1 / SPAN, count ? 1 : 0);
      // instances draw oldest first only until the ring wraps; overlapping prints that old are rare
      geo.instanceCount = count; aPose.needsUpdate = aForm.needsUpdate = true;
      const was = renderer.getRenderTarget(), a = renderer.getClearAlpha(), ac = renderer.autoClear; renderer.getClearColor(clear);
      renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(rt); renderer.autoClear = true;
      renderer.render(scene, cam);
      renderer.setRenderTarget(was); renderer.setClearColor(clear, a); renderer.autoClear = ac;
    },
  };
}
