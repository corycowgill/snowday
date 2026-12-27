/** Rolling: snow pickup, the hands-on push, and what a ball rests on. */
import { onPond, groundHeight, groundNormal } from '../core/terrain';
import { stickiness } from '../core/day';
import type { Core } from './core';
import { clamp, lerp, qaxis, qmul, unrot, v3 } from './math';
import { addSnow, radiusAt, settle } from './surface';
import { resolveStatics } from './statics';
import { T } from './tuning';
import type { SimBall } from './types';

const DOWN = v3(0, -1, 0), n = v3(0, 1, 0), local = v3();

/** Height of the packed-down snow a ball of this size and weight settles on. */
export function support(C: Core, b: { radius: number; mass: number }, x: number, z: number): number {
  const f = C.field, o = b.radius * 0.35, d = (f.depthAt(x, z) * 2 + f.depthAt(x + o, z) + f.depthAt(x - o, z) + f.depthAt(x, z + o) + f.depthAt(x, z - o)) / 6;
  const kPa = (b.mass * 9.81) / (Math.PI * (0.5 * b.radius) ** 2) / 1000, soft = 1 - 0.55 * f.compAt(x, z);
  return groundHeight(x, z) + d * (1 - clamp(0.32 + 0.11 * kPa, 0, 0.93) * soft);
}
/** Centre height at rest, following lumps gently so logs wobble without jitter. */
export const restHeight = (C: Core, b: SimBall, x: number, z: number) => support(C, b, x, z) + lerp(b.radius, radiusAt(b, DOWN), 0.6);

/** Ball moved (dx,dz) over the snow: pick up, compress, dirty, shed. share scales pickup for unattended rolling. */
export function gather(C: Core, b: SimBall, dx: number, dz: number, share: number) {
  const dist = Math.hypot(dx, dz); if (dist < 1e-6) return;
  const r = b.radius, w = Math.max(0.105, T.ROLL_WIDTH * r), lift = (T.ROLL_LIFT_A + T.ROLL_LIFT_B * r * r) * Math.min(1, (T.ROLL_WIDTH * r) / w + 0.25);
  const kg = C.field.take(b.pos.x, b.pos.z, w, lift, dist, clamp(0.25 + r)), g = C.field.got, wet = g.wet, bare = g.bare;
  const stick = stickiness((wet * 2 + b.wetness) / 3), grip = clamp((stick - 0.03) * 1.1) * T.ROLL_GAIN * share * (1 - T.ROLL_BERM);
  const on = kg * grip, rest = (kg - on) * 0.35; // the rest is simply squashed flat
  if (rest > 1e-6) {
    const px = -dz / dist, pz = dx / dist;
    C.field.give(b.pos.x + px * w * 1.35, b.pos.z + pz * w * 1.35, 0.2, rest / 2, wet, 0.27); C.field.give(b.pos.x - px * w * 1.35, b.pos.z - pz * w * 1.35, 0.2, rest / 2, wet, 0.27); C.field.slide(b.pos.x, b.pos.z, w * 1.9);
  }
  if (on > 0) {
    unrot(b.quat, DOWN, local);
    b.packing = (b.packing * b.mass + T.ROLL_PACK * on) / (b.mass + on); b.dirt *= b.mass / (b.mass + on * 1.5);
    addSnow(b, local, on, wet, clamp(180 + 2200 * wet, 170, 520), T.ROLL_FOCUS);
    b.growAcc += on;
  }
  if (bare > 0.45 && !onPond(b.pos.x, b.pos.z)) b.dirt = Math.min(1, b.dirt + (dist * (bare - 0.4) * 0.12) / (0.3 + r));
  if (stick < 0.14 && b.radius > 0.1) { // dry snow flakes off as fast as it goes on
    const lost = b.mass * Math.min(0.1, T.SHED * dist * (1 - stick / 0.14));
    if (b.mass - lost > T.MIN_MASS) { b.radius *= Math.cbrt((b.mass - lost) / b.mass); b.mass -= lost; settle(b); C.field.give(b.pos.x, b.pos.z, w * 1.6, lost, b.wetness); }
    b.integrity = Math.max(0.35, b.integrity - dist * 0.004);
  }
  if (b.growAcc > 0.02 * b.mass + 0.05) { b.growAcc = 0; C.setMass(b); C.emit('ballGrew', { ball: b.id, radius: b.radius, mass: b.mass, pos: { ...b.pos } }); }
}
export function spin(b: SimBall, dx: number, dz: number) {
  const d = Math.hypot(dx, dz); if (d < 1e-7) return;
  qmul(qaxis(dz, 0, -dx, d / b.radius), b.quat, b.quat);
}

