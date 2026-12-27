/** Balls that are on their own: rolling away, tumbling, hitting things, falling to bits. Plus debris and dropped decorations. */
import RAPIER from '@dimforge/rapier3d-compat';
import type { GameEvents, V3 } from '../core/contracts';
import { groundHeight, groundNormal, onPond, PLAY_HALF } from '../core/terrain';
import type { Core } from './core';
import { clamp, copy, len, norm, qcopy, unrot, v3 } from './math';
import { gather, restHeight, slopeAt } from './roll';
import { toughness } from './solver';
import { breakJoint, lift, settleOnGround } from './stacks';
import { dent, settle } from './surface';
import { T } from './tuning';
import type { SimBall, SimDecor } from './types';

const n = v3(), d = v3();
type Reason = GameEvents['ballBroke']['reason'];

/** Speed of impact (m/s) a ball survives. */
const survives = (b: SimBall) => 1.7 + 4.2 * toughness(b) - 0.7 * clamp(b.mass / 60);

/** A knock from direction `at` (world, from the ball centre). Returns true if the ball is gone. */
export function knock(C: Core, b: SimBall, dv: number, at: V3, reason: Reason, surface: 'snow' | 'wood' | 'ice' = 'snow'): boolean {
  if (dv < 0.6) return false;
  const pos = { x: b.pos.x + at.x * b.radius, y: b.pos.y + at.y * b.radius, z: b.pos.z + at.z * b.radius };
  if (C.time > b.bumpT) { b.bumpT = C.time + 0.12; C.emit('impact', { pos, strength: clamp((dv / 4) * (0.5 + b.mass / 60)), surface }); }
  if (dv < 1) return false;
  for (const f of C.fused) if (f.a === b || f.b === b) f.t = 0;
  for (const q of [...C.decor.values()]) if (q.ball === b.id && C.rng() < (dv - 1.4) * 0.35 * (1.3 - q.grip)) loosen(C, q);
  const k = dv / survives(b);
  if (k > 1) { shatter(C, b, b.dropped ? 'drop' : reason); return true; }
  b.integrity = Math.max(0.2, b.integrity - 0.45 * k * k); b.crack = Math.max(b.crack, 0.5 * k * k);
  dent(b, unrot(b.quat, at, d), 0.05 * k, 0.72, 0.5); settle(b); return false;
}

export function shatter(C: Core, b: SimBall, reason: Reason) {
  if (!C.balls.has(b.id)) return;
  if (C.push?.ball === b) C.push = null; if (C.carry?.ball === b) C.carry = null; if (C.ramp?.ball === b) C.ramp = null;
  const s = C.stacks.get(b.stack);
  if (s && b.index < s.info.balls.length - 1) breakJoint(C, s, b.index);
  lift(C, b);
  for (const f of C.fused) if (f.a === b || f.b === b) f.t = 0;
  flushFused(C, 0);
  for (const q of [...C.decor.values()]) if (q.ball === b.id) loosen(C, q);
  const k = Math.min(16, 6 + Math.round(b.mass / 5));
  for (let i = 0; i < k; i++) {
    const a = C.rng() * 6.283, y = C.rng() * 1.6 - 0.8, h = Math.sqrt(1 - y * y), r = b.radius * (0.16 + 0.26 * C.rng()), sp = 0.6 + 1.4 * C.rng();
    chunk(C, v3(b.pos.x + Math.cos(a) * h * b.radius * 0.6, b.pos.y + y * b.radius * 0.6, b.pos.z + Math.sin(a) * h * b.radius * 0.6),
      v3(b.vel.x * 0.6 + Math.cos(a) * h * sp, Math.max(0, b.vel.y * 0.2) + 0.5 + C.rng() * 1.4, b.vel.z * 0.6 + Math.sin(a) * h * sp), r, b.wetness);
  }
  C.field.give(b.pos.x, b.pos.z, Math.max(0.3, b.radius * 1.8), b.mass * 0.8, b.wetness);
  C.world.removeRigidBody(b.body); C.balls.delete(b.id);
  C.emit('ballBroke', { ball: b.id, pos: { ...b.pos }, radius: b.radius, reason });
}
const normQ = (q: SimBall['quat']) => { const l = Math.hypot(q.x, q.y, q.z, q.w) || 1; return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l }; };
export function chunk(C: Core, pos: V3, vel: V3, radius: number, wetness: number) {
  if (C.debris.length >= 72) { C.debris.shift(); C.debrisVel.shift(); }
  C.debris.push({ pos, quat: normQ({ x: C.rng() - 0.5, y: C.rng() - 0.5, z: C.rng() - 0.5, w: 0.7 }), radius, life: 5 + 4 * C.rng(), wetness }); C.debrisVel.push(vel);
}

