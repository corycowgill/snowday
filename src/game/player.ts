import type { Ball, KidAnim, KidFrame, LiftInfo, PlacementPreview, StackInfo } from '../core/contracts';
import { onPond } from '../core/terrain';
import type { Game } from './game';
import { aimPlacement, findTargets, type Targets } from './targeting';
import { clamp, damp, distXZ, hyp, set3, v3, wobble, wrapPi } from './util';

export type PState = 'free' | 'start' | 'roll' | 'lift' | 'carry' | 'place' | 'pat' | 'scoop' | 'pack' | 'flatten' | 'shave' | 'ramp' | 'cheer' | 'sad' | 'slip' | 'decorate';
/** 0 at the easy limit, 1 at the most the kid can ever lift */
const strainOf = (mass: number) => clamp((mass - 16) / 22);
const WALK = 2.1, RUN = 3.7, HANDFUL_MAX = 1.6;

/** Everything the kid can do. One state at a time; every state has an exit that always works. */
export class Player {
  state: PState = 'free'; t = 0;
  stamina = 1; handful = 0;
  held: number | null = null; liftP = 0; lift: LiftInfo | null = null;
  private settled = 0; private nearLost = 9;
  targets: Targets = { ball: null, stack: null, joint: -1, dist: 9 };
  preview: PlacementPreview | null = null; near: StackInfo | null = null; aim = v3(); effort = 0;
  ramp = { stack: -1, progress: 0, slipping: false, from: v3(), to: v3() };
  readonly frame: KidFrame = { anim: 'idle', pos: v3(), yaw: 0, speed: 0, effort: 0, ball: null, lookAt: null, stamina: 1, snowDepth: 0 };
  private hands = { pos: v3(), radius: 0.2 }; private look = v3();
  private aimOff = { x: 0, y: 0 }; private beat = 0; private lastTap = 0; private stroke = 0; private slipCd = 3; private idleT = 0; private did = false;
  private aimedAt = -1; private queuedPack = false;

  constructor(private g: Game) {}
  reset() {
    this.state = 'free'; this.t = 0; this.stamina = 1; this.handful = 0; this.held = null; this.preview = null; this.near = null; this.liftP = 0;
    this.targets = { ball: null, stack: null, joint: -1, dist: 9 }; this.slipCd = 3; this.effort = 0; this.queuedPack = false; this.aimedAt = -1;
  }
  go(s: PState) { this.state = s; this.t = 0; this.stroke = 0; this.did = false; }
  /** Let go of whatever is in hand, kindly. Used by menus, photo, decorating. */
  release() {
    const { sim } = this.g;
    if (this.held !== null && sim.balls.has(this.held)) {
      if (this.state === 'roll') sim.endPush();
      if (this.state === 'carry' || (this.state === 'lift' && this.lift?.kind !== 'impossible')) sim.drop(true);
      if (this.state === 'ramp') sim.cancelRamp();
    }
    this.held = null; this.preview = null; this.near = null; sim.movePlayer(0, 0); this.go('free');
  }
  get busy() { return this.state === 'roll' || this.state === 'lift' || this.state === 'carry' || this.state === 'ramp'; }
  get heldBall(): Ball | null { return this.held === null ? null : this.g.sim.balls.get(this.held) ?? null; }

