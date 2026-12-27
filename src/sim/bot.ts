/** Test helper: a scripted kid. Not imported by the game. */
import { createBus, type GameEvents, type SimApi, type V3 } from '../core/contracts';
import { DAYS, dayStateAt, type DayConfig, type DayState } from '../core/day';
import { createSim } from './index';

export type Ev = { [K in keyof GameEvents]: { k: K; e: GameEvents[K]; t: number } }[keyof GameEvents];
export class Bot {
  t = 0; hour: number; log: Ev[] = []; day: DayState; frozen = false; bad = '';
  constructor(public sim: SimApi, public cfg: DayConfig, bus: ReturnType<typeof createBus>) {
    this.hour = cfg.startHour; this.day = dayStateAt(cfg, this.hour); sim.reset(cfg);
    for (const k of ['ballCreated', 'ballGrew', 'ballBroke', 'impact', 'packed', 'jointPacked', 'crack', 'stacked', 'jointBroke', 'collapse', 'decorFell', 'drip', 'slump'] as const) bus.on(k, (e) => this.log.push({ k, e, t: this.t } as Ev));
  }
  static async make(day = 0, hour = DAYS[day].startHour) { const bus = createBus(), sim = await createSim(bus), b = new Bot(sim, DAYS[day], bus); b.hour = hour; return b; }
  count(k: Ev['k'], since = 0) { return this.log.filter((l) => l.k === k && l.t >= since).length; }
  step(dt = 1 / 60, rate = 1) {
    if (!this.frozen) this.hour += (dt * rate * (this.cfg.endHour - this.cfg.startHour)) / this.cfg.durationSec;
    dayStateAt(this.cfg, this.hour, this.day); this.sim.step(dt, this.day); this.t += dt;
    for (const b of this.sim.balls.values()) if (![b.pos.x, b.pos.y, b.pos.z, b.quat.w, b.mass, b.radius, b.wetness, b.density].every(Number.isFinite)) this.bad = 'NaN in ball ' + b.id;
  }
  run(s: number, rate = 1) { for (let i = 0; i < Math.round(s * 60); i++) this.step(1 / 60, rate); }
  /** Run a fast clock to `hour`; stops early when `until` says so. */
  timelapse(hour: number, secPerHour = 4, until: () => boolean = () => false) { while (this.hour < hour && !until()) { this.hour += 1 / 60 / secPerHour; const f = this.frozen; this.frozen = true; this.step(); this.frozen = f; } }
  /** Roll a ball to radius r, serpentine over fresh snow around the middle of the yard. Returns [ball id, seconds]. */
  roll(x: number, z: number, r: number, wiggle = 1, max = 120): [number, number] {
    this.sim.teleportPlayer(x, z + 0.6, Math.PI); const { ball, reason } = this.sim.startBall(x, z); if (!ball) throw new Error(reason);
    if (!this.sim.beginPush(ball.id)) throw new Error('push refused'); const t0 = this.t; let a = -Math.PI / 2, lane = 1;
    while (ball.radius < r && this.t - t0 < max && this.sim.balls.has(ball.id)) {
      // lanes along x, half a metre apart, with a weave to keep the ball round
      if (lane > 0 && ball.pos.x > 5) { lane = -1; } else if (lane < 0 && ball.pos.x < -5) lane = 1;
      a = Math.atan2(-0.09 + Math.sin(this.t * 1.3) * 0.75 * wiggle, lane);
      this.sim.push(Math.cos(a), Math.sin(a), 1); this.step();
    }
    const time = this.t - t0; this.sim.push(0, 0, 0); this.run(0.7); this.sim.endPush(); this.run(1.2); return [ball.id, time];
  }
  packAll(id: number, n: number) { const b = this.sim.balls.get(id)!; for (let i = 0; i < n; i++) { const a = i * 2.4, y = 1 - (2 * (i + 0.5)) / n, h = Math.sqrt(1 - y * y); this.sim.pat(id, { x: b.pos.x + Math.cos(a) * h * b.radius, y: b.pos.y + y * b.radius, z: b.pos.z + Math.sin(a) * h * b.radius }, 1); } }
  goto(id: number, d = 0.75) { const b = this.sim.balls.get(id)!; this.sim.teleportPlayer(b.pos.x, b.pos.z + b.radius + d, Math.PI); this.run(0.05); }
  carryTo(id: number, stack: number, ox = 0, oz = 0) {
    this.goto(id); this.sim.beginCarry(id); for (let i = 0; i <= 40; i++) { this.sim.setLift(i / 40); this.step(); }
    const s = this.sim.stacks.get(stack)!, top = this.sim.balls.get(s.balls.at(-1)!)!, b = this.sim.balls.get(id)!;
    this.sim.teleportPlayer(top.pos.x, top.pos.z + top.radius + b.radius + 0.5, Math.PI); this.run(0.4);
    const p = this.sim.preview(top.pos.x + ox, top.pos.z + oz), ok = this.sim.place(p); this.run(0.6); return { p, ok };
  }
  ramp(id: number, stack: number) {
    this.goto(id); if (!this.sim.beginRamp(id, stack)) return null; const t0 = this.t;
    for (let i = 0; i < 1800; i++) { const r = this.sim.driveRamp(1, 1 / 60); this.step(); if (r.done) { this.run(0.6); return this.t - t0; } } return -1;
  }
  stick(def: string, ball: number, dir: V3, roll = 0) {
    const b = this.sim.balls.get(ball)!, l = Math.hypot(dir.x, dir.y, dir.z), d = { x: dir.x / l, y: dir.y / l, z: dir.z / l };
    const h = this.sim.raycastSnow({ x: b.pos.x + d.x * 2, y: b.pos.y + d.y * 2, z: b.pos.z + d.z * 2 }, { x: -d.x, y: -d.y, z: -d.z }, 5); if (!h) throw new Error('missed');
    return this.sim.attachDecor(def, ball, h.point, h.normal, roll);
  }
  build(o: { r?: number[]; pats?: number; off?: number; flat?: boolean; collar?: number; dress?: boolean; at?: [number, number][] } = {}) {
    const r = o.r ?? [0.42, 0.3, 0.21], at = o.at ?? [[-4, 5], [-4, 1], [-4, -2.5]], ids: number[] = [], times: number[] = [];
    r.forEach((q, i) => { const [id, t] = this.roll(at[i][0], at[i][1], q); ids.push(id); times.push(t); this.packAll(id, o.pats ?? 0); });
    const S = ids[0]; if (o.flat) for (let i = 0; i < 3; i++) this.sim.flattenTop(ids[0], 1);
    const places: ({ p: ReturnType<SimApi['preview']>; ok: boolean } | number | null)[] = [];
    for (let i = 1; i < ids.length; i++) {
      const m = this.sim.balls.get(ids[i])!.mass; places.push(m > 38 ? this.ramp(ids[i], S) : this.carryTo(ids[i], S, (o.off ?? 0) * (i % 2 ? 1 : -1), 0));
      if (o.flat && i < ids.length - 1) for (let k = 0; k < 3; k++) this.sim.flattenTop(ids[i], 1);
    }
    const s = this.sim.stacks.get(S)!; if (o.collar) for (let j = 0; j < s.joints.length; j++) for (let k = 0; k < o.collar; k++) this.sim.packJoint(S, j, s.joints[j].pos, 0.45);
    if (o.dress) {
      const h = ids.at(-1)!, m = ids[1]; this.stick('tophat', h, { x: 0, y: 1, z: 0 }); this.stick('carrot', h, { x: 0, y: 0, z: 1 }); this.stick('coal', h, { x: -0.3, y: 0.3, z: 1 }); this.stick('coal', h, { x: 0.3, y: 0.3, z: 1 });
      this.stick('scarf', h, { x: 0, y: -0.5, z: 1 }); this.stick('stick', m, { x: 1, y: 0.3, z: 0 }); this.stick('stick', m, { x: -1, y: 0.3, z: 0 }); this.stick('button', m, { x: 0, y: 0.1, z: 1 });
    }
    return { ids, times, places, stack: S };
  }
}
