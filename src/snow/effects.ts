/** Turns sim/game events and ball motion into particles, splats and drops. */
import * as THREE from 'three';
import type { Bus, SimApi, V3 } from '@/core/contracts';
import type { DayState } from '@/core/day';
import { shadeAt } from '@/core/layout';
import { groundHeight } from '@/core/terrain';
import type { BallView } from './ballView';
import type { Lumps, Splats } from './lumps';
import { CRUMB, DUST, MIST, PUFF, SPARK, SPLASH, STREAM, type Particles } from './particles';
import { Slabs } from './slabs';
import { ripple, type Drops } from './water';

const rnd = Math.random, sr = () => Math.random() * 2 - 1;
/** mostly small, a few big */
const grit = (lo: number, hi: number) => lo + hi * rnd() * rnd();
const count = (x: number) => Math.floor(x + rnd());
const FWD = new THREE.Vector3(0, 0, 1), n = new THREE.Vector3(), t = new THREE.Vector3(), q = new THREE.Quaternion();

export class Effects {
  day: DayState | null = null;
  floor: (x: number, z: number) => number = () => 0;
  inPuddle: (x: number, z: number) => boolean = () => false;
  wet = 0.03;
  /** >1 when the clock runs faster than in normal play */
  rush = 1;
  private shed = 0; private yaw = 0; private prev = new Map<number, THREE.Vector3>(); private slabs: Slabs;

  constructor(bus: Bus, private p: Particles, private splats: Splats, private drops: Drops, private views: Map<number, BallView>) {
    this.slabs = new Slabs(this, p, views);
    bus.on('ballCreated', (e) => this.burst(e.pos, 0.5, 8, 16, 0.12));
    bus.on('impact', (e) => { if (e.surface === 'snow') this.impact(e.pos, e.strength); else this.burst(e.pos, 0.4 + e.strength, 4, 8, 0.1); });
    bus.on('packed', (e) => this.pat(e.pos, e.normal, e.quality));
    bus.on('jointPacked', (e) => this.burst(e.pos, 0.35, 4, 14, 0.1));
    bus.on('crack', (e) => { views.get(e.ball)?.addCrack(e.pos, e.severity); this.crumble(e.pos, 0.3 + e.severity); });
    bus.on('stacked', (e) => {
      const v = views.get(e.ball); v?.kick(5.4);
      for (const o of views.values()) if (v && o.ball.stack === v.ball.stack && o.ball.index < e.index) o.kick(2.1 / (e.index - o.ball.index));
      this.ring(e.pos, e.index === 0 ? 0.3 : (v?.ball.radius ?? 0.25) * 0.8, 1.5);
    });
    bus.on('jointBroke', (e) => { this.crumble(e.pos, 1.6); this.burst(e.pos, 1, 12, 24, 0.2); });
    bus.on('ballBroke', (e) => this.shatter(e.pos, e.radius, e.reason === 'crumble' ? 0.6 : 1));
    bus.on('collapse', (e) => this.collapse(e.pos, Math.min(2.2, 0.6 + e.mass / 70)));
    bus.on('decorFell', (e) => this.burst(e.pos, 0.4, 5, 14, 0.06));
    bus.on('drip', (e) => this.hang(e.pos, e.size));
    bus.on('slump', (e) => this.slabs.start(e.ball, e.pos));
    bus.on('footstep', (e) => this.foot(e.pos, e.depth, e.speed, e.surface));
    bus.on('scoop', (e) => this.burst(e.pos, 0.9, 10, 34, 0.12));
    bus.on('liftStart', () => { this.shed = 1.1; });
    bus.on('decorPlaced', (e) => this.placed(e.pos, e.normal));
    bus.on('decorPicked', (e) => { this.burst(e.pos, 0.5, 5, 10, 0.08); this.sparkle(e.pos, 14, 0.16); });
  }
  /** soft particles cannot sample the shadow map, so sun visibility is resolved once at birth */
  private lit(x: number, y: number, z: number) { const s = this.day?.sunDir; return s ? 1 - shadeAt(x, y, z, s.x, s.y, s.z) : 1; }
  /** damp snow does not make powder clouds */
  private dry() { return 1 - 0.75 * Math.min(1, Math.max(0, (this.wet - 0.02) / 0.1)); }