  update(dt: number) {
    const g = this.g, { sim, input } = g, p = sim.player;
    this.t += dt; this.beat += dt; this.slipCd -= dt; this.effort = 0;
    if (this.held !== null && !this.heldBall) { // it fell apart in our hands
      this.held = null; this.preview = null; this.near = null;
      if (this.busy) { sim.movePlayer(0, 0); this.go('free'); }
    }
    // camera-relative wish direction
    const f = g.rig.view, fx = Math.sin(f), fz = Math.cos(f), mx = -fz * input.move.x + fx * input.move.y, mz = fx * input.move.x + fz * input.move.y;
    const moving = hyp(mx, mz) > 0.05;
    if (!this.busy) this.targets = findTargets(sim, g.rig.cam.position, g.rig.forward, this.targets);
    let speed = 0;
    switch (this.state) {
      case 'free': speed = this.free(dt, moving); break;
      case 'start':
        if (this.t > 0.38 && !this.did) { this.did = true; this.begin(); } else if (this.t > 0.7) this.go('free');
        break;
      case 'roll': this.roll(dt, mx, mz, moving); break;
      case 'lift': this.lifting(dt); break;
      case 'carry': speed = this.carry(dt, moving); break;
      case 'place': if (this.t > 0.5) this.go('free'); break;
      case 'pat': speed = this.pat(dt); break;
      case 'scoop': this.scooping(); break;
      case 'pack': speed = this.pack(dt); break;
      case 'flatten': this.flatten(); break;
      case 'shave': speed = this.shaving(dt); break;
      case 'ramp': this.ramping(dt, mx, mz); break;
      case 'cheer': case 'sad': if (this.t > 1.5 || (this.t > 0.35 && (moving || input.peek('primary')))) this.go('free'); break;
      case 'slip': {
        const v = Math.max(0, 1 - this.t * 1.1);
        sim.movePlayer(Math.sin(p.yaw) * v * 2.4, Math.cos(p.yaw) * v * 2.4);
        if (this.t > 1.25) this.go('free');
        break;
      }
      case 'decorate': break; // the decorator walks the kid around
    }
    const st = this.state;
    if (st !== 'decorate' && st !== 'slip' && st !== 'ramp' && st !== 'roll') sim.movePlayer(mx * speed, mz * speed);
    // stamina comes back once you stop straining, faster standing still
    if (!(st === 'lift' || (st === 'carry' && this.lift?.kind === 'strain') || st === 'ramp')) {
      this.stamina = clamp(this.stamina + dt * (st === 'roll' ? 0.06 : moving && input.down('run') ? 0.08 : moving ? 0.2 : 0.32));
    }
    this.pose(dt);
  }

  private free(dt: number, moving: boolean): number {
    const g = this.g, { input, sim } = g, T = this.targets, ball = T.ball === null ? null : sim.balls.get(T.ball) ?? null;
    const lone = !!ball && this.isLone(ball), top = !!ball && this.isTop(ball), run = input.down('run');
    this.idleT = moving ? 0 : this.idleT + dt;
    if (run && moving && this.slipCd < 0 && onPond(sim.player.pos.x, sim.player.pos.z) && hyp(sim.player.vel.x, sim.player.vel.z) > 1.6) {
      this.slipCd = 7; g.narrator.say('ice', 30); g.rig.shake(0.25); this.go('slip'); return 0;
    }
    if (input.take('primary')) {
      if (g.pickups.interact(sim.player.pos)) { this.go('scoop'); this.did = true; return 0; }
      if (ball && lone) { this.grab(ball); return 0; }
      if (ball && T.dist < 0.35) { g.narrator.say('crowded', 6); input.mute('primary'); return WALK; }
      this.go('start'); return 0;
    }
    if (ball && (lone || top) && input.take('lift')) { this.beginLift(ball); return 0; }
    if (input.down('pat') && ball) { this.go('pat'); return 0; }
    if (input.take('scoop')) {
      this.queuedPack = T.joint >= 0;
      this.go(this.handful > 0.05 && T.joint >= 0 ? 'pack' : 'scoop');
      return 0;
    }
    if (ball && (lone || top) && input.take('flatten')) { this.go('flatten'); return 0; }
    if (input.down('shave') && ball) { this.go('shave'); return 0; }
    if (input.take('ramp')) { this.beginRamp(); return 0; }
    return run ? RUN : WALK;
  }
  isLone(b: Ball) { return b.stack < 0 || (this.g.sim.stacks.get(b.stack)?.balls.length ?? 1) <= 1; }
  isTop(b: Ball) { const s = this.g.sim.stacks.get(b.stack); return !!s && s.balls[s.balls.length - 1] === b.id; }

