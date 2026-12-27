/** Visual state of one ball: springs, melt memory, cracks, sockets; writes the shader uniforms. */
import * as THREE from 'three';
import type { Ball, RenderApi } from '@/core/contracts';
import { sampleSurface } from '@/core/ballSurface';
import { createBallMaterial, cubeSphere, MAX_SOCK, type BallUniforms } from './ballMaterial';
import { snowNoise } from './noise3d';
import { SurfaceTex } from './surfaceTex';

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const ease = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
/** mirrors shapeR in glslField.ts */
export function shapeR(y: number, squash: number, sag: number) {
  const b = (y + 0.5) / 0.34, t = Math.max(y, 0);
  return (1 + sag * (0.24 * Math.exp(-b * b) - 0.16 * t * t)) / Math.sqrt((1 - y * y) * squash + (y * y) / (squash * squash));
}
const q = new THREE.Quaternion(), qi = new THREE.Quaternion(), m4 = new THREE.Matrix4(), va = new THREE.Vector3();

export class BallView {
  readonly mesh: THREE.Mesh; readonly u: BallUniforms; readonly surf = new SurfaceTex();
  readonly center = new THREE.Vector3(); readonly quat = new THREE.Quaternion();
  radius: number; private vr = 0;
  squash = 1; private vs = 0;
  glaze = 0; sag = 0; fresh = 1; activity = 0; crack = 0; groundK = 0; groundY = 0; jointK = 0; slopeX = 0; slopeZ = 0; floorY = 0; settle = 0; pool = 0;
  private biggest: number; private lastR: number; private mats: THREE.Material[];
  private crackN = 0; readonly seed: number; sockets = 0; seen = 0; shiftY = 0;
  readonly rot = new THREE.Matrix3();
  constructor(r: RenderApi, public ball: Ball) {
    const { mat, depth, u } = createBallMaterial(r);
    this.u = u; this.mats = [mat, depth];
    this.mesh = new THREE.Mesh(cubeSphere(), mat);
    this.mesh.customDepthMaterial = depth;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;                       // displaced far beyond the unit geometry
    this.mesh.matrixAutoUpdate = false;
    this.radius = this.biggest = this.lastR = ball.radius;
    this.seed = (ball.id * 0.6180339) % 1;
    this.glaze = this.targetGlaze();
    this.crack = ball.crack;
    if (ball.state === 'free') { this.radius *= 0.55; this.squash = 0.8; }   // pops into being in the mittens
    u.uSurf0.value = this.surf.tex;
    r.scene.add(this.mesh);
  }
  targetGlaze() { const b = this.ball; return clamp01(Math.max(sstep(0.045, 0.15, b.wetness), sstep(0.05, 0.9, b.meltRate) * 0.6)); }
  kick(v: number) { this.vs -= v; }
  addCrack(p: THREE.Vector3Like, sev: number) {
    va.set(p.x - this.center.x, p.y - this.center.y, p.z - this.center.z).normalize().applyMatrix3(this.rot);
    const o = this.u.uCrackO.value;
    for (const e of o) if (e.w > 0 && e.x * va.x + e.y * va.y + e.z * va.z > 0.85) { e.w = Math.max(e.w, 0.4 + sev); return; }
    o[this.crackN++ % 3].set(va.x, va.y, va.z, 0.35 + sev * 0.6);
  }
  /** springs and melt memory. dropY = how far the balls beneath have sagged. */
  animate(dt: number, dropY: number) {
    const b = this.ball, h = Math.min(dt, 1 / 30);
    this.surf.update(b.surface, b.surfaceVersion, dt);
    this.vr += ((b.radius - this.radius) * 160 - this.vr * 17) * h; this.radius += this.vr * h;
    this.vs += ((1 - this.squash) * 260 - this.vs * 18) * h; this.squash = Math.min(1.22, Math.max(0.66, this.squash + this.vs * h));
    this.glaze = ease(this.glaze, this.targetGlaze(), 2.2, dt);
    this.activity = ease(this.activity, clamp01(b.meltRate), 3, dt);
    const grew = b.radius - this.lastR; this.lastR = b.radius;
    if (grew > 1e-5 && b.state === 'pushed') this.fresh = ease(this.fresh, 1, 3, dt);
    const still = b.state === 'stacked' || b.state === 'free';
    this.fresh = ease(this.fresh, Math.min(this.fresh, 1 - 0.8 * b.packing), 1.5, dt);
    if (this.biggest < b.radius || b.state === 'pushed') this.biggest = b.radius;
    const lost = 1 - b.radius / this.biggest;
    const sagT = still ? clamp01(lost * 2.6 + this.glaze * 0.22 + sstep(0.09, 0.19, b.wetness) * 0.35) : 0;
    this.sag = ease(this.sag, Math.max(sagT, still ? this.sag * 0.98 : 0), 1.2, dt);   // snow does not un-slump
    this.crack = ease(this.crack, b.crack, b.crack > this.crack ? 5 : 1.5, dt);
    const o = this.u.uCrackO.value;
    if (this.crack > 0.02 && o[0].w <= 0) o[0].set(Math.cos(this.seed * 40) * 0.8, 0.45, Math.sin(this.seed * 40) * 0.8, 0.01).normalize();
    for (const e of o) if (e.w > 0) e.w = ease(e.w, 0.25 + this.crack * 2.6, 1.6, dt);
    if (this.crack < 0.01) for (const e of o) e.w = 0;
    q.set(b.quat.x, b.quat.y, b.quat.z, b.quat.w); this.quat.copy(q);
    const bottom = this.radius * (shapeR(-1, this.squash, this.sag) - 1);
    const carried = b.state === 'carried';
    this.shiftY = carried ? 0 : dropY + bottom + (this.radius - b.radius);
    this.center.set(b.pos.x, b.pos.y + this.shiftY, b.pos.z);
    this.rot.setFromMatrix4(m4.makeRotationFromQuaternion(qi.copy(q).invert()));
    this.mesh.matrix.makeTranslation(this.center.x, this.center.y, this.center.z);
    this.mesh.matrixWorldNeedsUpdate = true;
    this.sockets = 0;
    return dropY + bottom + this.radius * (shapeR(1, this.squash, this.sag) - 1) + 2 * (this.radius - b.radius);
  }
  /** visual radius along a world direction, without relief */
  reach(x: number, y: number, z: number) {
    va.set(x, y, z).applyMatrix3(this.rot);
    return this.radius * sampleSurface(this.surf.shown, va.x, va.y, va.z) * shapeR(y, this.squash, this.sag);
  }
  /** the simulation's radius along a world direction */
  simReach(x: number, y: number, z: number) {
    va.set(x, y, z).applyMatrix3(this.rot);
    return this.ball.radius * sampleSurface(this.ball.surface, va.x, va.y, va.z);
  }
  /** height of the big relief at a world offset p (mirrors macroOne + flutes) */
  relief(px: number, py: number, pz: number, ny: number) {
    const n = snowNoise(), sd = this.seed, b = this.ball, pk = b.packing, s = 1 - 0.75 * this.glaze;
    va.set(px, py, pz).applyMatrix3(this.rot);
    const a = n.sample(0, va.x * 1.25 + sd, va.y * 1.25 + sd, va.z * 1.25 + sd), d = sd * 1.7;
    const c = n.sample(0, va.x * 3.6 + d, va.y * 3.6 + d, va.z * 3.6 + d), g = n.sample(1, va.x * 0.62 + sd, va.y * 0.62 + sd, va.z * 0.62 + sd);
    let h = (a - 0.5) * 0.02 * (1 - 0.55 * pk) * s + (c - 0.5) * 0.0075 * (1 - 0.8 * pk + 0.7 * this.powder()) * s - (g - 0.5) * 0.011 * pk * s * (1 - 0.6 * this.fresh);
    if (this.sag > 0.01) {
      const X = px + this.center.x, Y = py + this.center.y, Z = pz + this.center.z;
      const f = n.sample(0, X * 1.9 + 0.31, Y * 0.3 + 0.31, Z * 1.9 + 0.31), e = n.sample(0, X * 4.37 + 0.7, Y * 0.69 + 0.7, Z * 4.37 + 0.7);
      h += (f - 0.5 + (e - 0.5) * 0.4) * 0.034 * Math.min(1, this.sag) * sstep(0.95, 0.35, Math.abs(ny));
    }
    return h;
  }
  powder() { return 1 - sstep(0.008, 0.026, this.ball.wetness); }
  addSocket(wx: number, wy: number, wz: number, r: number, lip: number, depth: number, dark: number) {
    if (this.sockets >= MAX_SOCK) return;
    const i = this.sockets++;
    this.u.uSock.value[i].set(wx - this.center.x, wy - this.center.y, wz - this.center.z, r);
    this.u.uSockP.value[i].set(lip, depth, dark, 0);
  }
  writeSelf(i: number, u: BallUniforms, rel: THREE.Vector3) {
    const b = this.ball;
    u.uCen.value[i].set(this.center.x - rel.x, this.center.y - rel.y, this.center.z - rel.z, this.radius);
    u.uShp.value[i].set(this.squash, this.sag, 0, 0);
    u.uRot.value[i].copy(this.rot);
    u.uMat.value[i].set(b.packing, this.powder(), this.glaze, b.dirt);
    u.uMat2.value[i].set(this.fresh, this.activity, this.seed, 1 - b.integrity);
    (i === 0 ? u.uSurf0 : i === 1 ? u.uSurf1 : u.uSurf2).value = this.surf.tex;
  }
  finish(below: BallView | null, kBelow: number, above: BallView | null, kAbove: number, hi: number) {
    const u = this.u;
    this.writeSelf(0, u, this.center);
    u.uOrigin.value.copy(this.center);
    u.uGround.value.set(this.groundY - this.center.y, this.groundK, this.slopeX, this.slopeZ);
    u.uCrack.value = this.crack; u.uSockN.value = this.sockets; u.uHi.value = hi;
    this.link(1, below, kBelow); this.link(2, above, kAbove);
  }
  private link(i: 1 | 2, o: BallView | null, k: number) {
    const u = this.u;
    u.uK.value[i] = o ? k : 0;
    if (!o) { (i === 1 ? u.uSurf1 : u.uSurf2).value = this.surf.tex; return; }
    o.writeSelf(i, u, this.center);
    let nx = o.center.x - this.center.x, ny = o.center.y - this.center.y, nz = o.center.z - this.center.z;
    const D = Math.hypot(nx, ny, nz) || 1; nx /= D; ny /= D; nz /= D;
    const a = this.reach(nx, ny, nz), b = o.reach(-nx, -ny, -nz);
    u.uPlane.value[i].set(nx, ny, nz, (D + a - b) / 2);
  }
  dispose(scene: THREE.Scene) { scene.remove(this.mesh); this.mats.forEach((m) => m.dispose()); this.surf.dispose(); }
}
