/** Turns a pose plus feet and ball into bone rotations. All maths in character space (origin at the feet, +Z forward). */
import * as THREE from 'three';
import { C, clamp, damp, mix, type Pose } from './channels';
import type { Foot, Gait } from './gait';
import type { Rig } from './rig';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const m4 = new THREE.Matrix4(), b1 = V(), b2 = V(), b3 = V(), qa = Q(), qb = Q(), qc = Q(), va = V(), vb = V(), vc = V(), vd = V(), ve = V();

/** Rotation whose first axis is d and whose second lies toward f. */
function frame(d: THREE.Vector3, f: THREE.Vector3, out: THREE.Quaternion) {
  b1.copy(d).normalize(); b2.copy(f).addScaledVector(b1, -f.dot(b1)).normalize(); b3.crossVectors(b1, b2); return out.setFromRotationMatrix(m4.makeBasis(b1, b2, b3));
}
const euler = (q: THREE.Quaternion, pitch: number, yaw: number, roll: number) => q.setFromAxisAngle(Y, yaw).multiply(qa.setFromAxisAngle(X, pitch)).multiply(qb.setFromAxisAngle(Z, roll));
/** Law of cosines; pulls the target in when it is out of reach. */
function twoBone(s: THREE.Vector3, t: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, elbow: THREE.Vector3) {
  va.subVectors(t, s); let d = va.length(); const mx = (l1 + l2) * 0.9985, mn = Math.abs(l1 - l2) + 0.035;
  if (d < 1e-5) { va.set(0, -1, 0); d = 1e-5; } else va.multiplyScalar(1 / d);
  const dd = clamp(d, mn, mx); if (dd !== d) t.copy(s).addScaledVector(va, dd);
  const a = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  vb.copy(pole).addScaledVector(va, -pole.dot(va)); if (vb.lengthSq() < 1e-8) vb.set(0, 0, 1).addScaledVector(va, -va.z); vb.normalize();
  elbow.copy(s).addScaledVector(va, a).addScaledVector(vb, h); return vb;
}
const twist = (q: THREE.Quaternion, ax: THREE.Vector3) => { let a = 2 * Math.atan2(q.x * ax.x + q.y * ax.y + q.z * ax.z, q.w); if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a; };