  private begin() {
    const g = this.g, { sim } = g, p = sim.player, x = p.pos.x + Math.sin(p.yaw) * 0.72, z = p.pos.z + Math.cos(p.yaw) * 0.72;
    for (const b of sim.balls.values()) if (hyp(b.pos.x - x, b.pos.z - z) < b.radius + 0.2 && Math.abs(b.pos.y - p.pos.y) < 1) { g.narrator.say('crowded', 6); return; }
    const r = sim.startBall(x, z);
    if (!r.ball) { g.hints.failedStart(r.reason); return; }
    g.narrator.milestone('first');
    if (g.input.down('primary')) this.grab(r.ball); else this.go('free');
  }
  private grab(b: Ball) {
    if (!this.g.sim.beginPush(b.id)) { this.go('free'); return; }
    this.handful = 0; this.held = b.id; this.go('roll');
  }
  private roll(dt: number, mx: number, mz: number, moving: boolean) {
    const g = this.g, { sim, input } = g, b = this.heldBall;
    if (!b || !input.down('primary')) { sim.endPush(); this.held = null; this.go('free'); return; }
    const hard = input.down('run') && this.stamina > 0.05, weight = clamp(b.mass / 140);
    this.effort = moving ? clamp(0.25 + weight * 0.6 + (hard ? 0.25 : 0)) : 0.1;
    if (hard && moving) this.stamina = clamp(this.stamina - dt * 0.12);
    sim.push(mx, mz, hard ? 1 : 0.72);
    // straight from the push into a lift: no need to let go first
    if (input.take('lift')) { sim.endPush(); this.held = null; this.beginLift(b); input.mute('primary'); }
  }