export function stepPush(C: Core, h: number) {
  const p = C.push!, b = p.ball, m = b.mass, P = C.player;
  const go = Math.hypot(p.dx, p.dz), eff = go > 0.05 ? p.effort : 0; let along = 0;
  if (eff > 0) {
    const ix = p.dx / go, iz = p.dz / go, ang = Math.atan2(p.hx * iz - p.hz * ix, p.hx * ix + p.hz * iz);
    along = Math.max(0, Math.cos(ang)); along *= along;
    const sp = Math.hypot(p.vx, p.vz), rate = lerp(T.PUSH_TURN, T.PUSH_TURN_HEAVY, Math.min(1, m / 90)) * (1 + 0.5 * clamp(1 - sp)) * Math.min(1, Math.abs(ang) * 4 + 0.05);
    const a = clamp(ang, -rate * h, rate * h), c = Math.cos(a), s = Math.sin(a), hx = p.hx * c - p.hz * s; p.hz = p.hx * s + p.hz * c; p.hx = hx;
    const l = Math.hypot(p.hx, p.hz); p.hx /= l; p.hz /= l;
  }
  const ice = onPond(b.pos.x, b.pos.z), deep = C.field.depthAt(b.pos.x + p.hx * b.radius, b.pos.z + p.hz * b.radius);
  const vmax = (T.PUSH_SPEED / (1 + m / T.PUSH_MASS)) * (1 - 0.35 * Math.min(1, deep / 0.6)) * (0.8 + 0.2 * b.roundness);
  const k = 1 - Math.exp(-h / ((T.PUSH_TAU + m / T.PUSH_TAU_MASS) * (ice ? 3 : 1)));
  p.vx += (p.hx * vmax * eff * along - p.vx) * k; p.vz += (p.hz * vmax * eff * along - p.vz) * k;
  groundNormal(b.pos.x, b.pos.z, n);
  const hold = eff > 0 ? 1 : clamp((Math.hypot(n.x, n.z) - 0.06) * 8 * clamp(m / 60), 0, 1); // a light ball can simply be held on the hill
  p.vx += 7 * n.x * T.PUSH_SLOPE * h * hold; p.vz += 7 * n.z * T.PUSH_SLOPE * h * hold;
  const sp = Math.hypot(p.vx, p.vz); if (sp > T.PUSH_MAX) { p.vx *= T.PUSH_MAX / sp; p.vz *= T.PUSH_MAX / sp; }
  const ox = b.pos.x, oz = b.pos.z; b.pos.x += p.vx * h; b.pos.z += p.vz * h;
  const vx0 = p.vx, vz0 = p.vz;
  let hit = resolveStatics(b.pos, b.radius);
  for (const o of C.balls.values()) if (o !== b && o.mode !== 'kin') hit = bump(C, b, o, p) || hit;
  resolveStatics(b.pos, b.radius);
  const mx = b.pos.x - ox, mz = b.pos.z - oz;
  if (hit) {
    p.vx = mx / h; p.vz = mz / h; const lost = Math.hypot(vx0 - p.vx, vz0 - p.vz);
    if (lost > 0.45 && C.time > b.bumpT) { b.bumpT = C.time + 0.5; C.emit('impact', { pos: { x: b.pos.x + p.hx * b.radius, y: b.pos.y, z: b.pos.z + p.hz * b.radius }, strength: clamp(lost / 2.5), surface: 'wood' }); }
  }
  spin(b, mx, mz); gather(C, b, mx, mz, 1);
  const y = restHeight(C, b, b.pos.x, b.pos.z); b.pos.y += (y - b.pos.y) * (1 - Math.exp(-h * 11));
  b.vel.x = p.vx; b.vel.y = 0; b.vel.z = p.vz; C.pose(b);
  // the kid trails behind, easing round as the heading swings
  const back = b.radius * 0.96 + 0.3, tx = b.pos.x - p.hx * back, tz = b.pos.z - p.hz * back, e = 1 - Math.exp(-h * 15), px = P.pos.x, pz = P.pos.z;
  P.pos.x += mx + (tx - P.pos.x - mx) * e; P.pos.z += mz + (tz - P.pos.z - mz) * e;
  const gx = P.pos.x - b.pos.x, gz = P.pos.z - b.pos.z, gd = Math.hypot(gx, gz), gm = b.radius * 0.85 + 0.2; // walk round, never through
  if (gd < gm && gd > 1e-4) { P.pos.x = b.pos.x + (gx / gd) * gm; P.pos.z = b.pos.z + (gz / gd) * gm; }
  resolveStatics(P.pos, T.KID_R);
  P.vel.x = (P.pos.x - px) / h; P.vel.z = (P.pos.z - pz) / h;
  P.yaw = Math.atan2(b.pos.x - P.pos.x, b.pos.z - P.pos.z);
}

/** Pushed or carried ball against another ball. Loose light ones get shoved; stacks get a jolt. */
function bump(C: Core, b: SimBall, o: SimBall, p: { vx: number; vz: number }): boolean {
  const dx = b.pos.x - o.pos.x, dy = b.pos.y - o.pos.y, dz = b.pos.z - o.pos.z, r = (b.radius + o.radius) * 0.97, flat = Math.sqrt(Math.max(0, r * r - dy * dy)), d = Math.hypot(dx, dz);
  if (d >= flat || d < 1e-5) return false;
  const nx = dx / d, nz = dz / d, vn = -(p.vx * nx + p.vz * nz); b.pos.x = o.pos.x + nx * flat; b.pos.z = o.pos.z + nz * flat;
  if (vn > 0.05) {
    const st = C.stacks.get(o.stack);
    if (st && st.info.balls.length > 1) { if (vn > 0.3) st.shock = Math.min(1.5, st.shock + (vn * b.mass) / (st.info.mass + 5)); }
    else if (o.mode === 'rest' || o.mode === 'dyn') {
      const v = (vn * b.mass) / (b.mass + o.mass); if (v < 0.12 && o.mode === 'rest') return true;
      if (o.mode === 'rest') { C.stacks.delete(o.id); o.stack = -1; o.vel.x = o.vel.y = o.vel.z = 0; C.setMode(o, 'dyn'); }
      o.vel.x -= nx * v; o.vel.z -= nz * v; o.body.setLinvel(o.vel, true);
    }
  }
  return true;
}
export const slopeAt = (x: number, z: number) => { groundNormal(x, z, n); return Math.hypot(n.x, n.z) / n.y; };
