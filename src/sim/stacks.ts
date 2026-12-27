/** Building, holding up and losing snowmen. */
import RAPIER from '@dimforge/rapier3d-compat';
import type { PlacementPreview, V3 } from '../core/contracts';
import { groundHeight } from '../core/terrain';
import { stickiness } from '../core/day';
import type { Core } from './core';
import { clamp, copy, lerp, qcopy, qlean, qmul, qconj, rot, unrot, v3 } from './math';
import { newSolved, seatDir, solve } from './solver';
import { restHeight, slopeAt } from './roll';
import { resolveStatics } from './statics';
import { T } from './tuning';
import type { SimBall, SimJoint, SimStack } from './types';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const members = (C: Core, s: SimStack) => s.info.balls.map((i) => C.balls.get(i)!);
export const stackBalls = members;

export function newJoint(dir: V3): SimJoint {
  return { dir, bond: T.BOND_START, collar: 0, collarKg: 0, erode: 0, crack: 0, over: 0, said: 0, creep: v3(), low0: null, rapier: null, a: v3(), q: { ...ID } };
}
/** A ball that has come to rest on the ground is a one-ball stack. Stack id = base ball id. */
export function settleOnGround(C: Core, b: SimBall) {
  b.state = 'free'; b.vel.x = b.vel.y = b.vel.z = 0; C.setMode(b, 'rest'); b.index = 0; b.stack = b.id; b.dropped = false; b.ease = null; b.crack = 0;
  C.stacks.set(b.id, {
    info: { id: b.id, balls: [b.id], joints: [], height: 0, mass: b.mass, decorMass: 0, stability: 1, lean: v3(), weakest: -1, crush: 0, shade: 0 },
    joints: [], anchor: null, ax: b.pos.x, az: b.pos.z, ay: b.pos.y, aq: { ...ID }, shock: 0, crush: 0, solved: newSolved(),
  });
  C.pose(b); describe(C, C.stacks.get(b.id)!);
}
/** Take a lone resting ball off the books so it can be moved. */
export function lift(C: Core, b: SimBall): boolean {
  const s = C.stacks.get(b.stack);
  if (s && s.info.balls.length > 1) {
    if (s.info.balls.at(-1) !== b.id) return false;
    detachTop(C, s);
  } else if (s) C.stacks.delete(s.info.id);
  b.stack = -1; b.index = 0; b.crack = 0; b.ease = null; return true;
}
function detachTop(C: Core, s: SimStack) {
  const id = s.info.balls.pop()!, j = s.joints.pop()!, b = C.balls.get(id)!;
  dropRapier(C, j); b.stack = -1; b.index = 0; b.crack = 0;
  if (s.info.balls.length === 1) toLone(C, s); else describe(C, s);
}
function dropRapier(C: Core, j: SimJoint) { if (j.rapier) { C.world.removeImpulseJoint(j.rapier, true); j.rapier = null; } }
/** Back to a single resting ball after losing everything above it. */
function toLone(C: Core, s: SimStack) {
  const b = C.balls.get(s.info.balls[0])!;
  if (s.anchor) { C.world.removeImpulseJoint(s.anchor, true); s.anchor = null; }
  settleOnGround(C, b); // replaces the record, same id
}

export function topSeat(C: Core, s: SimStack) { const b = C.balls.get(s.info.balls.at(-1)!)!; return b; }

const extra = { balls: [] as SimBall[], joints: [] as SimJoint[] };
/** Analysis of `up` seated on stack s at a horizontal offset from the top ball's axis, without touching anything. */
function rehearse(C: Core, s: SimStack, up: SimBall, ox: number, oz: number) {
  const lo = topSeat(C, s), j = newJoint(seatDir(lo, up, up.quat, ox, oz)), keep = { ...up.q0 };
  // seat direction is stored lean-free: undo the lean the top ball has already taken on
  const L = s.info.balls.length > 1 ? C.solvedFor(s).tilt[s.info.balls.length - 1] : ZERO; rot(qlean(-L.x, -L.z), j.dir, j.dir);
  if (s.info.balls.length === 1) qcopy(lo.q0, lo.quat);
  qcopy(up.q0, up.quat); extra.balls = [...members(C, s), up]; extra.joints = [...s.joints, j];
  solve(C.ghost, extra.balls, extra.joints, s.ax, s.ay, s.az); qcopy(up.q0, keep);
  return j;
}
const ZERO = v3();
const aims = new WeakMap<PlacementPreview, { x: number; z: number; ball: number }>();

