/** Wet slabs: creep down a ball, let go at the overhang, slap onto the ground. */
import * as THREE from 'three';
import type { V3 } from '@/core/contracts';
import type { BallView } from './ballView';
import type { Effects } from './effects';
import type { Lumps } from './lumps';
import { CRUMB, SPLASH, type Particles } from './particles';

const rnd = Math.random, sr = () => Math.random() * 2 - 1;
const UP = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), q = new THREE.Quaternion();
interface Slab {
  on: boolean; fly: boolean; ball: number; az: number; th: number; vth: number; size: number; seed: number; t: number; wet: number;
  p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion;
}

export class Slabs {
  private list: Slab[] = Array.from({ length: 10 }, () => ({
    on: false, fly: false, ball: 0, az: 0, th: 0, vth: 0, size: 0, seed: 0, t: 0, wet: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(),
  }));
  constructor(private fx: Effects, private p: Particles, private views: Map<number, BallView>) {}

  start(ball: number, pos: V3) {
    const v = this.views.get(ball), s = this.list.find((e) => !e.on); if (!v || !s) return;
    n.set(pos.x - v.center.x, pos.y - v.center.y, pos.z - v.center.z).normalize();
    s.on = true; s.fly = false; s.ball = ball; s.t = 0; s.vth = 0.05; s.seed = rnd();
    s.az = Math.atan2(n.z, n.x); s.th = Math.acos(Math.max(-1, Math.min(1, n.y)));
    s.size = v.radius * (0.26 + rnd() * 0.12); s.wet = 0.6 + 0.4 * v.glaze;
    v.kick(0.5);
  }
  update(dt: number, lumps: Lumps) {
    for (const s of this.list) {
      if (!s.on) continue;
      s.t += dt;
      if (!s.fly) {
        const v = this.views.get(s.ball); if (!v) { s.on = false; continue; }
        s.vth += dt * (0.25 + 3.4 * Math.sin(s.th) * Math.min(1, s.t * 0.7) - s.vth * 1.1); s.th += s.vth * dt;
        const st = Math.sin(s.th); n.set(Math.cos(s.az) * st, Math.cos(s.th), Math.sin(s.az) * st);
        s.p.copy(v.center).addScaledVector(n, v.reach(n.x, n.y, n.z) + s.size * 0.06); s.q.setFromUnitVectors(UP, n);
        if (rnd() < dt * 26) this.p.crumb(CRUMB, s.p.x + sr() * s.size * 0.5, s.p.y, s.p.z + sr() * s.size * 0.5, n.x * 0.3 + sr() * 0.2, 0.1, n.z * 0.3 + sr() * 0.2, 1.1, 0.004 + rnd() * 0.008, this.fx.floor(s.p.x, s.p.z));
        if (s.th > 1.85) { s.fly = true; s.v.set(n.x * 0.35, -Math.abs(s.vth * v.radius), n.z * 0.35); }
      } else {
        s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.q.premultiply(q.setFromAxisAngle(n.set(-Math.sin(s.az), 0, Math.cos(s.az)), dt * 3));
        const f = this.fx.floor(s.p.x, s.p.z);
        if (s.p.y < f + 0.03) { this.slap(s, f); continue; }
      }
      const z = s.size * Math.min(1, s.t * 3);
      lumps.add(s.p, s.q, z, z * 0.3, z * 1.15, s.seed, s.wet, 0.3);
    }
  }
  private slap(s: Slab, f: number) {
    s.on = false; this.fx.splat(s.p.x, s.p.z, s.size * 1.25);
    this.fx.crumble({ x: s.p.x, y: f + 0.04, z: s.p.z }, 1.2);
    for (let i = 0; i < 12; i++) {
      const a = rnd() * 6.283, k = 0.5 + rnd();
      this.p.crumb(SPLASH, s.p.x, f + 0.02, s.p.z, Math.cos(a) * k, 0.6 + rnd() * 1.2, Math.sin(a) * k, 0.6, 0.002 + rnd() * 0.003, f);
    }
  }
}