export function stepDebris(C: Core, dt: number) {
  for (let i = C.debris.length - 1; i >= 0; i--) {
    const c = C.debris[i], v = C.debrisVel[i]; c.life -= dt;
    if (c.life <= 0) { C.debris.splice(i, 1); C.debrisVel.splice(i, 1); continue; }
    v.y -= 9.81 * dt; c.pos.x += v.x * dt; c.pos.y += v.y * dt; c.pos.z += v.z * dt;
    const y = groundHeight(c.pos.x, c.pos.z) + C.field.depthAt(c.pos.x, c.pos.z) * 0.7 + c.radius * 0.6;
    if (c.pos.y < y) { c.pos.y = y; v.y = Math.abs(v.y) > 0.8 ? Math.abs(v.y) * 0.22 : 0; const f = Math.exp(-dt * 9); v.x *= f; v.z *= f; }
    const sp = Math.hypot(v.x, v.z), a = (sp * dt) / Math.max(0.02, c.radius) / 2, q = c.quat, ax = v.z / (sp || 1), az = -v.x / (sp || 1);
    if (sp > 0.05) qcopy(q, normQ({ x: q.x + a * (ax * q.w - az * q.y), y: q.y + a * (az * q.x - ax * q.z), z: q.z + a * (az * q.w + ax * q.y), w: q.w - a * (ax * q.x + az * q.z) }));
  }
}

function flushFused(C: Core, h: number) {
  for (let i = C.fused.length - 1; i >= 0; i--) { const f = C.fused[i]; f.t -= h; if (f.t <= 0) { C.world.removeImpulseJoint(f.j, true); C.fused.splice(i, 1); } }
}

/** After each Rapier step: snow contact, rolling and impacts for free balls. */
export function stepFree(C: Core, h: number) {
  if (C.fused.length) flushFused(C, h);
  for (const b of C.balls.values()) if (b.mode === 'dyn') {
    const v = b.body.linvel(), ox = b.pos.x, oz = b.pos.z; C.readPose(b);
    const jx = v.x - b.vel.x, jy = v.y - (b.vel.y - 9.81 * h), jz = v.z - b.vel.z, jolt = Math.hypot(jx, jy, jz);
    if (!Number.isFinite(jolt)) { b.body.setLinvel(v3(), true); continue; }
    let vx = v.x, vy = v.y, vz = v.z; const sp0 = Math.hypot(vx, vy, vz); if (sp0 > 9) { vx *= 9 / sp0; vy *= 9 / sp0; vz *= 9 / sp0; }
    const L = PLAY_HALF; if (Math.abs(b.pos.x) > L) { b.pos.x = clamp(b.pos.x, -L, L); vx *= -0.2; } if (Math.abs(b.pos.z) > L) { b.pos.z = clamp(b.pos.z, -L, L); vz *= -0.2; }
    if (jolt > 0.8 && b.still > 0.03 && knock(C, b, jolt, norm(v3(-jx, -jy, -jz)), 'impact', 'wood')) continue;
    b.still += h; // time since release
    const y = restHeight(C, b, b.pos.x, b.pos.z); let grounded = false;
    if (b.pos.y <= y + 0.004) {
      grounded = true; groundNormal(b.pos.x, b.pos.z, n);
      const vn = vx * n.x + vy * n.y + vz * n.z, ice = onPond(b.pos.x, b.pos.z);
      if (vn < 0) {
        vx -= n.x * vn; vy -= n.y * vn; vz -= n.z * vn; b.vel.x = vx; b.vel.y = vy; b.vel.z = vz;
        if (knock(C, b, -vn, v3(-n.x, -n.y, -n.z), 'impact', ice ? 'ice' : 'snow')) continue;
      }
      b.pos.y += (y - b.pos.y) * Math.min(1, h * (C.fused.length ? 8 : 25));
      const sp = Math.hypot(vx, vy, vz), slow = Math.min(sp, (T.FREE_RESIST * (ice ? 0.3 : 1) + T.FREE_DRAG * sp * sp) * h), k = sp > 1e-5 ? 1 - slow / sp : 0;
      // part of the downhill pull goes into spin, not speed
      const gx = 9.81 * n.x * n.y * h * -0.28, gz = 9.81 * n.z * n.y * h * -0.28; vx = vx * k + gx; vy *= k; vz = vz * k + gz;
      const w = b.body.angvel(), m = Math.min(1, h * 10), r = b.radius;
      b.body.setAngvel({ x: w.x + (vz / r - w.x) * m, y: w.y * (1 - m), z: w.z + (-vx / r - w.z) * m }, true);
      gather(C, b, b.pos.x - ox, b.pos.z - oz, 0.6);
    }
    b.vel.x = vx; b.vel.y = vy; b.vel.z = vz; b.body.setLinvel(b.vel, true); b.body.setTranslation(b.pos, true);
    if (grounded && Math.hypot(vx, vz) < 0.07 && slopeAt(b.pos.x, b.pos.z) <= T.REST_SLOPE && !C.fused.some((f) => f.a === b || f.b === b)) {
      b.surfAcc += h; if (b.surfAcc > 0.18) { b.surfAcc = 0; settleOnGround(C, b); continue; }
    } else b.surfAcc = 0;
    if (b.colR < b.radius * 0.93 && b.still > 0.25) { b.colR = Math.min(b.radius * 0.94, b.colR + h * 0.25); b.col.setRadius(b.colR); }
  }
}