  private beginLift(b: Ball) {
    const g = this.g;
    this.lift = g.sim.liftInfo(b.id, this.stamina); this.liftP = 0; this.lastTap = this.beat; this.held = b.id; this.handful = 0;
    if (this.lift.kind !== 'impossible') g.sim.beginCarry(b.id);
    g.bus.emit('liftStart', { mass: b.mass, effort: this.lift.effort });
    this.go('lift');
  }
  private lifting(dt: number) {
    const g = this.g, { sim, input } = g, l = this.lift!, b = this.heldBall!;
    if (l.kind === 'impossible') {
      this.effort = 1; this.stamina = clamp(this.stamina - dt * 0.25);
      if (this.t > 0.95) { g.bus.emit('liftFail', { mass: b.mass }); g.narrator.say(b.mass < 37 ? 'tired' : 'heavy', 3); this.held = null; input.mute('lift'); this.go('sad'); this.t = 0.6; }
      return;
    }
    if (l.kind === 'easy') { this.liftP += dt / 0.42; this.effort = 0.2 + l.effort * 0.3; }
    else {
      const e = strainOf(b.mass); this.effort = 0.5 + e * 0.5;
      if (this.t > 0.05 && input.take('lift')) { // heave-ho: steady taps beat mashing and beat plain holding
        const gap = this.beat - this.lastTap, good = gap > 0.26 && gap < 0.85; this.lastTap = this.beat;
        this.liftP += good ? 0.16 : 0.05; this.stamina = clamp(this.stamina - (good ? 0.03 : 0.045));
        g.rig.shake(good ? 0.12 : 0.05);
      }
      if (input.down('lift')) { this.liftP += dt * 0.62 * (1 - 0.5 * e); this.stamina = clamp(this.stamina - dt * (0.1 + 0.24 * e)); }
      else if (this.beat - this.lastTap > 0.45) this.liftP -= dt * 0.7;
      if (this.stamina <= 0) { this.fumble('liftFail'); return; }
      if (this.liftP <= 0 && this.t > 0.4) { sim.drop(true); this.held = null; this.go('free'); return; }
    }
    this.liftP = clamp(this.liftP);
    sim.setLift(this.liftP);
    if (this.liftP >= 1) { input.mute('lift'); input.mute('primary'); this.settled = 0.4; this.nearLost = 9; this.go('carry'); }
  }
  private fumble(line: 'liftFail' | 'carryFail') {
    const g = this.g, b = this.heldBall;
    g.sim.drop(false); if (b) g.bus.emit('liftFail', { mass: b.mass });
    g.narrator.say(line, 3); g.rig.shake(0.35);
    this.held = null; this.preview = null; this.near = null; this.stamina = Math.max(this.stamina, 0.15);
    g.input.mute('lift'); g.input.mute('primary'); this.go('slip'); this.t = 0.45;
  }
  private carry(dt: number, moving: boolean): number {
    const g = this.g, { sim, input } = g, b = this.heldBall!, l = (this.lift = sim.liftInfo(b.id, this.stamina)), strain = l.kind !== 'easy', e = strainOf(b.mass);
    sim.setLift(1);
    this.effort = strain ? 0.45 + 0.5 * e : 0.15 + 0.3 * clamp(b.mass / 16);
    if (strain) this.stamina = clamp(this.stamina - dt * (moving ? 0.05 : 0.032) * (0.5 + 0.8 * e));
    if (strain && this.stamina <= 0) { this.fumble('carryFail'); return 0; }
    this.near = null; let d = 9;
    for (const s of sim.stacks.values()) {
      if (s.balls.includes(b.id)) continue;
      const base = sim.balls.get(s.balls[0]); if (!base) continue;
      const gap = distXZ(base.pos, sim.player.pos) - base.radius - b.radius * 0.6;
      const to = Math.atan2(base.pos.x - sim.player.pos.x, base.pos.z - sim.player.pos.z), off = Math.abs(wrapPi(to - g.rig.yaw));
      if (gap < (this.aimedAt === s.id ? 1.15 : 0.95) && off < 1.9 && gap + off * 0.3 < d) { d = gap + off * 0.3; this.near = s; }
    }
    if (this.near) {
      const top = sim.balls.get(this.near.balls[this.near.balls.length - 1])!;
      if (this.aimedAt !== this.near.id) { // start honestly off-centre, on the side you walked up from
        this.aimedAt = this.near.id;
        this.aimOff.x = Math.random() < 0.5 ? -0.22 : 0.22; this.aimOff.y = -0.3;
      }
      aimPlacement(this.aimOff, input.look, dt, g.rig.view, top, b.radius, this.effort, this.stamina, this.beat, this.aim);
      this.preview = sim.preview(this.aim.x, this.aim.z);
      if (input.take('primary')) {
        if (this.preview.valid) { this.put(this.preview); return 0; }
        g.narrator.say(this.preview.reason === 'tooHigh' ? 'tooHigh' : this.preview.reason === 'tooBig' ? 'tooBig' : 'tooFar', 3);
      }
    } else {
      this.preview = null; this.aimedAt = -1;
      // a click a moment after drifting off the snowman was meant for the snowman
      if (input.take('primary') && this.nearLost > 0.35) { this.setDown(); return 0; }
    }
    this.nearLost = this.near ? 0 : this.nearLost + dt;
    // people keep tapping after the ball is up: only a press after a short pause means "put it down"
    if (input.take('lift')) { if (this.t >= this.settled) { this.setDown(); return 0; } this.settled = this.t + 0.4; }
    return WALK * (input.down('run') && !strain ? 1.25 : 1) * (this.near ? 0.75 : 1);
  }
  private setDown() { this.g.sim.drop(true); this.held = null; this.preview = null; this.near = null; this.aimedAt = -1; this.g.input.mute('primary'); this.go('place'); this.t = 0.2; }
  private put(p: PlacementPreview) {
    const g = this.g;
    if (!g.sim.place(p)) return;
    if (p.offset < 0.03) g.narrator.milestone('dead');
    this.held = null; this.preview = null; this.near = null; this.aimedAt = -1; g.input.mute('primary'); this.go('place');
  }

