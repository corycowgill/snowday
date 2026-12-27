/** Quasi-static structural analysis of a stack. Pure: preview and live stacks run exactly the same code. */
import type { V3 } from '../core/contracts';
import { stickiness } from '../core/day';
import { clamp, norm, qlean, rot, unrot, v3 } from './math';
import { patch } from './surface';
import { T } from './tuning';
import type { SimBall, SimJoint } from './types';

const G = 9.81;
/** Wet snow keeps its glue but loses its bones. */
export const wetWeak = (w: number) => (w < 0.055 ? 1 : w < 0.14 ? 1 - 0.72 * ((w - 0.055) / 0.085) : Math.max(0.08, 0.28 - 3.2 * (w - 0.14)));
/** Material toughness 0..1 of one ball. */
export const toughness = (b: SimBall) => clamp((0.1 + 0.9 * stickiness(b.wetness)) * (0.45 + 0.55 * b.packing) * wetWeak(b.wetness) * b.integrity * clamp(b.density / 330, 0.35, 1.25), 0.02, 1);

export interface Solved {
  n: number; pos: V3[]; tilt: V3[];
  contact: V3[]; a: number[]; strength: number[]; load: number[]; offset: number[]; bend: V3[]; low: V3[];
  crush: number; crushAt: number; tip: number; worst: number; stability: number; mass: number;
}
export function newSolved(): Solved {
  const five = () => Array.from({ length: T.MAX_STACK + 1 }, () => v3()), z = () => new Array<number>(T.MAX_STACK + 1).fill(0);
  return { n: 0, pos: five(), tilt: five(), contact: five(), a: z(), strength: z(), load: z(), offset: z(), bend: five(), low: five(), crush: 0, crushAt: 0, tip: 0, worst: 0, stability: 1, mass: 0 };
}
export function jointStrength(lo: SimBall, up: SimBall, j: SimJoint) {
  const w = (lo.wetness + up.wetness) / 2, stick = stickiness(w), pack = (lo.packing + up.packing) / 2, sound = Math.min(lo.integrity, up.integrity);
  return clamp((0.06 + 0.94 * stick) * (0.6 + 0.4 * pack) * j.bond * wetWeak(w) * sound + T.COLLAR_STRENGTH * j.collar * (0.15 + 0.85 * stick) * wetWeak(w)) * (1 - 0.25 * j.crack);
}

const pu = { s: 1, flat: 0, low: v3() }, pl = { s: 1, flat: 0, low: v3() };
const d1 = v3(), d2 = v3(), c = v3();
const L1: number[] = [], L2: number[] = [], fixed: V3[] = Array.from({ length: 6 }, () => v3());

