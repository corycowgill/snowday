/** Loose things: pom-pom, hood, scarf tails, hat ties. World-space spring tips, so inertia, wind and turns come for free. */
import * as THREE from 'three';
import type { Body } from './body';
import type { Rig } from './rig';
import { clamp } from './channels';

interface Opt { hz: number; zeta: number; grav: number; drag: number; max: number; /** keep the tip outside the body: +1 = never behind its rest plane in chest space, -1 = never in front */ wall?: 1 | -1 }
const t = new THREE.Vector3(), d = new THREE.Vector3(), base = new THREE.Vector3(), rest = new THREE.Vector3(), q = new THREE.Quaternion(), qi = new THREE.Quaternion(), air = new THREE.Vector3();

class Tip {
  private p = new THREE.Vector3(); private v = new THREE.Vector3(); readonly Q = new THREE.Quaternion(); readonly P = new THREE.Vector3(); private hot = true; private dir: THREE.Vector3; private len: number;
  constructor(private bone: THREE.Bone, private off: THREE.Vector3, vec: THREE.Vector3, private o: Opt) { this.len = vec.length(); this.dir = vec.clone().normalize(); }
  kill() { this.hot = true; }
  /** parent world rotation / position (yawed, not scaled) */
  update(h: number, steps: number, pq: THREE.Quaternion, pp: THREE.Vector3, time: number, wind: number, chestQ: THREE.Quaternion) {
    const { o, p, v } = this; base.copy(this.off).applyQuaternion(pq).add(pp); this.P.copy(base); rest.copy(this.dir).applyQuaternion(pq);
    if (this.hot) { p.copy(base).addScaledVector(rest, this.len); v.set(0, 0, 0); this.hot = false; }
    const w = 2 * Math.PI * o.hz, k = w * w, c = 2 * o.zeta * w;
    for (let s = 0; s < steps; s++) {
      t.copy(base).addScaledVector(rest, this.len).sub(p); air.set(Math.sin(time * 1.7 + base.x) * 0.5 + 0.35, 0.1 * Math.sin(time * 2.9), Math.cos(time * 1.3 + base.z) * 0.4).multiplyScalar(wind).sub(v);
      v.addScaledVector(t, k * h); v.y -= o.grav * h; v.addScaledVector(air, o.drag * (0.4 + 0.25 * Math.min(6, air.length())) * h); v.multiplyScalar(1 / (1 + c * h)); p.addScaledVector(v, h);
      d.subVectors(p, base); const l = d.length() || 1; d.multiplyScalar(1 / l); p.copy(base).addScaledVector(d, this.len);
      const vr = v.dot(d); if (vr > 0) v.addScaledVector(d, -vr);
    }
    const a = Math.acos(clamp(d.dot(rest), -1, 1)); if (a > o.max) { d.lerp(rest, 1 - o.max / a).normalize(); p.copy(base).addScaledVector(d, this.len); v.multiplyScalar(0.9); }
    if (o.wall) { qi.copy(chestQ).invert(); const z = t.copy(d).applyQuaternion(qi).z, z0 = this.wz ??= this.dir.z, lim = o.wall > 0 ? z0 - 0.12 : z0 + 0.12; if (o.wall > 0 ? z < lim : z > lim) { t.z = lim; d.copy(t.normalize()).applyQuaternion(chestQ); p.copy(base).addScaledVector(d, this.len); v.multiplyScalar(0.92); } }
    t.copy(d).applyQuaternion(qi.copy(pq).invert()); this.bone.quaternion.copy(q.setFromUnitVectors(this.dir, t)); this.Q.copy(pq).multiply(q);
  }
  private wz: number | undefined;
}

export class Secondary {
  private pom: Tip; private hood: Tip; private chains: { head: boolean; tips: Tip[] }[]; private hq = new THREE.Quaternion(); private hp = new THREE.Vector3(); private cq = new THREE.Quaternion(); private cp = new THREE.Vector3(); private last = new THREE.Vector3(); private lastHead = new THREE.Vector3(); private yq = new THREE.Quaternion();
  constructor(rig: Rig) {
    const tip = (n: string, vec: [number, number, number], o: Opt) => new Tip(rig.bones[n], rig.off[n], new THREE.Vector3(...vec), o), to = (n: string, c: string, o: Opt) => new Tip(rig.bones[n], rig.off[n], rig.off[c].clone(), o);
    this.pom = tip('pom', [0, 0.055, -0.004], { hz: 3.6, zeta: 0.16, grav: 4, drag: 1, max: 0.75 }); this.hood = tip('hood', [0, -0.055, -0.045], { hz: 3.2, zeta: 0.3, grav: 0, drag: 1.2, max: 0.35, wall: -1 });
    const S = (hz: number, w: 1 | -1): Opt => ({ hz, zeta: 0.22, grav: 5, drag: 1.5, max: 1.15, wall: w });
    this.chains = [
      { head: false, tips: [to('scarfF1', 'scarfF2', { ...S(3.4, 1), max: 0.7 }), to('scarfF2', 'scarfF3', S(2.4, 1)), tip('scarfF3', [0.004, -0.06, 0.003], S(1.9, 1))] },
      { head: false, tips: [to('scarfB1', 'scarfB2', { ...S(3.2, -1), max: 0.8 }), to('scarfB2', 'scarfB3', S(2.0, -1)), tip('scarfB3', [-0.004, -0.075, 0], S(1.6, -1))] },
      { head: true, tips: [to('tie_L', 'tie2_L', { hz: 2.6, zeta: 0.15, grav: 6, drag: 1.6, max: 1.1 }), tip('tie2_L', [0, -0.06, 0], { hz: 2.2, zeta: 0.15, grav: 6, drag: 1.6, max: 1.2 })] },
      { head: true, tips: [to('tie_R', 'tie2_R', { hz: 2.6, zeta: 0.15, grav: 6, drag: 1.6, max: 1.1 }), tip('tie2_R', [0, -0.06, 0], { hz: 2.2, zeta: 0.15, grav: 6, drag: 1.6, max: 1.2 })] },
    ];
  }
  reset() { this.pom.kill(); this.hood.kill(); for (const c of this.chains) for (const i of c.tips) i.kill(); }
  update(dt: number, body: Body, root: THREE.Vector3, yaw: number, time: number, wind: number) {
    this.yq.setFromAxisAngle(UP, yaw); this.hq.copy(this.yq).multiply(body.headQ); this.hp.copy(body.headP).applyQuaternion(this.yq).add(root); this.cq.copy(this.yq).multiply(body.chestQ); this.cp.copy(body.chestP).applyQuaternion(this.yq).add(root);
    const steps = dt > 0.012 ? Math.min(4, Math.ceil(dt * 120)) : 1, h = Math.min(dt, 0.034) / steps;
    this.pom.update(h, steps, this.hq, this.hp, time, wind, this.cq); this.hood.update(h, steps, this.cq, this.cp, time, wind, this.cq);
    for (const c of this.chains) { let pq = c.head ? this.hq : this.cq, pp = c.head ? this.hp : this.cp; for (const i of c.tips) { i.update(h, steps, pq, pp, time, wind, this.cq); pq = i.Q; pp = i.P; } }
  }
}
const UP = new THREE.Vector3(0, 1, 0);