export function preview(C: Core, up: SimBall, aimX: number, aimZ: number, maxSeat = T.CARRY_SEAT_MAX, reachFree = false, ground = false): PlacementPreview {
  const P = C.player.pos, out: PlacementPreview = { valid: false, reason: 'tooFar', stack: -1, pos: v3(aimX, 0, aimZ), offset: 0, predictedStability: 0, bond: 0 };
  if (!Number.isFinite(aimX + aimZ)) { out.pos = { ...up.pos }; return out; }
  let best: SimStack | null = null, bd = 1e9;
  if (!ground) for (const s of C.stacks.values()) {
    const t = topSeat(C, s), d = Math.hypot(aimX - t.pos.x, aimZ - t.pos.z);
    if (t !== up && !t.ease && d < Math.max(0.5, t.radius * 1.05 + 0.18) && d < bd) { bd = d; best = s; }
  }
  if (!best) {
    const p = v3(aimX, 0, aimZ); resolveStatics(p, up.radius);
    for (const o of C.balls.values()) if (o !== up) { const dx = p.x - o.pos.x, dz = p.z - o.pos.z, d = Math.hypot(dx, dz) || 1e-3, m = (o.radius + up.radius) * 0.99; if (d < m && o.pos.y - groundHeight(p.x, p.z) < o.radius + up.radius) { p.x = o.pos.x + (dx / d) * m; p.z = o.pos.z + (dz / d) * m; } }
    p.y = restHeight(C, up, p.x, p.z); out.pos = p; out.predictedStability = 1; out.bond = 1;
    if (Math.hypot(p.x - P.x, p.z - P.z) <= T.REACH + 0.6 + up.radius) { out.valid = true; out.reason = ''; }
    aims.set(out, { x: p.x, z: p.z, ball: up.id }); return out;
  }
  const lo = topSeat(C, best); let ox = aimX - lo.pos.x, oz = aimZ - lo.pos.z; const d = Math.hypot(ox, oz), cap = 0.72 * lo.radius;
  if (d > cap) { ox *= cap / d; oz *= cap / d; }
  const n = best.info.balls.length, g = C.ghost; rehearse(C, best, up, ox, oz);
  out.stack = best.info.id; copy(out.pos, g.pos[n]); out.offset = Math.hypot(ox, oz); out.predictedStability = g.stability; out.bond = g.strength[n - 1];
  aims.set(out, { x: ox, z: oz, ball: up.id });
  const seat = g.contact[n - 1].y - groundHeight(best.ax, best.az) - Math.min(0.12, C.field.depthAt(P.x, P.z) * 0.4); // the kid stands on snow too
  if (!reachFree && Math.hypot(lo.pos.x - P.x, lo.pos.z - P.z) > lo.radius + up.radius + T.REACH) out.reason = 'tooFar';
  else if (up.radius > lo.radius * 2.6) out.reason = 'tooBig';
  else if (n >= T.MAX_STACK || seat > maxSeat) out.reason = 'tooHigh';
  else { out.valid = true; out.reason = ''; }
  return out;
}