class Arm {
  readonly S = V(); readonly E = V(); readonly W = V(); readonly qHand = Q();
  readonly l1: number; readonly l2: number; readonly axis: THREE.Vector3; private r1 = Q(); private rh = Q(); private offUp: THREE.Vector3; readonly palm: THREE.Vector3;
  readonly n = V(); readonly tgt = V(); readonly qTgt = Q(); private d = V(); private f = V(); private fk = V(); private qU = Q(); private qF = Q(); private b;
  constructor(rig: Rig, readonly side: 1 | -1) {
    const s = side > 0 ? 'L' : 'R', r = rig.rest, b = rig.bones; this.b = { clav: b['clav_' + s], arm: b['arm_' + s], tw: b['armTw_' + s], fore: b['fore_' + s], ftw: b['foreTw_' + s], hand: b['hand_' + s], mitt: b['mitt_' + s], thumb: b['thumb_' + s] };
    this.axis = r['fore_' + s].clone().sub(r['arm_' + s]); this.l1 = this.axis.length(); this.axis.normalize(); this.l2 = r['hand_' + s].distanceTo(r['fore_' + s]); this.offUp = rig.off['arm_' + s];
    frame(this.axis, Z, this.r1).invert(); this.palm = V().crossVectors(this.axis, Z).multiplyScalar(side); frame(this.axis, this.palm, this.rh).invert();
  }
  shoulder(p: Pose, chestP: THREE.Vector3, chestQ: THREE.Quaternion, clavOff: THREE.Vector3) {
    const L = this.side > 0, raise = p[L ? C.swingL : C.swingR], up = p[L ? C.shrugL : C.shrugR] + 0.026 * clamp((raise - 1.2) / 1.2) * (1 - p[L ? C.ikL : C.ikR]), pr = p[L ? C.protL : C.protR];
    qc.setFromAxisAngle(Y, (-this.side * pr) / 0.085).multiply(qa.setFromAxisAngle(Z, (this.side * up) / 0.085)); this.b.clav.quaternion.copy(qc);
    this.qU.copy(chestQ).multiply(qc); this.S.copy(this.offUp).applyQuaternion(this.qU).add(va.copy(clavOff).applyQuaternion(chestQ)).add(chestP); return this.qU;
  }
  /** Where the wrist must go so the palm lies on the ball at outward normal n. */
  aim(ball: THREE.Vector3, r: number, off: number, fingerUp: number) {
    const n = this.n, s = this.side; vc.set(s * mix(-0.35, 0.16, fingerUp), mix(-0.05, 1, fingerUp), mix(1, 0.12, fingerUp)).addScaledVector(n, -vc.dot(n)); if (vc.lengthSq() < 1e-4) vc.set(0, 0, 1); vc.normalize();
    vd.copy(n).negate(); frame(vc, vd, this.qTgt).multiply(this.rh); this.tgt.copy(ball).addScaledVector(n, r + 0.0195 + off).addScaledVector(vc, -0.040);
  }
  solve(p: Pose, chestQ: THREE.Quaternion, clavQ: THREE.Quaternion, ik: number, r: number) {
    const L = this.side > 0, s = this.side, sw = p[L ? C.swingL : C.swingR], ou = p[L ? C.outL : C.outR], tw = p[L ? C.twistL : C.twistR], el = clamp(p[L ? C.elbowL : C.elbowR], 0.06, 2.35), { d, f, S, E, W } = this;
    d.set(s * Math.sin(ou), -Math.cos(ou) * Math.cos(sw), Math.cos(ou) * Math.sin(sw)); f.set(0, Math.sin(sw), Math.cos(sw)); va.crossVectors(d, f).multiplyScalar(s); f.multiplyScalar(Math.cos(tw)).addScaledVector(va, Math.sin(tw)).addScaledVector(d, 0);
    d.applyQuaternion(chestQ); f.applyQuaternion(chestQ); E.copy(S).addScaledVector(d, this.l1); vc.copy(d).multiplyScalar(Math.cos(el)).addScaledVector(f, Math.sin(el)); W.copy(E).addScaledVector(vc, this.l2);
    this.fk.copy(E).sub(S).addScaledVector(vc.copy(W).sub(S).normalize(), -vc.dot(d) * this.l1);                 // elbow direction off the shoulder-wrist line
    if (ik > 0.001) {
      W.lerp(this.tgt, ik); vd.set(s * 0.72, -0.62, -0.42).applyQuaternion(chestQ); vd.multiplyScalar(ik).addScaledVector(this.fk.normalize(), 1 - ik);
      const pole = twoBone(S, W, this.l1, this.l2, vd, E); d.subVectors(E, S).normalize(); f.copy(pole).negate();
    }
    const qU = this.qU, qF = this.qF; vc.subVectors(W, E).normalize(); const up = f.addScaledVector(d, -f.dot(d)).normalize(); frame(d, up, qU).multiply(this.r1);
    ve.copy(up).multiplyScalar(Math.max(0.05, vc.dot(d))).addScaledVector(d, -vc.dot(up)); frame(vc, ve, qF).multiply(this.r1);
    this.b.arm.quaternion.copy(clavQ).invert().multiply(qU); this.b.tw.quaternion.setFromAxisAngle(this.axis, -0.55 * twist(this.b.arm.quaternion, this.axis));
    this.b.fore.quaternion.copy(qU).invert().multiply(qF);
    const h = this.qHand.copy(qF).multiply(qc.setFromAxisAngle(this.axis, -s * p[L ? C.rollL : C.rollR])).multiply(qc.setFromAxisAngle(Z, -s * p[L ? C.bendL : C.bendR]));
    if (ik > 0.001) h.slerp(this.qTgt, ik);
    this.b.hand.quaternion.copy(qF).invert().multiply(h); this.b.ftw.quaternion.setFromAxisAngle(this.axis, 0.5 * twist(this.b.hand.quaternion, this.axis));
    const curl = mix(p[L ? C.curlL : C.curlR], clamp(0.062 / r, 0, 0.55) + (L ? p[C.curlL] : p[C.curlR]) * 0.0, ik); this.b.mitt.quaternion.setFromAxisAngle(Z, -s * curl); this.b.thumb.quaternion.setFromAxisAngle(this.axis, -s * (0.15 + 0.35 * curl)).multiply(qc.setFromAxisAngle(Z, -s * 0.35 * curl));
  }
}

