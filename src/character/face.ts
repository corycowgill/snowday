/** Expression, blinks and eye darts. */
import * as THREE from 'three';
import { C, clamp, damp, mix, sstep, type Pose } from './channels';
import type { MorphName, Rig } from './rig';

const DIRECT: [MorphName, number][] = [['open', C.open], ['smile', C.smile], ['grimace', C.grimace], ['sad', C.sad], ['puff', C.puff], ['ooh', C.ooh], ['browUp', C.browUp], ['browDown', C.browDown], ['browSad', C.browSad]];

export class Face {
  private cur = new Float32Array(DIRECT.length); private lids = [0, 0, 0]; private next = 1.4; private blinkT = 9; private twice = false; private gx = 0; private gy = 0; private tx = 0; private ty = 0; private dart = 0; private pupil = 0.4;
  constructor(private rig: Rig) {}
  /** gaze: where the look-at target sits relative to the head, or null */
  update(dt: number, p: Pose, gaze: { yaw: number; pitch: number } | null, exhale: number, tired: number, headTurn: number) {
    const { rig } = this, k = damp(13, dt);
    for (let i = 0; i < DIRECT.length; i++) {
      let v = p[DIRECT[i][1]]; const n = DIRECT[i][0]; if (n === 'ooh') v += exhale * tired * 0.55; if (n === 'open') v += tired * (0.18 + 0.1 * exhale); if (n === 'browSad') v += tired * 0.35;
      this.cur[i] += (clamp(v) - this.cur[i]) * k;
    }
    // shapes that share a mouth take turns instead of adding up
    const c = this.cur, busy = Math.max(c[2], c[4], c[5]), smile = c[1] * (1 - 0.85 * Math.max(c[3], busy * 0.9)), open = c[0] * (1 - 0.6 * c[2]) * (1 - 0.7 * c[4]);
    rig.setMorph('open', open); rig.setMorph('smile', smile); rig.setMorph('grimace', c[2] * (1 - 0.5 * c[4])); rig.setMorph('sad', c[3]); rig.setMorph('puff', c[4]); rig.setMorph('ooh', c[5] * (1 - c[2])); rig.setMorph('browUp', c[6] * (1 - 0.5 * c[7])); rig.setMorph('browDown', c[7]); rig.setMorph('browSad', c[8]);
    // ── gaze: quick darts, then hold
    this.dart -= dt; const gx = gaze ? gaze.yaw : p[C.gazeX], gy = gaze ? gaze.pitch : p[C.gazeY];
    if (this.dart <= 0 || Math.hypot(gx - this.tx, gy - this.ty) > 0.22) { if (Math.hypot(gx - this.tx, gy - this.ty) > 0.4 && this.blinkT > 0.5 && Math.random() < 0.35) this.blinkT = 0; this.tx = gx + (Math.random() - 0.5) * 0.06; this.ty = gy + (Math.random() - 0.5) * 0.04; this.dart = 0.5 + Math.random() * 0.9; }
    const e = damp(38, dt); this.gx += (clamp(this.tx + headTurn, -0.52, 0.52) - this.gx) * e; this.gy += (clamp(this.ty, -0.42, 0.34) - this.gy) * e;
    rig.bones.eye_L.rotation.set(-this.gy, this.gx + 0.035, 0, 'YXZ'); rig.bones.eye_R.rotation.set(-this.gy, this.gx - 0.035, 0, 'YXZ');
    // ── lids
    this.next -= dt; this.blinkT += dt; if (this.next <= 0) { this.blinkT = 0; this.twice = !this.twice && Math.random() < 0.18; this.next = this.twice ? 0.24 : 1.6 + Math.random() * 3.4; }
    const b = this.blinkT < 0.07 ? sstep(0, 0.07, this.blinkT) : this.blinkT < 0.10 ? 1 : 1 - sstep(0.10, 0.23, this.blinkT);
    const shut = clamp(Math.max(b, p[C.close] + tired * 0.18, clamp(-this.gy * 0.55))); this.lids[0] = b > 0 ? shut : mix(this.lids[0], shut, damp(16, dt)); const s = this.lids[0];
    this.lids[1] += (clamp(p[C.squint]) * (1 - s) - this.lids[1]) * k; this.lids[2] += (clamp(p[C.eyeWide] + this.gy * 0.8) * (1 - s) - this.lids[2]) * k;
    rig.setMorph('blinkA', s < 0.5 ? s * 2 : 2 - s * 2); rig.setMorph('blinkB', s < 0.5 ? 0 : s * 2 - 1); rig.setMorph('squint', this.lids[1]); rig.setMorph('wide', this.lids[2]); rig.setMorph('lidsad', c[8] * 0.8 * (1 - s));
    this.pupil += (0.40 + 0.10 * p[C.eyeWide] + 0.05 * c[1] - 0.06 * c[2] - this.pupil) * damp(5, dt); rig.eye.uPupil.value = this.pupil; rig.eye.uLid.value = s * 0.8 - this.lids[2] * 0.2;
  }
}