/** Knock a decoration off its ball. */
export function loosen(C: Core, q: SimDecor) {
  if (q.ball < 0) return; const b = C.balls.get(q.ball); q.ball = -1; q.grip = 0; q.still = 0;
  const up = v3(2 * (q.quat.x * q.quat.y - q.quat.w * q.quat.z), 1 - 2 * (q.quat.x ** 2 + q.quat.z ** 2), 2 * (q.quat.y * q.quat.z + q.quat.w * q.quat.x));
  const B = C.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(q.pos.x + up.x * 0.05, q.pos.y + up.y * 0.05, q.pos.z + up.z * 0.05).setRotation(q.quat).setAngularDamping(1.5).setLinearDamping(0.2));
  // collides with nothing in Rapier: snow contact is handled below, and tiny props wedged in a stack would only jitter
  C.world.createCollider(RAPIER.ColliderDesc.ball(0.05).setMass(Math.max(0.05, q.d.mass)).setCollisionGroups(0), B);
  B.setLinvel({ x: (b?.vel.x ?? 0) + up.x * 0.7, y: (b?.vel.y ?? 0) + 0.3, z: (b?.vel.z ?? 0) + up.z * 0.7 }, true);
  B.setAngvel({ x: (C.rng() - 0.5) * 6, y: (C.rng() - 0.5) * 4, z: (C.rng() - 0.5) * 6 }, true); q.body = B;
  for (const o of [...C.decor.values()]) if (o.holder === q.id && o.ball >= 0) loosen(C, o);
  if (b) { C.weigh(b); b.insul = b.hot = null; }
  C.emit('decorFell', { decor: q.id, pos: { ...q.pos } });
}
export function stepLooseDecor(C: Core, h: number) {
  for (const q of C.decor.values()) if (q.body) {
    const B = q.body, p = B.translation(), v = B.linvel();
    if (!Number.isFinite(p.x + p.y + p.z)) { C.world.removeRigidBody(B); q.body = null; continue; }
    let { x, y, z } = p;
    for (const b of C.balls.values()) { // slide off the snowman rather than through it
      const dx = x - b.pos.x, dy = y - b.pos.y, dz = z - b.pos.z, r = Math.hypot(dx, dy, dz), m = b.radius + 0.03;
      if (r >= m || r < 1e-4) continue;
      x = b.pos.x + (dx / r) * m; y = b.pos.y + (dy / r) * m; z = b.pos.z + (dz / r) * m;
      const vn = (v.x * dx + v.y * dy + v.z * dz) / r; if (vn < 0) { v.x -= (dx / r) * vn; v.y -= (dy / r) * vn; v.z -= (dz / r) * vn; }
    }
    x = clamp(x, -PLAY_HALF, PLAY_HALF); z = clamp(z, -PLAY_HALF, PLAY_HALF);
    const g = groundHeight(x, z) + C.field.depthAt(x, z) * 0.85 + 0.03;
    if (y < g) { y = g; v.y = v.y < -1.2 ? -0.2 * v.y : 0; const f = Math.exp(-h * 10); v.x *= f; v.z *= f; const w = B.angvel(); B.setAngvel({ x: w.x * f, y: w.y * f, z: w.z * f }, true); if (len(v) < 0.25) q.still += h; }
    B.setTranslation({ x, y, z }, true); B.setLinvel(v, true); copy(q.pos, { x, y, z }); qcopy(q.quat, B.rotation());
    if (q.still > 0.4) { C.world.removeRigidBody(B); q.body = null; }
  }
}