class Leg {
  readonly H = V(); readonly A = V(); private K = V(); readonly l1: number; readonly l2: number; private r1 = Q(); private r2 = Q(); private b; private off: THREE.Vector3; private rel: THREE.Vector3;
  readonly qFoot = Q(); private qT = Q(); private qS = Q(); toe = 0;
  constructor(rig: Rig, readonly side: 1 | -1) {
    const s = side > 0 ? 'L' : 'R', r = rig.rest, b = rig.bones; this.b = { th: b['thigh_' + s], sh: b['shin_' + s], ft: b['foot_' + s], toe: b['toe_' + s] }; this.off = rig.off['thigh_' + s];
    const a = r['shin_' + s].clone().sub(r['thigh_' + s]), c = r['foot_' + s].clone().sub(r['shin_' + s]); this.l1 = a.length(); this.l2 = c.length(); const bk = new THREE.Vector3(0, 0, -1);
    frame(a, bk, this.r1).invert(); frame(c, bk, this.r2).invert(); this.rel = r['foot_' + s].clone().sub(new THREE.Vector3(r['toe_' + s].x, 0, 0.055));
  }
  /** Ankle from the world-locked ball of the foot; heel pivots when the toes are up. */
  place(f: Foot, p: Pose, root: THREE.Vector3, yaw: number) {
    const L = this.side > 0, dx = f.x - root.x, dz = f.z - root.z, c = Math.cos(yaw), s = Math.sin(yaw), jump = p[C.jump], pitch = f.pitch + p[L ? C.footPL : C.footPR];
    this.A.set(dx * c - dz * s + p[L ? C.footXL : C.footXR], f.y - root.y + p[L ? C.footYL : C.footYR] + jump, dx * s + dz * c + p[L ? C.footZL : C.footZR]);
    const st = f.swing ? 1 - f.s * 0.999 : 1; this.qFoot.setFromAxisAngle(Y, f.yaw - yaw).multiply(qa.setFromAxisAngle(X, f.gp * st)).multiply(qa.setFromAxisAngle(Z, f.gr * st));
    vb.copy(this.rel); if (pitch < 0) { vb.z += 0.112; vb.applyAxisAngle(X, pitch); vb.z -= 0.112; } else vb.applyAxisAngle(X, pitch);
    this.A.add(vb.applyQuaternion(this.qFoot)); this.qFoot.multiply(qa.setFromAxisAngle(X, pitch)); this.toe = f.toe - Math.max(0, p[L ? C.footPL : C.footPR]) * 0.95;
  }
  hip(hp: THREE.Vector3, hq: THREE.Quaternion) { return this.H.copy(this.off).applyQuaternion(hq).add(hp); }
  /** How far the pelvis must sink for this foot to stay planted. */
  need() { const dx = this.H.x - this.A.x, dz = this.H.z - this.A.z, L = (this.l1 + this.l2) * 0.994; return this.H.y - this.A.y - Math.sqrt(Math.max(0.01, L * L - dx * dx - dz * dz)); }
  solve(hq: THREE.Quaternion, knee: number, yaw: number) {
    const s = this.side; vd.set(s * (0.10 + knee) + yaw * 0.5, 0.1, 1); const pole = twoBone(this.H, this.A, this.l1, this.l2, vd, this.K); vc.copy(pole).negate();
    vd.subVectors(this.K, this.H); frame(vd, vc, this.qT).multiply(this.r1); vd.subVectors(this.A, this.K); frame(vd, vc, this.qS).multiply(this.r2);
    this.b.th.quaternion.copy(hq).invert().multiply(this.qT); this.b.sh.quaternion.copy(this.qT).invert().multiply(this.qS); this.b.ft.quaternion.copy(this.qS).invert().multiply(this.qFoot); this.b.toe.quaternion.setFromAxisAngle(X, this.toe);
  }
}

export interface Grip { on: boolean; pos: THREE.Vector3; r: number; look: THREE.Vector3 | null; ride: number }

export class Body {
  readonly hipP = V(); readonly hipQ = Q(); readonly chestP = V(); readonly chestQ = Q(); readonly headP = V(); readonly headQ = Q(); readonly neckQ = Q();
  readonly armL: Arm; readonly armR: Arm; private arms: Arm[]; private legL: Leg; private legR: Leg; private drop = 0; private reach = V(); private s1 = Q(); private sp = V(); private lean = 0;
  lookYaw = 0; lookPitch = 0;
  constructor(private rig: Rig) { this.armL = new Arm(rig, 1); this.armR = new Arm(rig, -1); this.arms = [this.armL, this.armR]; this.legL = new Leg(rig, 1); this.legR = new Leg(rig, -1); }