  private pat(dt: number): number {
    const g = this.g, { sim, input } = g, b = this.targets.ball === null ? null : sim.balls.get(this.targets.ball);
    if (!b || !input.down('pat')) { this.go('free'); return 0; }
    this.effort = 0.35; this.stroke -= dt;
    if (this.stroke <= 0) {
      this.stroke = 0.3;
      const p = sim.player.pos;
      let hit = sim.raycastSnow(g.rig.cam.position, g.rig.forward, 12);
      if (!hit || hit.ball !== b.id) { // not looking at it: pat the side that faces us, wandering about
        const o = v3(p.x, clamp(b.pos.y + wobble(this.beat * 3, 1) * b.radius * 0.8, p.y + 0.15, p.y + 1.6), p.z);
        const a = wobble(this.beat * 2.3, 2) * b.radius * 0.8, dx = b.pos.x - o.x, dz = b.pos.z - o.z, l = hyp(dx, dz) || 1;
        const tx = dx - (dz / l) * a, ty = (b.pos.y - o.y) * 0.6, tz = dz + (dx / l) * a, n = hyp(tx, ty, tz) || 1;
        hit = sim.raycastSnow(o, { x: tx / n, y: ty / n, z: tz / n }, 4);
      }
      if (hit && hit.ball === b.id) { sim.pat(b.id, hit.point, 0.8); set3(this.look, hit.point.x, hit.point.y, hit.point.z); g.stats.pats++; }
    }
    return WALK * 0.5;
  }
  private scooping() {
    const g = this.g, { sim } = g, p = sim.player;
    if (this.t > 0.32 && !this.did) {
      this.did = true;
      const x = p.pos.x + Math.sin(p.yaw) * 0.5, z = p.pos.z + Math.cos(p.yaw) * 0.5, kg = sim.scoop(x, z, 0.24);
      if (kg > 0.02) { this.handful = Math.min(HANDFUL_MAX, this.handful + kg); g.bus.emit('scoop', { pos: v3(x, p.pos.y + 0.1, z) }); g.stats.scoops++; }
      else g.narrator.say('noSnow', 5);
    }
    if (this.t > 0.58) this.go((this.queuedPack || g.input.down('scoop')) && this.targets.joint >= 0 && this.handful > 0.05 ? 'pack' : 'free');
  }
  private pack(dt: number): number {
    const g = this.g, { sim } = g, T = this.targets, s = T.stack === null ? null : sim.stacks.get(T.stack), j = s?.joints[T.joint];
    if (!s || !j || (this.t > 0.42 && !g.input.down('scoop'))) { this.queuedPack = false; this.go('free'); return 0; }
    this.effort = 0.3; this.stroke -= dt; set3(this.look, j.pos.x, j.pos.y, j.pos.z);
    if (this.stroke <= 0 && this.t > 0.12) {
      this.stroke = 0.34;
      const p = sim.player.pos, a = Math.atan2(p.x - j.pos.x, p.z - j.pos.z) + wobble(this.beat * 4, 3) * 0.9, kg = Math.min(0.35, this.handful);
      sim.packJoint(s.id, T.joint, v3(j.pos.x + Math.sin(a) * j.contactRadius, j.pos.y, j.pos.z + Math.cos(a) * j.contactRadius), kg);
      this.handful -= kg; g.stats.packs++;
      if (this.handful < 0.05) { this.handful = 0; this.queuedPack = g.input.down('scoop'); this.go(this.queuedPack ? 'scoop' : 'free'); return 0; }
    }
    return WALK * 0.5;
  }
  private flatten() {
    const id = this.targets.ball, { sim } = this.g;
    if (this.t > 0.2 && !this.did) { this.did = true; if (id !== null && sim.balls.has(id)) { sim.flattenTop(id, 0.34); this.g.stats.flattens++; } }
    if (this.t > 0.42) this.go('free');
  }
  private shaving(dt: number): number {
    const { sim, input } = this.g, b = this.targets.ball === null ? null : sim.balls.get(this.targets.ball);
    if (!b || !input.down('shave')) { this.go('free'); return 0; }
    this.effort = 0.4; this.stroke -= dt;
    if (this.stroke <= 0) { this.stroke = 0.36; sim.shave(b.id, clamp(b.mass * 0.035, 0.4, 2.5)); }
    return WALK * 0.5;
  }

