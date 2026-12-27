/** Walking (Rapier character controller) and carrying. */
import { onPond, groundNormal, PLAY_HALF } from '../core/terrain';
import type { LiftInfo } from '../core/contracts';
import type { Core } from './core';
import { clamp, lerp, qaxis, qmul, v3 } from './math';
import { resolveStatics } from './statics';
import { restHeight } from './roll';
import { T } from './tuning';

const n = v3(0, 1, 0);
export function liftInfo(mass: number, stamina: number): LiftInfo {
  const max = lerp(T.LIFT_TIRED, T.LIFT_MAX, clamp(Number.isFinite(stamina) ? stamina : 0));
  return { kind: mass <= T.LIFT_EASY ? 'easy' : mass <= max ? 'strain' : 'impossible', effort: clamp(mass / max), mass, max };
}
const turn = (from: number, to: number, k: number) => { let d = (to - from) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return from + d * k; };

export function stepWalk(C: Core, h: number) {
  const P = C.player, F = C.field; let sp = Math.hypot(C.want.x, C.want.z);
  const k = sp > T.WALK_MAX ? T.WALK_MAX / sp : 1; sp *= k;
  const ice = onPond(P.pos.x, P.pos.z); let slow = 1 - Math.min(0.45, P.snowDepth * 1.5);
  if (C.carry) slow *= 1 - 0.55 * clamp(C.carry.ball.mass / T.LIFT_MAX) * clamp(C.carry.lift * 3);
  groundNormal(P.pos.x, P.pos.z, n);
  const tx = C.want.x * k * slow, tz = C.want.z * k * slow, up = -(tx * n.x + tz * n.z) / (Math.hypot(tx, tz) || 1), hill = clamp(1 - up * 1.1, 0.5, 1.2);
  const a = 1 - Math.exp(-h * (ice ? 1.3 : sp > 0.05 ? 12 : 16));
  P.vel.x += (tx * hill - P.vel.x) * a; P.vel.z += (tz * hill - P.vel.z) * a; P.vel.y = 0;
  const ox = P.pos.x, oz = P.pos.z, held = C.carry?.ball;
  if (Math.hypot(P.vel.x, P.vel.z) > 1e-3) {
    C.syncKid(); C.world.propagateModifiedBodyPositionsToColliders();
    C.kcc.computeColliderMovement(C.kidCol, { x: P.vel.x * h, y: 0, z: P.vel.z * h }, undefined, undefined, (c) => c.handle !== held?.col.handle);
    const m = C.kcc.computedMovement();
    if (Number.isFinite(m.x + m.z)) { P.pos.x = clamp(P.pos.x + m.x, -PLAY_HALF, PLAY_HALF); P.pos.z = clamp(P.pos.z + m.z, -PLAY_HALF, PLAY_HALF); }
  }
  for (const b of C.balls.values()) if (b !== held && b.mode !== 'kin' && Math.abs(b.pos.y - P.pos.y - 0.5) < b.radius + 0.5) {
    const dx = P.pos.x - b.pos.x, dz = P.pos.z - b.pos.z, d = Math.hypot(dx, dz), m = b.radius * 0.94 + T.KID_R;
    if (d < m - 0.01) { const l = d > 1e-4 ? 1 / d : 0; const e = Math.min(m - d, 3 * h); P.pos.x += (l ? dx * l : 1) * e; P.pos.z += dz * l * e; }
  }
  resolveStatics(P.pos, T.KID_R);
  P.vel.x = (P.pos.x - ox) / h; P.vel.z = (P.pos.z - oz) / h;
  const v = Math.hypot(P.vel.x, P.vel.z);
  if (sp > 0.1) P.yaw = turn(P.yaw, Math.atan2(C.want.x, C.want.z), 1 - Math.exp(-h * (ice ? 5 : C.carry ? 7 : 13)));
  C.stride += v * h;
  if (C.stride > 0.36) { // boot prints, left right left
    C.stride = 0; C.foot = -C.foot; const s = Math.sin(P.yaw), c = Math.cos(P.yaw);
    F.press(P.pos.x + c * 0.09 * C.foot, P.pos.z - s * 0.09 * C.foot, 0.13, 0.6);
  }
}
export function stepCarry(C: Core, h: number) {
  const c = C.carry!, b = c.ball, P = C.player, t = clamp(c.lift), e = t * t * (3 - 2 * t);
  const out = b.radius * 0.92 + 0.2, sx = Math.sin(P.yaw), sz = Math.cos(P.yaw);
  const x = P.pos.x + sx * out, z = P.pos.z + sz * out, low = restHeight(C, b, x, z), y = lerp(low, Math.max(low, P.pos.y + T.CHEST), e);
  const g = 1 - Math.exp(-h * 18);
  b.pos.x += (x - b.pos.x) * g + P.vel.x * h * (1 - g); b.pos.z += (z - b.pos.z) * g + P.vel.z * h * (1 - g); b.pos.y += (y - b.pos.y) * g;
  if (t > 0.3) for (const o of C.balls.values()) if (o !== b && o.mode !== 'kin') { // a belly full of snowball keeps you off the snowman
    const dx = b.pos.x - o.pos.x, dy = b.pos.y - o.pos.y, dz = b.pos.z - o.pos.z, m = (b.radius + o.radius) * 0.9, f = Math.sqrt(Math.max(0, m * m - dy * dy)), d = Math.hypot(dx, dz);
    if (d < f && d > 1e-4) { const s = Math.min(f - d, 2.5 * h) / d; P.pos.x += dx * s; P.pos.z += dz * s; b.pos.x += dx * s; b.pos.z += dz * s; }
  }
  qmul(qaxis(0, 1, 0, P.yaw - c.yaw0), c.q0, b.quat);
  b.vel.x = P.vel.x; b.vel.z = P.vel.z; b.vel.y = 0; C.pose(b);
}
