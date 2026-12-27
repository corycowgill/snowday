import RAPIER from '@dimforge/rapier3d-compat';
import type { Bus, CreateSim, PlacementPreview, SimApi, StackInfo, V3 } from '../core/contracts';
import { DAYS, dayStateAt, type DayConfig, type DayState } from '../core/day';
import { Core } from './core';
import { attach, detach, stepDecor } from './decorate';
import { shatter, stepDebris, stepFree, stepLooseDecor } from './dynamics';
import { flattenTop, pat, raycast, scoop, shave, startBall } from './hands';
import { clamp, finite } from './math';
import { stepMelt } from './melt';
import { DZ, settle } from './surface';
import { T } from './tuning';
import { liftInfo, stepCarry, stepWalk } from './player';
import { beginRamp, cancelRamp, driveRamp, stepRamp } from './ramp';
import { restHeight, stepPush } from './roll';
import { commit, lift, packJoint, preview, settleOnGround, stepStack } from './stacks';
import type { SimBall } from './types';

let ready: Promise<void> | null = null;

class Sim implements SimApi {
  private C: Core; private scoopWet = 0.03; private dead = false; private infos = new Map<number, StackInfo>();
  constructor(bus: Bus) { this.C = new Core(bus); this.C.shatter = (b, r) => shatter(this.C, b, r); this.C.reset(DAYS[0]); }
  get field() { return this.C.field; } get balls() { return this.C.balls; } get decor() { return this.C.decor; }
  get debris() { return this.C.debris; } get player() { return this.C.player; }
  get stacks() { // same Map object every time, kept in step with the internal records
    const m = this.infos; for (const k of m.keys()) if (!this.C.stacks.has(k)) m.delete(k);
    for (const [k, s] of this.C.stacks) if (m.get(k) !== s.info) m.set(k, s.info);
    return m;
  }

  reset(day: DayConfig) { this.dead = false; this.scoopWet = day.snowWetness; this.C.reset(day); this.infos.clear(); }

  step(dt: number, day: DayState) {
    const C = this.C; if (this.dead || !(dt > 0) || !Number.isFinite(dt) || !Number.isFinite(day.hour)) return; dt = Math.min(dt, 0.1);
    if (!Number.isFinite(C.hour)) for (let t = day.config.startHour; t < day.hour; t += 0.1) C.chill = Math.max(0, C.chill - (0.1 * Math.max(0, dayStateAt(day.config, t).airTemp)) / T.CHILL); // joined mid-day
    const dh = Number.isFinite(C.hour) ? clamp(day.hour - C.hour, 0, 1) : 0; C.hour = day.hour; C.day = day;
    C.field.evolve(dt, day);
    if (dh > 0) stepMelt(C, day, dt, dh);
    for (const s of [...C.stacks.values()]) if (C.stacks.get(s.info.id) === s) stepStack(C, s, dt, dh);
    const n = Math.max(1, Math.ceil(dt * 60 - 0.05)), h = dt / n;
    for (let i = 0; i < n; i++) {
      C.time += h; const fast = 1 - Math.exp(-h * 14);
      if (C.push) { stepPush(C, h); C.footing(fast); C.syncKid(); }
      else if (C.ramp) stepRamp(C, h);
      else { stepWalk(C, h); C.footing(fast); C.syncKid(); }
      if (C.carry) stepCarry(C, h);
      for (const b of C.balls.values()) if (b.ease && b.stack < 0) this.easeDown(b, h);
      C.world.timestep = h; C.world.step();
      for (const b of C.balls.values()) if (b.mode === 'joint') C.readPose(b);
      stepFree(C, h); stepLooseDecor(C, h);
    }
    stepDecor(C); stepDebris(C, dt);
  }
  /** Set-down onto the ground. */
  private easeDown(b: SimBall, h: number) {
    const C = this.C, e = b.ease!; e.t = Math.min(1, e.t + h / 0.26); const k = e.t * e.t * (3 - 2 * e.t), y = restHeight(C, b, e.to.x, e.to.z);
    b.pos.x = e.from.x + (e.to.x - e.from.x) * k; b.pos.z = e.from.z + (e.to.z - e.from.z) * k; b.pos.y = e.from.y + (y - e.from.y) * k; C.pose(b);
    if (e.t >= 1) { settleOnGround(C, b); C.emit('impact', { pos: { x: b.pos.x, y: b.pos.y - b.radius, z: b.pos.z }, strength: clamp(0.15 + b.mass / 80), surface: 'snow' }); }
  }

  movePlayer(vx: number, vz: number) { if (finite(vx, vz)) { this.C.want.x = vx; this.C.want.z = vz; } }
  teleportPlayer(x: number, z: number, yaw: number) { if (finite(x, z, yaw)) { this.endPush(); this.C.teleport(x, z, yaw); } }
  scoop(x: number, z: number, radius: number) { const s = scoop(this.C, x, z, radius); if (s.kg > 0) this.scoopWet = s.wet; return s.kg; }
  startBall(x: number, z: number) { return this.busy() ? { ball: null, reason: 'noSnow' as const } : startBall(this.C, x, z); }
  /** Not in the contract: a finished ball out of thin air, for the title screen, demos and tests. */
  spawnBall(x: number, z: number, radius: number, o: { packing?: number; roundness?: number; wetness?: number; density?: number } = {}) {
    const C = this.C, b = C.addBall(x, 0, z, clamp(radius, 0.08, 1), clamp(o.density ?? 350, 120, 550), clamp(o.wetness ?? 0.035, 0, 0.2)); b.packing = clamp(o.packing ?? 0.7);
    const log = (1 - clamp(o.roundness ?? 1, 0.4, 1)) / 4.2; // spread of radii that reads as this roundness
    if (log > 0) { for (let i = 0; i < b.surface.length; i++) b.surface[i] -= (log / 0.447) * (1.5 * DZ[i] * DZ[i] - 0.5); settle(b); C.setMass(b); }
    b.pos.y = restHeight(C, b, x, z); settleOnGround(C, b); C.emit('ballCreated', { ball: b.id, pos: { ...b.pos } }); return b;
  }
  private busy() { return !!(this.C.push || this.C.carry || this.C.ramp); }
  private near(b: SimBall, slack: number) { const P = this.C.player.pos; return Math.hypot(b.pos.x - P.x, b.pos.z - P.z) < b.radius + slack; }