  private torso(p: Pose, hy: number) {
    const o = this.rig.off, k = this.reach; this.hipP.copy(o.hips); this.hipP.x += p[C.hipX]; this.hipP.y += p[C.hipY] + p[C.jump] + hy + k.y; this.hipP.z += p[C.hipZ] + k.z;
    euler(this.hipQ, p[C.hipPitch] + this.lean * 0.45, p[C.hipYaw], p[C.hipRoll]); euler(this.s1, (p[C.spPitch] + this.lean * 0.55) / 3, p[C.spYaw] / 3, p[C.spRoll] / 3);
    this.chestQ.copy(this.hipQ); this.sp.copy(this.hipP);
    for (const n of SPINE) { this.sp.add(va.copy(o[n]).applyQuaternion(this.chestQ)); this.chestQ.multiply(this.s1); } this.chestP.copy(this.sp);
  }
  private contact(a: Arm, p: Pose, g: Grip) {
    const L = a.side > 0, lat = p[L ? C.azL : C.azR], el = p[L ? C.elL : C.elR], up = p[C.fingerUp], n = a.n, s = a.side;
    if (g.look) { // slap where the game says, a mitten either side of it
      n.subVectors(g.look, g.pos).normalize(); va.set(0, 1, 0).cross(n); if (va.lengthSq() < 1e-3) va.set(1, 0, 0); va.normalize(); if (va.x < 0) va.negate(); n.addScaledVector(va, (s * lat * 0.75) / g.r).normalize();
    } else {
      const th = Math.asin(clamp(lat / g.r, 0, 0.93)), e = clamp(el + up * Math.asin(clamp((0.545 - g.pos.y) / g.r, -0.25, 0.74)) + (L ? 1 : -1) * 0 + this.rideOf(g, s), -1.1, 1.15); n.set(s * Math.sin(th) * Math.cos(e), Math.sin(e), -Math.cos(th) * Math.cos(e));
    }
  }
  /** Palms ride the rolling surface upward, then hop back down, one after the other. */
  private rideOf(g: Grip, s: number) { if (!g.ride) return 0; const u = (((g.ride + (s > 0 ? 0 : 0.5)) % 1) + 1) % 1; return Math.min(0.42, 0.14 / g.r) * ((u < 0.72 ? u / 0.72 : 1 - (u - 0.72) / 0.28) - 0.5); }
  private rideOff(g: Grip, s: number) { if (!g.ride) return 0; const u = (((g.ride + (s > 0 ? 0 : 0.5)) % 1) + 1) % 1; return u < 0.72 ? 0 : 0.028 * Math.sin(((u - 0.72) / 0.28) * Math.PI); }