/** Commit a preview for ball `up` (already in hand). */
export function commit(C: Core, up: SimBall, p: PlacementPreview, quick = false): boolean {
  if (!p.valid) return false;
  const aim = aims.get(p), s = C.stacks.get(p.stack);
  if (p.stack < 0 || !s) {
    if (p.stack >= 0 || !Number.isFinite(p.pos.x + p.pos.z)) return false;
    up.ease = { t: 0, from: { ...up.pos }, to: { ...p.pos }, stackDrop: 0 }; up.state = 'free'; up.stack = -1; return true;
  }
  if (s.info.balls.length >= T.MAX_STACK || s.info.balls.includes(up.id)) return false;
  const lo = topSeat(C, s), ox = aim && aim.ball === up.id ? aim.x : p.pos.x - lo.pos.x, oz = aim && aim.ball === up.id ? aim.z : p.pos.z - lo.pos.z;
  const j = rehearse(C, s, up, ox, oz), n = s.info.balls.length;
  if (n === 1) qcopy(lo.q0, lo.quat);
  qcopy(up.q0, up.quat); j.low0 = { ...C.ghost.low[n - 1] };
  s.info.balls.push(up.id); s.joints.push(j);
  up.state = 'stacked'; up.stack = s.info.id; up.index = n; lo.state = 'stacked'; up.ease = { t: quick ? 0.9 : 0, from: { ...up.pos }, to: { ...p.pos }, stackDrop: Math.hypot(ox, oz) };
  describe(C, s); return true;
}

/** Refresh StackInfo from the solver. */
export function describe(C: Core, s: SimStack) {
  const bs = members(C, s), o = C.solvedFor(s, true), I = s.info; let dm = 0;
  while (I.joints.length > s.joints.length) I.joints.pop();
  for (let i = 0; i < s.joints.length; i++) {
    const j = s.joints[i], q = (I.joints[i] ??= { ball: 0, pos: v3(), contactRadius: 0, strength: 0, load: 0, offset: 0, collar: 0 });
    q.ball = I.balls[i + 1]; copy(q.pos, o.contact[i]); q.contactRadius = o.a[i]; q.strength = o.strength[i]; q.load = o.load[i] * (1 + s.shock); q.offset = o.offset[i]; q.collar = j.collar;
  }
  let m = 0; for (const b of bs) { m += b.loadMass; dm += b.loadMass - b.mass; } for (const j of s.joints) m += j.collarKg;
  const top = o.pos[bs.length - 1], tb = bs[bs.length - 1], l = o.tilt[bs.length - 1];
  I.mass = m; I.decorMass = dm; I.height = top.y + tb.radius * tb.sMax * 0.985 - groundHeight(s.ax, s.az);
  I.stability = o.stability; I.weakest = o.worst; I.crush = o.crush; I.lean.x = l.x; I.lean.y = 0; I.lean.z = l.z;
}

const _p = v3(), _q = { ...ID };
/** Keep a Rapier fixed joint on a (slowly moving) target pose without re-creating it. */
function hold(C: Core, j: { rapier: RAPIER.ImpulseJoint | null; a: V3; q: SimBall['quat'] }, A: RAPIER.RigidBody, B: RAPIER.RigidBody, p: V3, q: SimBall['quat']) {
  if (!j.rapier) { j.rapier = C.world.createImpulseJoint(RAPIER.JointData.fixed(p, q, ZERO, ID), A, B, true); j.rapier.setContactsEnabled(false); copy(j.a, p); qcopy(j.q, q); return; }
  if (Math.abs(p.x - j.a.x) + Math.abs(p.y - j.a.y) + Math.abs(p.z - j.a.z) > 2e-4 || Math.abs(q.x * j.q.w - q.w * j.q.x) + Math.abs(q.y - j.q.y) + Math.abs(q.z - j.q.z) > 2e-4) {
    j.rapier.setAnchor1(p); j.rapier.setFrameX1(q); copy(j.a, p); qcopy(j.q, q); A.wakeUp(); B.wakeUp();
  }
}