const QUAD = new THREE.PlaneGeometry(1, 1), MAXP = 28;
/** Frosty breath: a handful of soft, slowly swelling puffs. */
export class Breath {
  readonly mesh: THREE.Mesh; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private vel = new Float32Array(MAXP * 3); private age = new Float32Array(MAXP).fill(9); private life = new Float32Array(MAXP).fill(1); private size = new Float32Array(MAXP); private i = 0; private acc = 0;
  constructor(sun: { value: THREE.Color }, sky: { value: THREE.Color }) {
    const g = new THREE.InstancedBufferGeometry(); g.index = QUAD.index; g.setAttribute('position', QUAD.attributes.position); g.setAttribute('uv', QUAD.attributes.uv); g.instanceCount = MAXP;
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 2), 2); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aPos', this.a); g.setAttribute('aFade', this.b);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uSun: sun, uSky: sky },
      vertexShader: /* glsl */ `attribute vec4 aPos; attribute vec2 aFade; varying vec2 vUv; varying vec2 vF; void main(){ vUv = uv*2.-1.; vF = aFade; float c = cos(aFade.y), s = sin(aFade.y); vec4 mv = viewMatrix * vec4(aPos.xyz, 1.); mv.xy += mat2(c,s,-s,c) * position.xy * aPos.w; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; varying vec2 vF; uniform vec3 uSun; uniform vec3 uSky;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9,78.2)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
        void main(){ float r = length(vUv), w = n(vUv*1.7 + vF.y*7.)*.6 + n(vUv*3.9 - vF.y*3.)*.4; float a = smoothstep(1., .05, r + (w-.5)*.75) * vF.x; if (a < .003) discard;
          vec3 s = uSun / max(1e-3, max(uSun.r, max(uSun.g, uSun.b))), k = uSky / max(1e-3, max(uSky.r, max(uSky.g, uSky.b))); gl_FragColor = vec4(mix(k, s, .55) * .92, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'kid_breath';
  }
  emit(dt: number, rate: number, p: THREE.Vector3, dir: THREE.Vector3, power: number, vx: number, vz: number) {
    this.acc = rate > 0 ? this.acc + rate * dt : 0;
    while (this.acc >= 1) {
      this.acc -= 1; const i = this.i = (this.i + 1) % MAXP, j = () => (Math.random() - 0.5) * 0.12; this.a.setXYZW(i, p.x, p.y, p.z, 0.01); this.age[i] = 0; this.life[i] = 0.9 + Math.random() * 0.7; this.size[i] = 0.10 + 0.09 * power + Math.random() * 0.05; this.b.setXY(i, 0, Math.random() * 6.28);
      const s = 0.30 + 0.35 * power + Math.random() * 0.12; this.vel[i * 3] = dir.x * s + vx * 0.85 + j(); this.vel[i * 3 + 1] = dir.y * s + j() * 0.5; this.vel[i * 3 + 2] = dir.z * s + vz * 0.85 + j();
    }
  }
  update(dt: number) {
    const a = this.a.array as Float32Array, b = this.b.array as Float32Array, v = this.vel, k = Math.exp(-3.2 * dt); let live = false;
    for (let i = 0; i < MAXP; i++) {
      if (this.age[i] > this.life[i]) { b[i * 2] = 0; a[i * 4 + 3] = 0; continue; }
      live = true; this.age[i] += dt; const u = Math.min(1, this.age[i] / this.life[i]); v[i * 3] *= k; v[i * 3 + 1] = v[i * 3 + 1] * k + 0.16 * dt; v[i * 3 + 2] *= k;
      a[i * 4] += v[i * 3] * dt; a[i * 4 + 1] += v[i * 3 + 1] * dt; a[i * 4 + 2] += v[i * 3 + 2] * dt; a[i * 4 + 3] = this.size[i] * (0.35 + 1.25 * Math.sqrt(u)); b[i * 2] = 0.25 * sstep(0, 0.28, u) * (1 - u) * (1 - u); b[i * 2 + 1] += dt * 0.35 * (i % 2 ? 1 : -1);
    }
    this.mesh.visible = live; if (live) { this.a.needsUpdate = true; this.b.needsUpdate = true; }
  }
}