  burst(p: V3, power: number, puffs: number, crumbs: number, r: number) {
    const f = this.floor(p.x, p.z), L = this.lit(p.x, p.y + 0.1, p.z), k = this.dry();
    for (let i = 0; i < puffs * k; i++)
      this.p.sprite(PUFF, p.x + sr() * r, p.y + rnd() * r * 0.5, p.z + sr() * r, sr() * power, rnd() * 0.9 * power, sr() * power, 0.5 + rnd() * 0.7, (0.05 + rnd() * 0.09) * (0.6 + power), L, f + 0.02);
    for (let i = 0; i < crumbs; i++)
      this.p.crumb(CRUMB, p.x + sr() * r, p.y + rnd() * r * 0.4, p.z + sr() * r, sr() * 1.3 * power, (0.5 + rnd() * 1.8) * power, sr() * 1.3 * power, 0.8 + rnd() * 1.4, grit(0.003, 0.011), f);
  }
  /** snow squeezed out sideways when weight lands */
  ring(p: V3, r: number, power: number) {
    const L = this.lit(p.x, p.y, p.z), k = this.dry();
    for (let i = 0; i < 30; i++) {
      const a = (i + rnd()) / 30 * 6.283, c = Math.cos(a), s = Math.sin(a), v = (0.9 + rnd() * 0.7) * power, f = this.floor(p.x + c * r * 2, p.z + s * r * 2);
      if (rnd() < k + 0.25) this.p.sprite(PUFF, p.x + c * r, p.y + sr() * 0.02, p.z + s * r, c * v, 0.12 + rnd() * 0.25, s * v, 0.55 + rnd() * 0.6, (0.07 + rnd() * 0.10) * (0.4 + 0.6 * power), L, f + 0.02);
      this.p.crumb(CRUMB, p.x + c * r, p.y, p.z + s * r, c * v * 0.9, 0.3 + rnd() * 0.8, s * v * 0.9, 0.9 + rnd() * 1.3, grit(0.003, 0.011), f);
    }
    for (let i = 0; i < 10; i++) this.dust(p, r * 1.3, 0.4, L);
  }
  private dust(p: V3, r: number, v: number, L: number) {
    this.p.sprite(DUST, p.x + sr() * r, p.y + sr() * r * 0.6, p.z + sr() * r, sr() * v, rnd() * v * 1.2, sr() * v, 3 + rnd() * 5, 0.003 + rnd() * 0.004, L, this.floor(p.x, p.z));
  }
  private sparkle(p: V3, c: number, r: number) {
    for (let i = 0; i < c; i++)
      this.p.sprite(SPARK, p.x + sr() * r * 0.4, p.y + sr() * r * 0.4, p.z + sr() * r * 0.4, sr() * r * 5, (0.3 + rnd()) * r * 4, sr() * r * 5, 0.35 + rnd() * 0.5, 0.012 + rnd() * 0.022);
  }
  pat(p: V3, nn: V3, quality: number) {
    const L = this.lit(p.x, p.y, p.z), f = this.floor(p.x, p.z), k = this.dry();
    t.set(nn.x, nn.y, nn.z);
    for (let i = 0; i < 7 * k; i++) {
      n.set(sr(), sr(), sr()).addScaledVector(t, -n.dot(t)).normalize(); const v = 0.5 + rnd() * 0.4;
      this.p.sprite(PUFF, p.x + n.x * 0.05 + nn.x * 0.02, p.y + n.y * 0.05 + nn.y * 0.02, p.z + n.z * 0.05 + nn.z * 0.02,
        n.x * v + nn.x * 0.25, n.y * v + nn.y * 0.25, n.z * v + nn.z * 0.25, 0.35 + rnd() * 0.35, 0.03 + rnd() * 0.04, L, f);
    }
    for (let i = 0, c = 6 + (1 - quality) * 16; i < c; i++)
      this.p.crumb(CRUMB, p.x + sr() * 0.05, p.y + sr() * 0.05, p.z + sr() * 0.05, nn.x * 0.6 + sr() * 0.5, nn.y * 0.6 + rnd() * 0.7, nn.z * 0.6 + sr() * 0.5, 0.7 + rnd(), grit(0.0025, 0.007), f);
  }
  crumble(p: V3, k: number) {
    const f = this.floor(p.x, p.z);
    for (let i = 0; i < 22 * k; i++)
      this.p.crumb(CRUMB, p.x + sr() * 0.08, p.y + sr() * 0.06, p.z + sr() * 0.08, sr() * 0.5, rnd() * 0.5, sr() * 0.5, 0.9 + rnd() * 1.2, grit(0.003, 0.016), f, rnd() * 0.35);
    this.burst(p, 0.35, 5 * k, 0, 0.06);
  }
  impact(p: V3, s: number) {
    const g = { x: p.x, y: this.floor(p.x, p.z) + 0.03, z: p.z };
    if (s > 0.12) { this.ring(g, 0.12 + s * 0.2, 0.5 + s); this.burst(g, 0.6 + s, 8 * s, 30 * s, 0.15); }
    if (s > 0.3) this.splat(p.x, p.z, 0.2 + s * 0.3);
  }
  splat(x: number, z: number, r: number) { this.splats.add(x, groundHeight(x, z), z, r, this.soggy(), 45 - 32 * this.soggy()); }
  private soggy() { return Math.min(1, Math.max(0, (this.wet - 0.04) / 0.08)); }