  /** The ball to ramp and the stack to ramp it onto, if there is such a pair here. */
  rampPair(): { ball: Ball; stack: StackInfo } | null {
    const { sim } = this.g, p = sim.player.pos;
    let best: { ball: Ball; stack: StackInfo } | null = null, score = 9;
    for (const b of sim.balls.values()) {
      if (!this.isLone(b)) continue;
      const db = distXZ(b.pos, p) - b.radius; if (db > 1.5) continue;
      for (const s of sim.stacks.values()) {
        if (s.balls.includes(b.id)) continue;
        const base = sim.balls.get(s.balls[0]); if (!base) continue;
        if (s.balls.length === 1 && base.radius < b.radius) continue; // of two loose balls the bigger one is the base
        const d = distXZ(base.pos, b.pos) - base.radius - b.radius;
        if (d < 3.2 && db + d * 0.5 < score) { score = db + d * 0.5; best = { ball: b, stack: s }; }
      }
    }
    return best;
  }
  private beginRamp() {
    const r = this.rampPair();
    if (!r || !this.g.sim.beginRamp(r.ball.id, r.stack.id)) { this.g.narrator.say('noRamp', 4); return; }
    this.held = r.ball.id; this.handful = 0; this.ramp.stack = r.stack.id; this.ramp.progress = 0; this.go('ramp');
  }
  private ramping(dt: number, mx: number, mz: number) {
    const g = this.g, { sim, input } = g, R = this.ramp;
    if (input.take('back') || (this.t > 0.3 && (input.take('lift') || input.take('ramp')))) { this.release(); return; }
    // push toward the stack in camera space, or just hold the button
    const dx = R.to.x - R.from.x, dz = R.to.z - R.from.z, l = hyp(dx, dz) || 1, along = (mx * dx + mz * dz) / l;
    let drive = this.t < 0.1 ? 0 : Math.abs(along) > 0.25 ? along : input.move.y;
    if (input.down('primary')) drive = 1;
    if (drive > 0) { drive *= input.down('run') ? 1 : 0.9; this.stamina = clamp(this.stamina - dt * 0.05); }
    this.effort = drive > 0 ? 0.9 : 0.55;
    const r = sim.driveRamp(clamp(drive, -1, 1), dt);
    if (r.slipping && !R.slipping) g.rig.shake(0.15);
    R.progress = r.progress; R.slipping = r.slipping; set3(R.from, r.from.x, r.from.y, r.from.z); set3(R.to, r.to.x, r.to.y, r.to.z);
    if (r.done) { this.held = null; input.mute('primary'); g.rig.punch(3); g.stats.ramps++; this.go('cheer'); }
    else if (this.t > 1.5 && r.progress <= 0 && drive < 0) this.release();
  }

  private pose(dt: number) {
    const g = this.g, { sim } = g, p = sim.player, f = this.frame, s = this.state;
    const sp = hyp(p.vel.x, p.vel.z), T = this.targets, tb = this.heldBall ?? (T.ball === null ? null : sim.balls.get(T.ball) ?? null);
    set3(f.pos, p.pos.x, p.pos.y, p.pos.z);
    f.anim = s === 'free' || (s === 'decorate' && sp > 0.12) ? (sp > 0.12 ? 'move' : 'idle') : ANIM[s];
    if (s === 'free' && sp <= 0.12 && this.idleT > 9 && g.day.airTemp < 1 && this.idleT % 14 > 9) f.anim = 'shiver';
    let yaw = p.yaw;
    const work = s === 'pat' || s === 'pack' || s === 'flatten' || s === 'shave' || s === 'lift' || (s === 'place' && !!tb);
    if ((work || s === 'ramp') && tb) yaw = Math.atan2(tb.pos.x - p.pos.x, tb.pos.z - p.pos.z);
    if (s === 'carry' && this.near) { const b = sim.balls.get(this.near.balls[0]); if (b) yaw = Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z); }
    f.yaw = wrapPi(f.yaw + wrapPi(yaw - f.yaw) * damp(work ? 12 : 22, dt));
    f.speed = sp; f.effort += (this.effort - f.effort) * damp(9, dt); f.stamina = this.stamina; f.snowDepth = p.snowDepth;
    if ((this.held !== null || work) && tb) { set3(this.hands.pos, tb.pos.x, tb.pos.y, tb.pos.z); this.hands.radius = tb.radius; f.ball = this.hands; } else f.ball = null;
    if (s === 'pat' || s === 'pack') f.lookAt = this.look;
    else if (s === 'carry' && this.preview) f.lookAt = this.preview.pos;
    else if (s === 'free' && tb && T.dist < 0.9) f.lookAt = tb.pos;
    else f.lookAt = null;
  }
}
const ANIM: Record<PState, KidAnim> = {
  free: 'idle', start: 'scoop', roll: 'push', lift: 'lift', carry: 'carry', place: 'place', pat: 'pat', scoop: 'scoop', pack: 'pat',
  flatten: 'pat', shave: 'pat', ramp: 'push', cheer: 'cheer', sad: 'sad', slip: 'slip', decorate: 'decorate',
};
