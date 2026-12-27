/** Sticking things on, and keeping them stuck while the snow moves under them. */
import { sampleSurface, SURF_N } from '../core/ballSurface';
import type { DecorInstance, V3 } from '../core/contracts';
import { DECOR } from '../core/decor';
import { groundHeight } from '../core/terrain';
import type { Core } from './core';
import { loosen } from './dynamics';
import { clamp, copy, norm, qalign, qaxis, qconj, qmul, rot, smooth, unrot, v3 } from './math';
import { localDir, DX, DY, DZ } from './surface';
import type { SimBall, SimDecor, SimStack } from './types';

const UP = v3(0, 1, 0), Y = v3();
/** Which way up each model sits; mirrors DECOR_META.frame in src/world/decor/meta.ts (checked by a test). Default 'surface'. */
type Frame = 'surface' | 'crown' | 'centre' | 'upright';
export const FRAME: Record<string, Frame | undefined> = { tophat: 'crown', beanie: 'crown', earmuffs: 'crown', bucket: 'crown', scarf: 'centre', lights: 'centre', umbrella: 'upright', birdie: 'upright' };
/** Where a mitten goes on the stick model, along its +Y. */
export const STICK_TIP = 0.36;
/** Snow lost under a prop (m) before it lets go. */
const depthOf = (q: SimDecor) => q.d.embed * 1.1 + (q.d.slot === 'hat' ? 0.16 : q.d.slot === 'neck' || q.d.slot === 'feet' ? 0.3 : 0.05);

export function attach(C: Core, def: string, ballId: number, point: V3, normal: V3, roll: number): DecorInstance {
  const d = DECOR.find((x) => x.id === def) ?? DECOR[0], P = C.player.pos;
  const q: SimDecor = {
    id: C.nextId++, def: d.id, ball: -1, localPos: v3(), localQuat: { x: 0, y: 0, z: 0, w: 1 }, pos: v3(point.x || 0, point.y || 0, point.z || 0), quat: { x: 0, y: 0, z: 0, w: 1 }, grip: 1,
    d, dir: v3(0, 1, 0), r0: 0, eroded: 0, holder: -1, hug: true, body: null, still: 0,
  };
  C.decor.set(q.id, q);
  let b = C.balls.get(ballId); if (!b || !Number.isFinite(point.x + point.y + point.z + normal.x + normal.y + normal.z)) { q.grip = 0; return q; }
  roll = Number.isFinite(roll) ? roll : 0;
  const s = C.stacks.get(b.stack), n = norm({ ...normal }), frame: Frame = FRAME[d.id] ?? 'surface'; let dir = localDir(b, point);
  const front = norm(v3(P.x - b.pos.x, 0, P.z - b.pos.z)), side = v3(point.x - b.pos.x, 0, point.z - b.pos.z), facing = Math.hypot(side.x, side.z) > 0.25 * b.radius ? norm(side) : front;
  let wq = frame === 'surface' ? qalign(n, Math.abs(n.y) > 0.92 ? front : UP, roll) : qalign(UP, frame === 'crown' ? front : facing, roll);
  if (frame === 'crown') { if (rot(b.quat, dir).y > 0.45) dir = unrot(b.quat, UP); else wq = qalign(n, UP, roll); } // a hat on a hip is a choice
  if (d.slot === 'neck' && s && s.joints.length) {
    // the joint nearest the point; the wearer is the upper ball so the scarf leaves with the head
    let k = 0, bd = 1e9; s.info.joints.forEach((j, i) => { const e = Math.abs(j.pos.y - point.y); if (e < bd) { bd = e; k = i; } });
    b = C.balls.get(s.info.joints[k].ball)!; q.holder = -2;
    if (frame === 'surface') { dir = unrot(b.quat, norm(v3(facing.x, -0.95, facing.z))); wq = qalign(facing, UP, roll); }
  } else if (d.slot === 'feet' && point.y - groundHeight(point.x, point.z) < 0.75) {
    if (s) b = C.balls.get(s.info.balls[0])!; // toes just clear of the snow at the front of the base
    const y = clamp((groundHeight(b.pos.x, b.pos.z) + C.field.depthAt(b.pos.x + facing.x * b.radius, b.pos.z + facing.z * b.radius) + 0.08 - b.pos.y) / b.radius, -0.8, 0), h = Math.sqrt(1 - y * y);
    dir = unrot(b.quat, v3(facing.x * h, y, facing.z * h)); wq = qalign(facing, UP, roll);
  } else if (d.slot === 'glove') {
    let best: SimDecor | null = null, bd = 0.6;
    for (const o of C.decor.values()) if (o.def === 'stick' && o.ball >= 0 && ![...C.decor.values()].some((g) => g.holder === o.id)) {
      const t = tip(o), e = Math.min(Math.hypot(t.x - point.x, t.y - point.y, t.z - point.z), Math.hypot(o.pos.x - point.x, o.pos.y - point.y, o.pos.z - point.z)); if (e < bd) { bd = e; best = o; }
    }
    if (best) { b = C.balls.get(best.ball)!; q.hug = false; q.holder = best.id; wq = qmul(best.quat, qaxis(0, 1, 0, roll)); }
  }
  if (frame === 'centre') { q.hug = false; dir = v3(0, 1, 0); }
  if (q.holder < 0) copy(q.dir, dir);
  q.ball = b.id; q.localQuat = qmul(qconj(b.quat), wq); q.r0 = q.hug ? b.radius * sampleSurface(b.surface, q.dir.x, q.dir.y, q.dir.z) : b.radius;
  track(C, q, b); C.weigh(b); dirtyCover(C, b); return q;
}
const tip = (o: SimDecor) => { rot(o.quat, UP, Y); return v3(o.pos.x + Y.x * STICK_TIP, o.pos.y + Y.y * STICK_TIP, o.pos.z + Y.z * STICK_TIP); };
/** A scarf also covers the shoulders below, so the whole stack re-bakes. */
function dirtyCover(C: Core, b: SimBall) {
  b.insul = b.hot = null; const s = C.stacks.get(b.stack);
  if (s) for (const i of s.info.balls) { const o = C.balls.get(i)!; o.insul = o.hot = null; }
}

