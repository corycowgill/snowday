/** Falling snow and floating ice motes. All motion lives in the vertex shader; flakes wrap in a box around the camera. */
import * as THREE from 'three';
import type { DayState } from '@/core/day';
import type { LightState } from './palette';

const tmp = new THREE.Color();
const VERT = /* glsl */`
attribute vec3 aSeed; uniform vec3 uBox, uVel, uCam; uniform float uTime, uSize, uPx, uMote; varying float vA; varying float vSoft; varying float vSpin;
void main(){
  vec3 s = aSeed; float r = fract(s.x * 71.7 + s.y * 13.1);
  vec3 p = s * uBox + uVel * uTime * (.7 + .6 * r);
  p.xz += vec2(sin(uTime * (.6 + r) + s.y * 40.), cos(uTime * (.5 + .8 * r) + s.x * 40.)) * mix(.22, .35, uMote);
  p = mod(p - uCam + uBox * .5, uBox) - uBox * .5;
  vec3 w = p + uCam;
  vec4 mv = viewMatrix * vec4(w, 1.);
  float d = -mv.z, size = uSize * (.55 + .9 * r * r);
  vec3 e = abs(p) / (uBox * .5);
  vA = (1. - smoothstep(.75, 1., max(e.x, max(e.y, e.z)))) * smoothstep(.25, .9, d);
  vSoft = smoothstep(2.2, .5, d);
  float px = size * uPx / max(d, .1), want = max(px, mix(1.6, 3.5, uMote));
  vA *= min(1., (px * px) / (want * want)) * mix(1., .35, vSoft);
  vSpin = uTime * (1.2 + 2. * r) + r * 40.;
  if (uMote > .5) vA *= pow(max(0., sin(uTime * (1.1 + 2.3 * r) + s.z * 90.)), 14.);
  gl_Position = projectionMatrix * mv; gl_PointSize = min(want, 90.);
}`;
const FRAG = /* glsl */`
uniform vec3 uCol; uniform float uAlpha, uMote; varying float vA, vSoft, vSpin;
void main(){
  vec2 q = gl_PointCoord * 2. - 1.; float c = cos(vSpin), s = sin(vSpin); q = mat2(c, s, -s, c) * q; q.x *= 1.15 + .35 * sin(vSpin * .7) * (1. - vSoft);
  float d = length(q), a = smoothstep(1., mix(.35, .75, vSoft), d);
  if (uMote > .5) a = exp(-d * d * 7.);
  gl_FragColor = vec4(uCol, a * vA * uAlpha); if (gl_FragColor.a < .004) discard;
}`;

export function createWeather(scene: THREE.Scene, uTime: { value: number }) {
  const make = (n: number, box: [number, number, number], vel: [number, number, number], size: number, mote: number) => {
    const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3);
    let s = 99 + n; for (let i = 0; i < a.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; a[i] = (s >>> 0) / 4294967296; }
    g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(a, 3));
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: false, blending: mote ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uBox: { value: new THREE.Vector3(...box) }, uVel: { value: new THREE.Vector3(...vel) }, uCam: { value: new THREE.Vector3() }, uTime, uSize: { value: size }, uPx: { value: 1000 }, uMote: { value: mote }, uCol: { value: new THREE.Color() }, uAlpha: { value: 1 } },
    });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 950 + mote; scene.add(p);
    return { p, m, n };
  };
  const flakes = make(9000, [26, 14, 26], [0.45, -1.15, 0.2], 0.026, 0), motes = make(420, [14, 5, 14], [0.12, -0.05, 0.06], 0.03, 1);
  let scale = 1;
  return {
    setQuality(k: number) { scale = k; },
    update(day: DayState, l: LightState, cam: THREE.PerspectiveCamera, heightPx: number) {
      const px = heightPx / (2 * Math.tan((cam.fov * Math.PI) / 360));
      for (const s of [flakes, motes]) { s.m.uniforms.uCam.value.copy(cam.position); s.m.uniforms.uPx.value = px; }
      const fall = day.config.snowfall * (1 - 0.7 * Math.max(0, day.thaw - 0.2));
      flakes.p.visible = fall > 0.01; flakes.p.geometry.setDrawRange(0, Math.floor(flakes.n * Math.min(1, fall * 1.6) * scale));
      flakes.m.uniforms.uCol.value.copy(l.sky).multiplyScalar(0.55).add(tmp.copy(l.sunColor).multiplyScalar(l.sunIntensity * 0.16)); flakes.m.uniforms.uAlpha.value = 0.9;
      const cold = (1 - day.thaw) * l.lowSun;
      motes.p.visible = cold > 0.05 && scale > 0.3; motes.m.uniforms.uCol.value.copy(l.sunColor).multiplyScalar(l.sunIntensity * 0.9); motes.m.uniforms.uAlpha.value = cold;
    },
  };
}