/** One frame of holding a stack up: loads, cracks, creep, easing balls into place. dh = hours elapsed. */
export function stepStack(C: Core, s: SimStack, dt: number, dh: number) {
  const bs = members(C, s), base = bs[0], n = bs.length, air = C.day?.airTemp ?? 0;
  const wantY = restHeight(C, base, s.ax, s.az); // sinks with the snow under it, eases so nothing pops
  s.ay += (Math.min(wantY, s.ay + 0.02) - s.ay) * (1 - Math.exp(-dt * 3));
  if (n === 1) {
    base.pos.x = s.ax; base.pos.z = s.az;
    if (Math.abs(base.pos.y - s.ay) > 1e-4) { base.pos.y = s.ay; C.pose(base); }
    describe(C, s);
    if (slopeAt(s.ax, s.az) > T.REST_SLOPE) { lift(C, base); C.setMode(base, 'dyn'); } // the sledding hill takes it back
    return;
  }
  s.shock *= Math.exp(-dt * 5); if (s.shock < 0.01) s.shock = 0;
  describe(C, s);
  const o = C.solvedFor(s), warm = clamp(air / 4), pace = Math.max(dt, Math.min(dh * 8, dt * 6)); // a timelapse cracks faster too
  let easing = false;
  for (let i = 0; i < n; i++) {
    const b = bs[i], t = o.tilt[i]; qmul(qlean(t.x, t.z), b.q0, _q);
    if (b.ease) {
      easing = true; b.ease.t = Math.min(1, b.ease.t + dt / 0.24); const e = b.ease.t, k = e * e * (3 - 2 * e), up = Math.sin(Math.min(1, e) * Math.PI) * 0.07;
      C.setMode(b, 'kin'); b.pos.x = lerp(b.ease.from.x, o.pos[i].x, k); b.pos.z = lerp(b.ease.from.z, o.pos[i].z, k); b.pos.y = lerp(b.ease.from.y, o.pos[i].y, Math.min(1, k * 1.15)) + up; qcopy(b.quat, _q); C.pose(b);
      if (e >= 1) {
        copy(b.pos, o.pos[i]); C.pose(b); const off = b.ease.stackDrop; b.ease = null;
        C.emit('stacked', { ball: b.id, index: i, pos: { ...o.contact[i - 1] }, offset: off }); C.emit('impact', { pos: { ...o.contact[i - 1] }, strength: clamp(0.25 + b.mass / 50), surface: 'snow' });
      }
      continue;
    }
    if (i === 0) {
      if (b.mode !== 'joint') { copy(b.pos, o.pos[0]); C.pose(b); C.setMode(b, 'joint'); b.body.setAdditionalSolverIterations(4); }
      const h = { rapier: s.anchor, a: s.aPos ??= v3(), q: s.aq }; hold(C, h, C.anchor, b.body, o.pos[0], _q); s.anchor = h.rapier;
    } else {
      const lo = bs[i - 1], j = s.joints[i - 1];
      if (b.mode !== 'joint') { copy(b.pos, o.pos[i]); qcopy(b.quat, _q); C.pose(b); C.setMode(b, 'joint'); b.body.setAdditionalSolverIterations(4); }
      const lq = qmul(qlean(o.tilt[i - 1].x, o.tilt[i - 1].z), lo.q0);
      _p.x = o.pos[i].x - o.pos[i - 1].x; _p.y = o.pos[i].y - o.pos[i - 1].y; _p.z = o.pos[i].z - o.pos[i - 1].z;
      hold(C, j, lo.body, b.body, unrot(lq, _p, _p), qmul(qconj(lq), _q));
    }
  }
  if (easing) return;
  for (let i = 0; i < n - 1; i++) {
    const j = s.joints[i], load = o.load[i] * (1 + s.shock), up = bs[i + 1];
    j.bond = clamp(j.bond + dh * (air < 0 ? T.BOND_COLD : T.BOND_WARM), 0, 1);
    const b = o.bend[i], bl = Math.hypot(b.x, b.z);
    if (bl > 1e-4) { const c = T.CREEP * dh * Math.min(2, load * load) * (0.4 + warm); j.creep.x += (b.x / bl) * c; j.creep.z += (b.z / bl) * c; }
    if (load > 1) {
      j.over += pace;
      if (j.over > T.CRACK_GRACE) j.crack += (pace / T.CRACK_TIME) * clamp(0.8 + 0.35 * (load - 1), 0.8, 1.5);
      for (const t of [0.05, 0.25, 0.45, 0.65, 0.85]) if (j.crack >= t && j.said < t) { j.said = t; C.emit('crack', { ball: up.id, pos: { ...o.contact[i] }, severity: clamp(j.crack) }); }
    } else { j.over = 0; j.crack = Math.max(0, j.crack - dt * 0.06); j.said = Math.min(j.said, j.crack); }
    up.crack = clamp(j.crack);
    if (j.crack >= 1) { breakJoint(C, s, i, o); return; }
  }
  if (o.crush > 1) {
    s.crush += (pace / T.CRACK_TIME) * clamp(0.8 + 0.4 * (o.crush - 1), 0.8, 1.8); const b = bs[o.crushAt]; b.crack = Math.max(b.crack, clamp(s.crush));
    if (Math.floor(s.crush * 5) !== Math.floor((s.crush - pace / T.CRACK_TIME) * 5)) C.emit('crack', { ball: b.id, pos: { ...b.pos }, severity: clamp(s.crush) });
    if (s.crush >= 1) { const k = o.crushAt; if (k < n - 1) breakJoint(C, s, k, o); C.shatter(b, 'crush'); }
  } else { s.crush = Math.max(0, s.crush - dt * 0.06); base.crack = clamp(s.crush); }
}