/** x,y,z = where the base centre sits. */
export function solve(o: Solved, balls: SimBall[], joints: SimJoint[], x: number, y: number, z: number): Solved {
  const n = (o.n = balls.length); o.mass = 0;
  for (let i = 0; i < n; i++) o.mass += balls[i].loadMass;
  for (let i = 0; i < n - 1; i++) {
    const lo = balls[i], up = balls[i + 1], j = joints[i], rm = Math.min(lo.radius, up.radius);
    patch(lo, unrot(lo.q0, j.dir, d1), pl);
    d2.x = -j.dir.x; d2.y = -j.dir.y; d2.z = -j.dir.z; patch(up, unrot(up.q0, d2, d2), pu);
    const k = (1 - 0.9 * pl.flat) / lo.radius + (1 - 0.9 * pu.flat) / up.radius, sq = T.SQUASH * rm;
    const a0 = Math.min(0.72 * rm, Math.sqrt((2 * sq) / k));
    o.a[i] = Math.max(0.012, Math.min(0.85 * rm, a0 + T.COLLAR_RADIUS * rm * j.collar) - j.erode);
    L1[i] = lo.radius * pl.s - sq / 2; L2[i] = up.radius * pu.s - sq / 2;
    o.strength[i] = jointStrength(lo, up, j);
    // sunny side undercut: compare how the two faces dip now with how they dipped when they met
    rot(lo.q0, pl.low, d1); rot(up.q0, pu.low, d2);
    const lw = o.low[i]; lw.x = d1.x + d2.x; lw.y = 0; lw.z = d1.z + d2.z;
    const b0 = j.low0, f = fixed[i];
    f.x = j.creep.x + (b0 ? (lw.x - b0.x) * T.MELT_LEAN : 0); f.z = j.creep.z + (b0 ? (lw.z - b0.z) * T.MELT_LEAN : 0);
    const fl = Math.hypot(f.x, f.z); if (fl > 0.35) { f.x *= 0.35 / fl; f.z *= 0.35 / fl; }
    o.bend[i].x = o.bend[i].z = 0; o.load[i] = 0;
  }
  o.tilt[0].x = o.tilt[0].z = 0;
  for (let it = 0; it < 4; it++) {
    o.pos[0].x = x; o.pos[0].y = y; o.pos[0].z = z;
    for (let i = 0; i < n - 1; i++) {
      const t = o.tilt[i], u = o.tilt[i + 1], b = o.bend[i], bl = Math.hypot(b.x, b.z) || 1, j = joints[i];
      const e = T.LEAN * Math.min(1.5, o.load[i]) + T.CRACK_LEAN * j.crack * j.crack;
      u.x = t.x + fixed[i].x + (b.x / bl) * e; u.z = t.z + fixed[i].z + (b.z / bl) * e;
      rot(qlean(t.x, t.z), j.dir, d1); rot(qlean(u.x, u.z), j.dir, d2);
      const p = o.pos[i], q = o.contact[i], r = o.pos[i + 1];
      q.x = p.x + d1.x * L1[i]; q.y = p.y + d1.y * L1[i]; q.z = p.z + d1.z * L1[i];
      r.x = q.x + d2.x * L2[i]; r.y = q.y + d2.y * L2[i]; r.z = q.z + d2.z * L2[i];
    }
    let M = 0, mx = 0, mz = 0; o.crush = 0; o.crushAt = 0;
    for (let i = n - 1; i >= 0; i--) {
      const b = balls[i], t = o.tilt[i];
      const press = ((M + 0.5 * b.loadMass) * G) / (Math.PI * (0.55 * b.radius) ** 2) / 1000;
      const cr = press / (T.CRUSH * toughness(b) * Math.max(0.3, b.density / 330));
      if (cr > o.crush && (n > 1 || i === 0)) { o.crush = cr; o.crushAt = i; }
      rot(b.q0, b.loadCom, c); rot(qlean(t.x, t.z), c, c);
      mx += b.loadMass * (o.pos[i].x + c.x); mz += b.loadMass * (o.pos[i].z + c.z); M += b.loadMass;
      if (i > 0) {
        const q = o.contact[i - 1], a = o.a[i - 1], ox = mx / M - q.x, oz = mz / M - q.z, off = Math.hypot(ox, oz), N = M * G;
        const area = Math.PI * a * a, sc = N / area / 1000, sb = (N * off) / (0.7854 * a * a * a) / 1000, st = Math.max(0.03, o.strength[i - 1]);
        const lt = o.tilt[i - 1], slope = Math.hypot(joints[i - 1].dir.x + lt.x, joints[i - 1].dir.z + lt.z);
        const shear = (sc * slope) / (T.TENSILE * 0.8 * st + 0.45 * sc);
        o.offset[i - 1] = off; o.bend[i - 1].x = ox; o.bend[i - 1].z = oz;
        o.load[i - 1] = Math.max((sb - sc) / (T.TENSILE * st), (sb + sc) / (T.COMPRESSIVE * st), shear);
      }
    }
    // whole figure going over the edge of its base patch
    o.tip = n > 1 ? Math.hypot(mx / M - x, mz / M - z) / (0.55 * balls[0].radius) : 0;
    if (n > 1) o.load[0] = Math.max(o.load[0], o.tip);
  }
  o.worst = -1; let w = 0;
  for (let i = 0; i < n - 1; i++) if (o.load[i] > w) { w = o.load[i]; o.worst = i; }
  o.stability = clamp(1 - Math.max(w, n > 1 ? o.crush : 0));
  return o;
}

/** Unit direction from lower to upper centre for a horizontal offset, given both surfaces. */
export function seatDir(lo: SimBall, up: SimBall, upQ: SimBall['quat'], ox: number, oz: number, out: V3 = v3()): V3 {
  out.x = 0; out.y = 1; out.z = 0; const sq = T.SQUASH * Math.min(lo.radius, up.radius);
  for (let k = 0; k < 4; k++) {
    patch(lo, unrot(lo.quat, out, d1), pl); d2.x = -out.x; d2.y = -out.y; d2.z = -out.z; patch(up, unrot(upQ, d2, d2), pu);
    const L = lo.radius * pl.s + up.radius * pu.s - sq, h = Math.min(0.97 * L, Math.hypot(ox, oz)), l = Math.hypot(ox, oz) || 1;
    out.x = (ox / l) * h; out.z = (oz / l) * h; out.y = Math.sqrt(L * L - h * h); norm(out);
  }
  return out;
}
