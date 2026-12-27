import * as THREE from 'three';
import type { SimApi, V3 } from '../core/contracts';
import { groundHeight } from '../core/terrain';
import { clearance, freeArm } from './cameraCollide';
import { clamp, damp, lerp, set3, v3, wobble, wrapPi } from './util';

/** What a mode wants. The rig smooths, blends between modes, avoids walls and shakes. */
export interface Shot { target: V3; yaw: number; pitch: number; dist: number; fov: number; collide: boolean; rate: number }
const none = () => false;

export class CameraRig {
  readonly shot: Shot = { target: v3(0, 1, 0), yaw: Math.PI, pitch: 0.2, dist: 4, fov: 50, collide: true, rate: 9 };
  /** live orbit angles, forward = (sin yaw, cos yaw) */
  yaw = Math.PI; pitch = 0.24;
  shakeOn = true;
  readonly forward = new THREE.Vector3(0, 0, -1);
  private tgt = v3(0, 1, 0); private dist = 4; private arm = 4; private fov = 50; private smYaw = Math.PI; private smPitch = 0.2;
  private trauma = 0; private side = 0.22;
  /** yaw + swing: what the player actually sees as forward, so steering and aiming use this one */
  view = Math.PI; private swing = 0; private time = 0; private idle = 0; private kick = 0;
  private from = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 50 }; private blend = 1; private blendT = 1;
  private m = new THREE.Matrix4(); private e = new THREE.Euler(); private q = new THREE.Quaternion();
  private p = new THREE.Vector3(); private l = new THREE.Vector3();
  skip: (ball: number) => boolean = none;

  constructor(readonly cam: THREE.PerspectiveCamera) {}
  /** Ease from the current view into whatever the next frames ask for. */
  cut(seconds: number) {
    this.from.p.copy(this.cam.position); this.from.q.copy(this.cam.quaternion); this.from.fov = this.cam.fov;
    this.blend = seconds > 0 ? 0 : 1; this.blendT = Math.max(0.01, seconds);
    this.snap = true;
  }
  private snap = true;
  shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount); }
  /** small fov punch when something lands */
  punch(a: number) { this.kick = Math.max(this.kick, a); }

  /** Player steering. autoYaw: where the camera should drift when the player leaves it alone (gamepad comfort). */
  steer(lx: number, ly: number, dt: number, autoYaw: number | null, autoPitch: number | null, scale = 1) {
    this.yaw = wrapPi(this.yaw - lx * scale);
    this.pitch = clamp(this.pitch + ly * scale, -0.42, 1.25);
    this.idle = Math.abs(lx) + Math.abs(ly) > 0.0005 ? 0 : this.idle + dt;
    const k = clamp((this.idle - 0.7) * 1.2);
    if (autoYaw !== null) this.yaw = wrapPi(this.yaw + wrapPi(autoYaw - this.yaw) * damp(1.5 * k, dt));
    if (autoPitch !== null) this.pitch += (autoPitch - this.pitch) * damp(1.2 * k, dt);
  }

  /** Third person: kid, plus an optional ball in the hands and a stack to frame. */
  follow(kid: V3, vel: V3, ball: { pos: V3; radius: number; carried: boolean } | null,
    stack: { x: number; z: number; y0: number; top: number } | null, weight = 1, shoulder = 0.22, swing = 0, dt = 1 / 60) {
    const s = this.shot, r = ball?.radius ?? 0;
    let tx = kid.x + vel.x * 0.28, ty = kid.y + 1.02, tz = kid.z + vel.z * 0.28, dist = 3.5, fov = 52;
    if (ball) {
      const k = clamp(0.25 + r * 0.6, 0, 0.62);
      tx = lerp(tx, ball.pos.x, k); tz = lerp(tz, ball.pos.z, k); ty += r * 0.45;
      dist += r * 3.4; fov += clamp(r * 7, 0, 7);
    }
    if (stack) {
      const mid = lerp(stack.y0, stack.top, 0.62);
      tx = lerp(tx, stack.x, 0.66 * weight); tz = lerp(tz, stack.z, 0.66 * weight); ty = lerp(ty, mid + r * 0.5, 0.7 * weight);
      dist = lerp(dist, Math.max(3.1, 2.1 + (stack.top - stack.y0) * 1.25 + r * 2), weight);
    }
    // over the shoulder, so the kid does not stand in front of the work
    this.side += (shoulder - this.side) * damp(3, dt); this.swing += (swing - this.swing) * damp(2.6, dt); this.view = wrapPi(this.yaw + this.swing);
    tx -= Math.cos(this.view) * this.side; tz += Math.sin(this.view) * this.side;
    // looking up from the ground pulls in, looking down backs off
    dist *= lerp(0.8, 1.18, clamp((this.pitch + 0.4) / 1.5));
    set3(s.target, tx, ty, tz); s.yaw = this.view; s.pitch = this.pitch; s.dist = dist; s.fov = fov; s.collide = true; s.rate = stack ? 5 : 9;
  }

  update(dt: number, sim: SimApi) {
    this.time += dt;
    const s = this.shot, first = this.snap; this.snap = false;
    const k = first ? 1 : damp(s.rate, dt), kd = first ? 1 : damp(4.5, dt), ka = first ? 1 : damp(26, dt);
    this.tgt.x += (s.target.x - this.tgt.x) * k; this.tgt.z += (s.target.z - this.tgt.z) * k;
    this.tgt.y += (s.target.y - this.tgt.y) * (first ? 1 : damp(s.rate * 0.7, dt));
    this.dist += (s.dist - this.dist) * kd; this.fov += (s.fov - this.fov) * kd;
    this.smYaw = wrapPi(this.smYaw + wrapPi(s.yaw - this.smYaw) * ka); this.smPitch += (s.pitch - this.smPitch) * ka;
    const cp = Math.cos(this.smPitch), dx = -Math.sin(this.smYaw) * cp, dy = Math.sin(this.smPitch), dz = -Math.cos(this.smYaw) * cp;
    const t = this.tgt;
    let arm = this.dist;
    if (s.collide) {
      const free = freeArm(sim, t.x, t.y, t.z, dx, dy, dz, this.dist, 0.24, this.skip);
      // in at once, out gently
      this.arm = free < this.arm || first ? lerp(this.arm, free, first ? 1 : damp(30, dt)) : this.arm + (free - this.arm) * damp(3, dt);
      arm = Math.min(this.arm, free + 0.12);
    } else this.arm = arm;
    this.p.set(t.x + dx * arm, t.y + dy * arm, t.z + dz * arm);
    const floor = groundHeight(this.p.x, this.p.z) + (Math.abs(this.p.x) < 23 && Math.abs(this.p.z) < 23 ? sim.field.sample(this.p.x, this.p.z).depth : 0.3) + 0.2;
    if (this.p.y < floor) this.p.y = floor;
    this.l.set(t.x, t.y, t.z);
    if (this.p.distanceToSquared(this.l) < 1e-4) this.p.y += 0.1;
    this.m.lookAt(this.p, this.l, this.cam.up); this.q.setFromRotationMatrix(this.m);
    let fov = this.fov + this.kick; this.kick *= 1 - damp(7, dt);
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendT);
      const b = this.blend, e = b * b * b * (b * (b * 6 - 15) + 10);
      this.p.lerpVectors(this.from.p, this.p, e); this.q.slerpQuaternions(this.from.q, this.q, e); fov = lerp(this.from.fov, fov, e);
      const c = clearance(sim, this.p.x, this.p.y, this.p.z, none); // a blend may cut a corner through a ball
      if (c < 0.2) this.p.y += 0.2 - c;
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.1);
    if (this.shakeOn && this.trauma > 0) {
      const a = this.trauma * this.trauma, w = this.time * 9;
      this.p.y += 0.07 * a * wobble(w, 4);
      this.q.multiply(new THREE.Quaternion().setFromEuler(this.e.set(0.045 * a * wobble(w, 1), 0.045 * a * wobble(w, 2), 0.06 * a * wobble(w, 3))));
    }
    const c = this.cam;
    c.position.copy(this.p); c.quaternion.copy(this.q);
    if (Math.abs(c.fov - fov) > 0.001) { c.fov = fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
    this.forward.set(0, 0, -1).applyQuaternion(c.quaternion);
  }
  /** Distance at which a subject of this height and width fits the view. */
  fit(height: number, width: number, fov: number, fill: number) {
    const t = Math.tan((fov * Math.PI) / 360);
    return Math.max(height / (2 * t * fill), width / (2 * t * this.cam.aspect * fill));
  }
  /** Which yaw near `prefer` has the clearest view of a point from this far. */
  bestYaw(sim: SimApi, target: V3, dist: number, pitch: number, prefer: number, skip: (b: number) => boolean) {
    let best = prefer, score = -1e9;
    for (let i = -6; i <= 6; i++) {
      const y = prefer + (i * Math.PI) / 9, cp = Math.cos(pitch);
      const free = freeArm(sim, target.x, target.y, target.z, -Math.sin(y) * cp, Math.sin(pitch), -Math.cos(y) * cp, dist, 0.3, skip);
      const v = (free / dist) * 3 - Math.abs(i) * 0.16;
      if (v > score) { score = v; best = y; }
    }
    return wrapPi(best);
  }
}