/** Joint i lets go: everything above becomes a real tumbling pile. */
export function breakJoint(C: Core, s: SimStack, i: number, o = C.solvedFor(s)) {
  const above = s.info.balls.splice(i + 1).map((id) => C.balls.get(id)!), js = s.joints.splice(i), at = { ...o.contact[i] };
  const bx = o.bend[i].x, bz = o.bend[i].z, bl = Math.hypot(bx, bz); let dx = bx / (bl || 1), dz = bz / (bl || 1), mass = 0;
  if (bl < 1e-3) { const a = C.rng() * 6.28; dx = Math.cos(a); dz = Math.sin(a); }
  dropRapier(C, js[0]);
  const lo = C.balls.get(s.info.balls[i])!;
  above.forEach((b, k) => {
    mass += b.loadMass; b.stack = -1; b.index = 0; b.state = 'free'; b.crack = 0; b.ease = null;
    const v = 0.35 + 0.25 * k; b.vel.x = dx * v; b.vel.y = 0; b.vel.z = dz * v; b.mode = 'joint'; C.setMode(b, 'dyn');
    b.body.setAngvel({ x: dz * 0.9, y: 0, z: -dx * 0.9 }, true);
    // shrink the contact sphere so the overlap of a squashed seat does not fire the ball into orbit
    const u = k ? above[k - 1] : lo, d = Math.hypot(b.pos.x - u.pos.x, b.pos.y - u.pos.y, b.pos.z - u.pos.z);
    b.colR = Math.max(0.3 * b.radius, Math.min(b.radius * 0.94, d - u.colR - 0.003)); b.col.setRadius(b.colR);
    const j = js[k + 1]; if (j?.rapier) { C.fused.push({ j: j.rapier, a: b, b: above[k + 1], t: 1.3 }); j.rapier = null; }
  });
  C.emit('jointBroke', { ball: above[0].id, pos: at }); C.emit('collapse', { pos: at, mass, ballsLost: above.length });
  if (s.info.balls.length === 1) toLone(C, s); else describe(C, s);
}

export function packJoint(C: Core, s: SimStack, i: number, kg: number, wet: number): number {
  const j = s.joints[i], o = C.solvedFor(s, true), st = 0.35 + 0.65 * stickiness(wet);
  if (!(kg > 0)) return j.collar;
  const add = (kg * st) / (T.COLLAR_KG * Math.max(0.05, o.a[i])); j.collarKg += kg * st * Math.min(1, (1 - j.collar) / Math.max(add, 1e-6));
  j.collar = clamp(j.collar + add * (1 - 0.4 * j.collar)); j.crack = Math.max(0, j.crack - 0.45 * st); j.said = Math.min(j.said, j.crack); j.over = 0; j.erode *= 1 - 0.4 * st;
  describe(C, s); C.emit('jointPacked', { ball: s.info.balls[i + 1], pos: { ...o.contact[i] }, strength: C.solvedFor(s).strength[i] });
  return j.collar;
}