  update(dt: number, p: Pose, gait: Gait, root: THREE.Vector3, yaw: number, g: Grip, stab: number) {
    const { rig, armL, armR, legL, legR, reach } = this, B = rig.bones, o = rig.off, ikL = g.on ? clamp(p[C.ikL]) : 0, ikR = g.on ? clamp(p[C.ikR]) : 0, ik = Math.max(ikL, ikR);
    legL.place(gait.L, p, root, yaw); legR.place(gait.R, p, root, yaw);
    // ── body reaches for the ball: bend and shuffle the pelvis until both palms can touch
    const relax = 1 - damp(ik > 0.5 ? 3 : 9, dt); reach.multiplyScalar(relax); this.lean *= relax;
    for (let it = 0; it < 4; it++) {
      this.torso(p, -this.drop); if (ik < 0.02) { armL.shoulder(p, this.chestP, this.chestQ, o.clav_L); armR.shoulder(p, this.chestP, this.chestQ, o.clav_R); break; }
      let ez = 0, ey = 0;
      for (const a of this.arms) {
        a.shoulder(p, this.chestP, this.chestQ, a.side > 0 ? o.clav_L : o.clav_R); this.contact(a, p, g); a.aim(g.pos, g.r, (a.side > 0 ? p[C.offL] : p[C.offR]) + this.rideOff(g, a.side), p[C.fingerUp]);
        va.subVectors(a.tgt, a.S); const d = va.length(), mx = (a.l1 + a.l2) * 0.955, mn = (a.l1 + a.l2) * mix(0.46, 0.74, p[C.fingerUp]); if (d > mx) { ez += va.z * (1 - mx / d) * 0.5; ey += va.y * (1 - mx / d) * 0.5; } else if (d < mn) ez += Math.sign(va.z || 1) * (d - mn) * 0.35;
      }
      if (it === 3 || Math.abs(ez) + Math.abs(ey) < 1e-4) break;
      const w = ik * 0.85, lk = clamp((0.74 - g.pos.y) / 0.25); reach.z = clamp(reach.z + ez * mix(0.8, 0.42, lk) * w, -0.09, 0.13); reach.y = clamp(reach.y + Math.min(0, ey) * 0.42 * w, -0.15, 0); this.lean = clamp(this.lean + (ez * 1.9 - ey * 1.5) * w * lk, -0.12, 0.95);
    }
    // ── anything still out of reach slides along the ball toward the shoulder, so palms never float
    if (ik > 0.02) for (const a of this.arms) {
      const mx = (a.l1 + a.l2) * 0.993; if (a.tgt.distanceTo(a.S) <= mx) continue; ve.copy(a.n); const off = (a.side > 0 ? p[C.offL] : p[C.offR]) + this.rideOff(g, a.side); let lo = 0, hi = 1;
      const dir = this.sp.subVectors(a.S, g.pos).normalize(), n0x = ve.x, n0y = ve.y, n0z = ve.z;
      for (let i = 0; i < 7; i++) { const u = (lo + hi) / 2; a.n.set(mix(n0x, dir.x, u), mix(n0y, dir.y, u), mix(n0z, dir.z, u)).normalize(); a.aim(g.pos, g.r, off, p[C.fingerUp]); if (a.tgt.distanceTo(a.S) > mx) lo = u; else hi = u; }
      a.n.set(mix(n0x, dir.x, hi), mix(n0y, dir.y, hi), mix(n0z, dir.z, hi)).normalize(); a.aim(g.pos, g.r, off, p[C.fingerUp]);
    }
    // ── pelvis height that keeps stance feet planted
    legL.hip(this.hipP, this.hipQ); legR.hip(this.hipP, this.hipQ);
    const nL = legL.need() * (gait.L.swing ? 0.25 : 1), nR = legR.need() * (gait.R.swing ? 0.25 : 1), need = Math.max(0, this.drop + Math.max(nL, nR)); this.drop += (need - this.drop) * damp(need > this.drop ? 45 : 14, dt); this.drop = Math.min(this.drop, 0.16);
    const kn = p[C.knee] + Math.max(0, -reach.y) * 3; legL.solve(this.hipQ, kn, clamp(gait.L.yaw - yaw, -0.6, 0.6)); legR.solve(this.hipQ, kn, clamp(gait.R.yaw - yaw, -0.6, 0.6));
    B.hips.position.copy(this.hipP); B.hips.quaternion.copy(this.hipQ); B.spine1.quaternion.copy(this.s1); B.spine2.quaternion.copy(this.s1); B.chest.quaternion.copy(this.s1);
    // ── head: steadier than the body, plus look-at
    const tp = p[C.hipPitch] + p[C.spPitch] + this.lean, ty = p[C.hipYaw] + p[C.spYaw], tr = p[C.hipRoll] + p[C.spRoll];
    const hp = clamp(p[C.hdPitch] - tp * stab + this.lookPitch, -0.95, 0.8), hy = clamp(p[C.hdYaw] - ty * 0.75 + this.lookYaw, -1.25, 1.25), hr = p[C.hdRoll] - tr * 0.55;
    euler(B.neck.quaternion, hp * 0.4, hy * 0.35, hr * 0.4); euler(B.head.quaternion, hp * 0.6, hy * 0.65, hr * 0.6);
    this.neckQ.copy(this.chestQ).multiply(B.neck.quaternion); this.headP.copy(o.neck).applyQuaternion(this.chestQ).add(this.chestP).add(va.copy(o.head).applyQuaternion(this.neckQ)); this.headQ.copy(this.neckQ).multiply(B.head.quaternion);
    // ── arms
    let cq = armL.shoulder(p, this.chestP, this.chestQ, o.clav_L); armL.solve(p, this.chestQ, qClav.copy(cq), ikL, g.r); cq = armR.shoulder(p, this.chestP, this.chestQ, o.clav_R); armR.solve(p, this.chestQ, qClav.copy(cq), ikR, g.r);
  }
}
const SPINE = ['spine1', 'spine2', 'chest'] as const, qClav = Q();
