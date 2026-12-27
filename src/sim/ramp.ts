/** The plank: a one-dimensional tug of war with gravity. */
import { groundHeight, onPond } from '../core/terrain';
import type { Core } from './core';
import { clamp, lerp, qaxis, qmul, v3 } from './math';
import { commit, lift, preview, topSeat } from './stacks';
import { resolveStatics } from './statics';
import { T } from './tuning';
import type { SimBall, SimStack } from './types';

export function beginRamp(C: Core, b: SimBall, s: SimStack): boolean {
  if (b.stack === s.info.id || b.ease || (b.stack >= 0 && C.stacks.get(b.stack)!.info.balls.length > 1)) return false;
  const lo = topSeat(C, s), dx0 = b.pos.x - s.ax, dz0 = b.pos.z - s.az, d = Math.hypot(dx0, dz0);
  if (d > 5 || lo.ease || !preview(C, b, lo.pos.x, lo.pos.z, T.RAMP_SEAT_MAX, true).valid) return false;
  const top = lo.pos.y + lo.radius * 0.9, g = groundHeight(s.ax, s.az), rise = clamp(top - g, 0.15, 1.95), run = Math.sqrt(T.PLANK ** 2 - rise * rise), a0 = d > 0.05 ? Math.atan2(dz0, dx0) : 0;
  for (let k = 0; k < 13; k++) { // swing the plank until its foot is somewhere sensible
    const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5, dx = Math.cos(a), dz = Math.sin(a), out = lo.radius * 0.45, x = lo.pos.x + dx * (out + run), z = lo.pos.z + dz * (out + run), t = v3(x, 0, z);
    if (resolveStatics(t, 0.35) || onPond(x, z)) continue;
    if (C.push?.ball === b) C.push = null; if (C.carry?.ball === b) C.carry = null;
    if (!lift(C, b)) return false; C.setMode(b, 'kin'); b.state = 'ramp';
    const from = v3(x, groundHeight(x, z) + C.field.depthAt(x, z) * 0.4, z), to = v3(lo.pos.x + dx * out, top, lo.pos.z + dz * out);
    C.ramp = { ball: b, stack: s, from, to, dx: -dx, dz: -dz, s: 0, v: 0, drive: 0, rough: 0, t: 0, q0: { ...b.quat } }; return true;
  }
  return false;
}

export function driveRamp(C: Core, drive: number, dt: number) {
  const r = C.ramp; if (!r) return { progress: 0, slipping: false, done: false, from: v3(), to: v3() };
  drive = Number.isFinite(drive) ? clamp(drive, -1, 1) : 0; dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
  const m = r.ball.mass, sin = (r.to.y - r.from.y) / T.PLANK, L = T.PLANK - Math.min(0.5, r.ball.radius * 0.6), out = () => ({ progress: clamp(r.s / L), slipping: r.v < -0.04, done: false, from: { ...r.from }, to: { ...r.to } });
  if (dt <= 0) return out();
  // jerky driving wobbles the ball; a steady shove does not
  r.rough = clamp(r.rough + Math.abs(drive - r.drive) * 0.09 * dt * 60 * 0.2 - dt * 0.06); r.drive += (drive - r.drive) * (1 - Math.exp(-dt * 9)); r.t += dt;
  const W = m * 9.81 * sin, F = r.drive > 0 ? r.drive * T.RAMP_FORCE : r.drive * 160, spare = F - W;
  const v = r.v + (spare / (m * 1.4 + 26)) * dt, vmax = r.drive > 0 && spare > 0 ? T.RAMP_SPEED * r.drive * clamp((spare / T.RAMP_FORCE) * 1.5, 0.16, 1) : 0;
  r.v = v > 0 ? Math.min(v, Math.max(vmax, r.v - 2 * dt)) : Math.max(-1.6, Math.min(0, v + T.RAMP_FRICTION * 9.81 * dt)); if (r.s <= 0 && r.v < 0) r.v = 0;
  if (r.v < -0.1) r.rough = clamp(r.rough + dt * 0.1);
  r.s = clamp(r.s + r.v * dt, 0, L);
  if (r.s < L) return out();
  const res = { ...out(), progress: 1, done: true, slipping: false }, b = r.ball, lo = topSeat(C, r.stack);
  // overshoot along the plank plus a sideways wobble that comes only from rough driving
  const over = 0.008 + 0.022 * clamp((r.v - 0.3) / 0.55) + 0.05 * r.rough, wob = 0.06 * r.rough * Math.sin(r.t * 5);
  const p = preview(C, b, lo.pos.x + r.dx * over - r.dz * wob, lo.pos.z + r.dz * over + r.dx * wob, T.RAMP_SEAT_MAX + 0.1, true);
  C.ramp = null; if (!commit(C, b, p)) { b.state = 'free'; C.setMode(b, 'dyn'); }
  return res;
}
export function stepRamp(C: Core, h: number) {
  const r = C.ramp!, b = r.ball, P = C.player, L = T.PLANK, k = r.s / L, sin = (r.to.y - r.from.y) / L, cos = Math.sqrt(1 - sin * sin);
  if (!C.stacks.has(r.stack.info.id) || C.stacks.get(r.stack.info.id) !== r.stack) { cancelRamp(C); return; }
  const x = lerp(r.from.x, r.to.x, k) - r.dx * sin * b.radius, z = lerp(r.from.z, r.to.z, k) - r.dz * sin * b.radius, y = lerp(r.from.y, r.to.y, k) + cos * b.radius + 0.03, e = 1 - Math.exp(-h * 14);
  b.pos.x += (x - b.pos.x) * e; b.pos.y += (y - b.pos.y) * e; b.pos.z += (z - b.pos.z) * e; qmul(qaxis(r.dz, 0, -r.dx, r.s / b.radius), r.q0, b.quat); C.pose(b);
  b.vel.x = r.dx * r.v * cos; b.vel.y = r.v * sin; b.vel.z = r.dz * r.v * cos;
  const s = r.s - b.radius * 0.95 - 0.3, px = r.from.x + r.dx * s * cos, pz = r.from.z + r.dz * s * cos;
  const gy = groundHeight(px, pz) + C.field.depthAt(px, pz) * 0.5, py = Math.max(gy, r.from.y + s * sin + 0.03), ox = P.pos.x, oz = P.pos.z;
  P.pos.x += (px - P.pos.x) * e; P.pos.z += (pz - P.pos.z) * e; P.pos.y += (py - P.pos.y) * e; P.snowDepth *= 1 - e; P.yaw = Math.atan2(r.dx, r.dz);
  P.vel.x = (P.pos.x - ox) / h; P.vel.z = (P.pos.z - oz) / h; C.syncKid();
}
export function cancelRamp(C: Core) {
  const r = C.ramp; if (!r) return; C.ramp = null; const b = r.ball; b.state = 'free';
  b.vel.x = -r.dx * 0.5; b.vel.z = -r.dz * 0.5; b.vel.y = 0; b.dropped = false; C.setMode(b, 'dyn');
}