  shatter(p: V3, r: number, power: number) {
    const f = this.floor(p.x, p.z), L = this.lit(p.x, p.y, p.z), S = r / 0.35;
    for (let i = 0; i < 46 * this.dry() * S; i++) {
      n.set(sr(), sr() * 0.8 + 0.2, sr()).normalize(); const v = (0.8 + rnd() * 2.4) * power;
      this.p.sprite(PUFF, p.x + n.x * r * 0.6, p.y + n.y * r * 0.6, p.z + n.z * r * 0.6, n.x * v, n.y * v, n.z * v, 0.8 + rnd() * 1.6, (0.12 + rnd() * 0.22) * S, L, f + 0.05);
    }
    for (let i = 0; i < 90 * S; i++) {
      n.set(sr(), sr(), sr()).normalize(); const v = (0.7 + rnd() * 2.6) * power, d = r * (0.3 + 0.7 * rnd());
      this.p.crumb(CRUMB, p.x + n.x * d, p.y + n.y * d, p.z + n.z * d, n.x * v, n.y * v + 0.8, n.z * v, 1.6 + rnd() * 2.4, grit(0.005, 0.024), f);
    }
    for (let i = 0; i < 40 * S; i++) this.dust(p, r * 1.4, 0.9, L);
    for (let i = 0; i < 4; i++) { const a = rnd() * 6.283, d = r * (0.6 + rnd() * 1.6); this.splat(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, r * (0.35 + rnd() * 0.45)); }
    this.splat(p.x, p.z, r * 1.2);
  }
  collapse(p: V3, k: number) {
    const L = this.lit(p.x, p.y + 0.5, p.z), f = this.floor(p.x, p.z);
    for (let i = 0; i < 60 * k * this.dry(); i++) {
      const a = rnd() * 6.283, c = Math.cos(a), s = Math.sin(a), v = 1.2 + rnd() * 2.6;
      this.p.sprite(PUFF, p.x + c * 0.25, f + rnd() * 0.5, p.z + s * 0.25, c * v, 0.2 + rnd() * 1.6, s * v, 1.2 + rnd() * 2.6, 0.2 + rnd() * 0.42 * k, L, f + 0.08);
    }
    for (let i = 0; i < 170 * k; i++)
      this.p.sprite(DUST, p.x + sr() * 0.9, f + rnd() * 1.5, p.z + sr() * 0.9, sr() * 1.5, rnd() * 1.4, sr() * 1.5, 4 + rnd() * 8, 0.003 + rnd() * 0.005, L, f);
    for (let i = 0; i < 8; i++) { const a = rnd() * 6.283, d = 0.3 + rnd() * 1.3 * k; this.splat(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, 0.1 + rnd() * 0.22 * k); }
  }
  placed(p: V3, nn: V3) {
    this.pat(p, nn, 1);
    q.setFromUnitVectors(FWD, t.set(nn.x, nn.y, nn.z));
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * 6.283, v = 0.35 + rnd() * 0.35; n.set(Math.cos(a), Math.sin(a), 0).applyQuaternion(q);
      this.p.sprite(SPARK, p.x + nn.x * 0.04 + n.x * 0.05, p.y + nn.y * 0.04 + n.y * 0.05, p.z + nn.z * 0.04 + n.z * 0.05,
        n.x * v + nn.x * 0.2, n.y * v + 0.15, n.z * v + nn.z * 0.2, 0.35 + rnd() * 0.35, 0.012 + rnd() * 0.02);
    }
  }
  foot(p: V3, depth: number, speed: number, surface: string) {
    const f = this.floor(p.x, p.z), L = this.lit(p.x, p.y + 0.1, p.z), fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const k = surface === 'snow' ? Math.min(1.6, depth / 0.16) * (0.5 + speed * 0.22) : 0.12;
    for (let i = 0; i < 16 * k; i++) {
      const v = (0.24 + rnd() * 0.3) * speed;
      this.p.crumb(CRUMB, p.x + sr() * 0.05, f + 0.02, p.z + sr() * 0.05, fx * v + sr() * 0.5, 0.5 + rnd() * 1.3 * Math.min(1.3, k), fz * v + sr() * 0.5, 0.7 + rnd() * 0.8, grit(0.003, 0.012), f);
    }
    for (let i = 0; i < 5 * k * this.dry(); i++)
      this.p.sprite(PUFF, p.x + sr() * 0.06, f + 0.03, p.z + sr() * 0.06, fx * speed * 0.35 + sr() * 0.3, 0.2 + rnd() * 0.5, fz * speed * 0.35 + sr() * 0.3, 0.4 + rnd() * 0.6, 0.05 + rnd() * 0.08, L, f + 0.02);
  }

  /** a drop gathers under a surface point, then lets go */
  hang(p: V3, size: number) {
    let floor = this.floor(p.x, p.z);
    for (const v of this.views.values()) {
      const dx = p.x - v.center.x, dz = p.z - v.center.z, d2 = dx * dx + dz * dz, R = v.radius;
      if (d2 < R * R * 0.94 && v.center.y < p.y - R * 0.7) floor = Math.max(floor, v.center.y + Math.sqrt(R * R - d2));
    }
    this.drops.spawn(p.x, p.y, p.z, size > 0.05 ? 0.0045 + 0.006 * size : size, (0.7 + rnd() * 1.1) / Math.sqrt(this.rush), floor);
  }
  land(x: number, y: number, z: number, size: number, v: number) {
    const e = Math.min(1, v / 4), puddle = this.inPuddle(x, z);
    if (puddle) { ripple(x, z, 0.35 + e * 0.5); this.p.sprite(MIST, x, y + 0.01, z, 0, 0.25, 0, 0.3, 0.02 + size, 0.8, y); }
    for (let i = 0; i < (puddle ? 6 : 3); i++) {
      const a = rnd() * 6.283, s = 0.25 + rnd() * 0.7 * e;
      this.p.crumb(SPLASH, x, y + 0.004, z, Math.cos(a) * s, 0.5 + rnd() * 1.4 * e, Math.sin(a) * s, 0.5, size * (0.16 + rnd() * 0.22), y);
    }
  }

  update(dt: number, sim: SimApi, lumps: Lumps) {
    this.yaw = sim.player.yaw; this.shed = Math.max(0, this.shed - dt);
    this.slabs.update(dt, lumps);
    for (const v of this.views.values()) {
      const b = v.ball, c = v.center; let pv = this.prev.get(b.id);
      if (!pv) this.prev.set(b.id, pv = new THREE.Vector3().copy(c));
      const vx = (c.x - pv.x) / Math.max(dt, 1e-4), vz = (c.z - pv.z) / Math.max(dt, 1e-4), sp = Math.hypot(vx, vz); pv.copy(c);
      if ((b.state === 'pushed' || b.state === 'free') && sp > 0.08 && sp < 8) this.roll(v, vx, vz, sp, dt);
      if (b.state === 'carried' && this.shed > 0) for (let i = count(dt * 90 * this.shed); i > 0; i--) {
        const a = rnd() * 6.283, s = Math.sqrt(rnd()) * 0.6 * v.radius;
        this.p.crumb(CRUMB, c.x + Math.cos(a) * s, c.y - Math.sqrt(v.radius ** 2 - s * s), c.z + Math.sin(a) * s, sr() * 0.2, 0, sr() * 0.2, 1.1 + rnd(), grit(0.003, 0.013), this.floor(c.x, c.z));
      }
      if (v.crack > 0.25) for (let i = count(dt * 16 * v.crack * v.crack); i > 0; i--) this.flake(v);
      if (v.glaze > 0.3 && v.activity > 0.08 && b.state === 'stacked')
        for (let i = count(dt * v.activity * v.glaze * 4.5 * Math.sqrt(this.rush) * (v.radius / 0.35)); i > 0; i--) this.weep(v);
    }
    for (const id of this.prev.keys()) if (!this.views.has(id)) this.prev.delete(id);
  }
  private flake(v: BallView) {
    const a = rnd() * 6.283, y = rnd() * 0.8 - 0.3, s = Math.sqrt(1 - y * y), nx = Math.cos(a) * s, nz = Math.sin(a) * s, r = v.reach(nx, y, nz), c = v.center;
    this.p.crumb(CRUMB, c.x + nx * r, c.y + y * r, c.z + nz * r, nx * 0.25, 0.1, nz * 0.25, 1.4, grit(0.004, 0.012), this.floor(c.x + nx * r, c.z + nz * r));
  }
  /** drops gather on the underside, most of them on the sunny side */
  private weep(v: BallView) {
    const s = this.day!.sunDir, a = Math.atan2(s.z, s.x) + sr() * rnd() * Math.PI, y = -0.28 - rnd() * 0.42, k = Math.sqrt(1 - y * y);
    const nx = Math.cos(a) * k, nz = Math.sin(a) * k, r0 = v.reach(nx, y, nz), r = r0 + v.relief(nx * r0, y * r0, nz * r0, y);
    n.set(v.center.x + nx * r, v.center.y + y * r, v.center.z + nz * r); this.hang(n, 0.0055 + rnd() * 0.005);
  }
  private roll(v: BallView, vx: number, vz: number, sp: number, dt: number) {
    const R = v.radius, fx = vx / sp, fz = vz / sp, c = v.center, gy = v.floorY, amt = Math.min(1, sp / 0.7);
    // peel: crumbs leap off the ground ahead and are pressed under the leading face
    for (let i = count(dt * 260 * amt * Math.min(1.6, R / 0.25)); i > 0; i--) {
      const side = sr() * R * 0.72, ah = Math.sqrt(R * R - side * side), life = (0.16 + rnd() * 0.2) / (0.6 + 0.4 * amt), ph = 0.25 + rnd() * 0.75;
      const d = ah + 0.02 + rnd() * R * 0.45, sx = c.x + fx * d - fz * side, sz = c.z + fz * d + fx * side;
      this.p.crumb(STREAM, sx, this.floor(sx, sz) - 0.004, sz, c.x + vx * life + fx * ah * Math.cos(ph) - fz * side, c.y - ah * Math.sin(ph),
        c.z + vz * life + fz * ah * Math.cos(ph) + fx * side, life, grit(0.004, 0.013) * (0.7 + R), 0.015 + rnd() * 0.05);
    }
    // berm: the rest is shouldered aside
    for (let i = count(dt * 80 * amt); i > 0; i--) {
      const s = rnd() < 0.5 ? -1 : 1, d = R * (0.55 + rnd() * 0.2) * s, x = c.x - fz * d + fx * R * 0.2, z = c.z + fx * d + fz * R * 0.2, o = s * (0.3 + rnd() * 0.7);
      this.p.crumb(CRUMB, x, gy + 0.02, z, -fz * o + fx * sp * 0.3, 0.4 + rnd() * 0.8, fx * o + fz * sp * 0.3, 0.8 + rnd() * 0.9, grit(0.003, 0.013), this.floor(x, z));
    }
    const L = this.lit(c.x, c.y, c.z);
    for (let i = count(dt * 26 * amt * this.dry()); i > 0; i--) {
      const s = sr(), o = s * R * 0.7;
      this.p.sprite(PUFF, c.x - fz * o + fx * R * 0.3, gy + 0.03, c.z + fx * o + fz * R * 0.3, fx * sp * 0.5 - fz * s * 0.6, 0.15 + rnd() * 0.35, fz * sp * 0.5 + fx * s * 0.6, 0.5 + rnd() * 0.6, 0.05 + rnd() * 0.1, L, gy + 0.02);
    }
    // crumbs that fail to stick tumble off the back
    for (let i = count(dt * 22 * amt); i > 0; i--) {
      const s = sr() * R * 0.6;
      this.p.crumb(CRUMB, c.x - fx * R * 0.75 - fz * s, c.y + R * 0.35, c.z - fz * R * 0.75 + fx * s, vx * 0.4 - fx * 0.3, 0.2, vz * 0.4 - fz * 0.3, 1, grit(0.003, 0.009), gy);
    }
  }
}