  beginPush(id: number) {
    const C = this.C, b = C.balls.get(id); if (!b || this.busy() || b.ease || !this.near(b, 1.6)) return false;
    if (b.stack >= 0 && C.stacks.get(b.stack)!.info.balls.length > 1) return false;
    lift(C, b); C.setMode(b, 'kin'); b.state = 'pushed'; const P = C.player, dx = b.pos.x - P.pos.x, dz = b.pos.z - P.pos.z, d = Math.hypot(dx, dz);
    C.push = { ball: b, hx: d > 1e-3 ? dx / d : Math.sin(P.yaw), hz: d > 1e-3 ? dz / d : Math.cos(P.yaw), dx: 0, dz: 0, effort: 0, vx: b.vel.x, vz: b.vel.z };
    return true;
  }
  push(dx: number, dz: number, effort: number) { const p = this.C.push; if (p && finite(dx, dz, effort)) { p.dx = dx; p.dz = dz; p.effort = clamp(effort); } }
  endPush() {
    const C = this.C, p = C.push; if (!p) return; C.push = null; const b = p.ball; b.state = 'free'; C.setMass(b); C.want.x = C.want.z = 0;
    if (Math.hypot(p.vx, p.vz) > 0.15) { b.vel.x = p.vx; b.vel.y = 0; b.vel.z = p.vz; C.setMode(b, 'dyn'); } else settleOnGround(C, b);
  }

  liftInfo(id: number, stamina: number) { return liftInfo(this.C.balls.get(id)?.mass ?? 0, stamina); }
  beginCarry(id: number) {
    const C = this.C, b = C.balls.get(id); if (!b || this.busy() || b.ease || !this.near(b, 1.8) || !lift(C, b)) return;
    C.setMode(b, 'kin'); b.state = 'carried'; C.carry = { ball: b, lift: 0, from: { ...b.pos }, yaw0: C.player.yaw, q0: { ...b.quat } };
  }
  setLift(p: number) { if (this.C.carry && Number.isFinite(p)) this.C.carry.lift = clamp(p); }
  drop(gentle: boolean) {
    const C = this.C, c = C.carry; if (!c) return; C.carry = null; const b = c.ball; b.state = 'free'; b.stack = -1;
    if (gentle) {
      const s = Math.sin(C.player.yaw), k = Math.cos(C.player.yaw), d = b.radius + 0.35, p = preview(C, b, C.player.pos.x + s * d, C.player.pos.z + k * d, undefined, undefined, true);
      p.valid = true; if (commit(C, b, p)) return;
    }
    b.dropped = true; b.vel.y = 0; C.setMode(b, 'dyn');
  }
  preview(x: number, z: number): PlacementPreview {
    const b = this.C.carry?.ball ?? this.C.ramp?.ball;
    return b ? preview(this.C, b, x, z) : { valid: false, reason: 'tooFar', stack: -1, pos: { x: x || 0, y: 0, z: z || 0 }, offset: 0, predictedStability: 0, bond: 0 };
  }
  place(p: PlacementPreview) {
    const C = this.C, b = C.carry?.ball; if (!b || !p?.valid || !commit(C, b, p)) return false;
    C.carry = null; return true;
  }

  beginRamp(ball: number, stack: number) {
    const C = this.C, b = C.balls.get(ball), s = C.stacks.get(stack); if (!b || !s || C.ramp || (C.push && C.push.ball !== b) || (C.carry && C.carry.ball !== b)) return false;
    return beginRamp(C, b, s);
  }
  driveRamp(d: number, dt: number) { return driveRamp(this.C, d, dt); }
  cancelRamp() { cancelRamp(this.C); }

  pat(id: number, p: V3, k: number) { const b = this.C.balls.get(id); return b ? pat(this.C, b, p, k) : 0; }
  flattenTop(id: number, a: number) { const b = this.C.balls.get(id); if (b) flattenTop(this.C, b, a); }
  packJoint(stack: number, joint: number, _p: V3, kg: number) { const s = this.C.stacks.get(stack); return s && s.joints[joint] ? packJoint(this.C, s, joint, kg, this.scoopWet) : 0; }
  shave(id: number, kg: number) { const b = this.C.balls.get(id); if (b) shave(this.C, b, kg); }
  raycastSnow(o: V3, d: V3, max: number) { return raycast(this.C, o, d, max); }
  attachDecor(def: string, ball: number, p: V3, n: V3, roll: number) { return attach(this.C, def, ball, p, n, roll); }
  detachDecor(id: number) { detach(this.C, id); }
  dispose() { if (this.dead) return; this.C.reset(DAYS[0]); this.dead = true; this.C.kcc.free(); this.C.world.free(); (this.C as { world: unknown }).world = undefined; }
}

export const createSim: CreateSim = async (bus) => { await (ready ??= RAPIER.init()); return new Sim(bus); };