/** Refresh local and world pose from the current surface. */
export function track(C: Core, q: SimDecor, b: SimBall) {
  const p = q.localPos;
  if (q.hug) { const r = b.radius * sampleSurface(b.surface, q.dir.x, q.dir.y, q.dir.z); p.x = q.dir.x * r; p.y = q.dir.y * r; p.z = q.dir.z * r; }
  else if (q.holder >= 0) { const o = C.decor.get(q.holder); if (o) { rot(o.localQuat, UP, Y); p.x = o.localPos.x + Y.x * STICK_TIP; p.y = o.localPos.y + Y.y * STICK_TIP; p.z = o.localPos.z + Y.z * STICK_TIP; } }
  rot(b.quat, p, q.pos); q.pos.x += b.pos.x; q.pos.y += b.pos.y; q.pos.z += b.pos.z; qmul(b.quat, q.localQuat, q.quat);
}
export function stepDecor(C: Core) {
  for (const q of C.decor.values()) {
    if (q.ball < 0) continue; const b = C.balls.get(q.ball); if (!b) { q.ball = -1; continue; }
    track(C, q, b);
    if (q.holder < 0) { const r = q.hug ? b.radius * sampleSurface(b.surface, q.dir.x, q.dir.y, q.dir.z) : b.radius; if (r > q.r0) q.r0 = r; else q.eroded = q.r0 - r; }
    const wet = clamp((b.wetness - 0.07) / 0.12), pull = Math.min(0.5, q.d.mass * q.d.reach * 0.9);
    q.grip = clamp(1 - q.eroded / depthOf(q) - wet * pull);
    if (q.grip <= 0.02) loosen(C, q);
  }
}
export function detach(C: Core, id: number) {
  const q = C.decor.get(id); if (!q) return;
  const b = C.balls.get(q.ball); q.ball = -1; if (q.body) C.world.removeRigidBody(q.body); C.decor.delete(id);
  for (const o of [...C.decor.values()]) if (o.holder === id && o.ball >= 0) loosen(C, o);
  if (b) { C.weigh(b); dirtyCover(C, b); }
}

/** What every decoration does to the snow around it, baked per texel. */
export function coverage(C: Core, b: SimBall) {
  const ins = (b.insul ??= new Float32Array(SURF_N)), hot = (b.hot ??= new Float32Array(SURF_N)); ins.fill(0); hot.fill(0);
  const add = (l: V3, cosEdge: number, i0: number, h0: number) => {
    for (let i = 0; i < SURF_N; i++) { const c = DX[i] * l.x + DY[i] * l.y + DZ[i] * l.z; if (c > cosEdge) { const k = smooth(cosEdge, cosEdge + (1 - cosEdge) * 0.5, c); ins[i] = Math.max(ins[i], i0 * k); hot[i] = Math.max(hot[i], h0 * k); } }
  };
  const s = C.stacks.get(b.stack);
  for (const q of C.decor.values()) {
    if (q.ball < 0) continue;
    if (q.d.slot === 'neck' && q.holder === -2) { // covers both sides of the joint
      const u = C.balls.get(q.ball)!; if (u.stack !== b.stack || !s || u.index < 1) continue;
      if (u === b) add(unrot(b.quat, v3(0, -1, 0)), 0.45, q.d.insulation, 0); else if (b.index === u.index - 1) add(unrot(b.quat, UP), 0.5, q.d.insulation, 0);
    } else if (q.ball === b.id && q.holder < 0) {
      if (q.def === 'lights') add(q.dir, -1.5, q.d.insulation, q.d.heat * 0.35);
      else add(q.dir, q.d.slot === 'hat' ? 0.45 : Math.cos(clamp(0.07 / b.radius, 0.12, 0.6)), q.d.insulation, q.d.heat);
    }
  }
}
export const neckCover = (C: Core, s: SimStack, joint: number) => { let k = 0; for (const q of C.decor.values()) if (q.holder === -2 && q.ball === s.info.balls[joint + 1]) k = Math.max(k, q.d.insulation); return k; };
