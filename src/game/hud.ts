import * as THREE from 'three';
import type { Ball, HudModel, V3 } from '../core/contracts';
import { snowKind, stickiness } from '../core/day';
import type { Game } from './game';
import { buildPrompts } from './prompts';
import { scoreStack } from './score';
import { clamp, hyp } from './util';

type Marker = HudModel['markers'][number];
type StackModel = NonNullable<HudModel['stack']>;

/** Fills the one HudModel in place each frame. */
export class Hud {
  readonly m: HudModel;
  private v = new THREE.Vector3(); private scoreT = 0; private pool: Marker[] = [];
  private ball: NonNullable<HudModel['ball']> = { mass: 0, radius: 0, packing: 0, wetness: 0, roundness: 0, kind: 'packing', lift: { kind: 'easy', effort: 0, mass: 0, max: 0 }, stateLabel: '' };
  private stack: StackModel = { height: 0, mass: 0, stability: 1, weakest: -1, joints: [], balls: [], lean: 0, shade: 0 };
  private surv = { hour: 0, health: 1 };
  constructor(private g: Game) {
    this.m = {
      phase: 'boot', device: 'keyboard', day: g.day, dayIndex: 0, prompts: [], ball: null, snow: { kind: 'packing', wetness: 0, depth: 0, stick: 0 },
      stamina: 1, handful: 0, stack: null, bag: [], bagIndex: 0, score: { total: 0, size: 0, style: 0, build: 0 }, toast: null, markers: [],
      tutorial: null, results: null, survival: null, settings: g.save.settings, bestScores: g.save.best, canContinue: false,
    };
  }
  resetScore() { const s = this.m.score; s.total = s.size = s.style = s.build = 0; this.scoreT = 0; }

  build(dt: number) {
    const g = this.g, m = this.m, { sim } = g, p = sim.player.pos, live = g.phase === 'build' || g.phase === 'decorate' || g.phase === 'paused';
    m.phase = g.phase; m.device = g.input.device; m.day = g.day; m.dayIndex = g.dayIndex;
    buildPrompts(g, m.prompts);
    m.stamina = g.player.stamina; m.handful = g.player.handful; m.toast = g.narrator.toast;
    m.bag = g.bagList; m.bagIndex = g.decorator.index; m.tutorial = g.phase === 'build' || g.phase === 'paused' ? g.tutorial.model() : null;
    m.settings = g.save.settings; m.bestScores = g.save.best; m.canContinue = false;
    m.results = g.phase === 'results' ? g.seq.results : null;
    if (g.phase === 'survival') { this.surv.hour = g.day.hour; this.surv.health = g.seq.health; m.survival = this.surv; } else m.survival = null;
    const f = sim.field.sample(p.x, p.z);
    m.snow.kind = f.kind; m.snow.wetness = f.wetness; m.snow.depth = f.depth; m.snow.stick = stickiness(f.wetness);

    const T = g.player.targets, b = g.player.heldBall ?? (T.ball === null ? undefined : sim.balls.get(T.ball));
    m.ball = live && g.phase !== 'decorate' && b ? this.fillBall(b) : null;
    const id = g.player.near?.id ?? (g.phase === 'decorate' ? g.decorator.stack : g.phase === 'survival' || g.phase === 'photo' ? g.mainStack() : T.stack !== null && (sim.stacks.get(T.stack)?.balls.length ?? 0) > 1 ? T.stack : g.mainStack());
    m.stack = live || g.phase === 'survival' ? this.fillStack(id) : null;
    this.scoreT -= dt;
    if (live && this.scoreT <= 0) { // scoring walks every item, four times a second is plenty
      this.scoreT = 0.25; const main = g.mainStack(), s = main === null ? null : scoreStack(sim, main);
      m.score.total = s?.total ?? 0; m.score.size = s?.size ?? 0; m.score.style = s?.style ?? 0; m.score.build = s?.build ?? 0;
    }
    this.markers(p, b);
  }
  private fillBall(b: Ball) {
    const o = this.ball, g = this.g;
    o.mass = b.mass; o.radius = b.radius; o.packing = b.packing; o.wetness = b.wetness; o.roundness = b.roundness; o.kind = snowKind(b.wetness);
    o.lift = g.sim.liftInfo(b.id, g.player.stamina);
    if (g.player.state === 'carry' && o.lift.kind === 'impossible') o.lift.kind = 'strain'; // already in the arms, just getting tired
    o.stateLabel = b.crack > 0.55 ? 'Cracking!' : b.radius > 0.2 && b.roundness < 0.55 ? 'Log-ish' : b.packing > 0.75 ? 'Rock solid' : b.packing > 0.4 ? 'Packed' : b.wetness > 0.14 ? 'Mush' : 'Loose';
    return o;
  }
  private fillStack(id: number | null): StackModel | null {
    const { sim } = this.g, s = id === null ? undefined : sim.stacks.get(id); if (!s) return null;
    const o = this.stack, base = sim.balls.get(s.balls[0]); if (!base) return null;
    const y0 = base.pos.y - base.radius;
    o.height = s.height; o.mass = s.mass; o.stability = s.stability; o.weakest = s.weakest; o.shade = s.shade;
    o.lean = hyp(s.lean.x, s.lean.z);
    o.joints.length = s.joints.length; o.balls.length = 0;
    s.joints.forEach((j, i) => { const q = (o.joints[i] ??= { y: 0, load: 0, strength: 0 }); q.y = j.pos.y - y0; q.load = j.load; q.strength = j.strength; });
    for (const bid of s.balls) { const b = sim.balls.get(bid); if (b) o.balls.push({ y: b.pos.y - y0, r: b.radius, melt: b.meltRate }); }
    return o;
  }
  private put(kind: Marker['kind'], label: string, p: V3, lift: number, dist: number, value: number) {
    const g = this.g, list = this.m.markers; if (list.length >= 24) return;
    this.v.set(p.x, p.y + lift, p.z).applyMatrix4(g.rig.cam.matrixWorldInverse);
    const behind = this.v.z > -0.05; this.v.applyMatrix4(g.rig.cam.projectionMatrix);
    let x = this.v.x, y = this.v.y; if (behind) { x = -x; y = -y; }
    const on = !behind && Math.abs(x) < 0.97 && Math.abs(y) < 0.95;
    if (!on) { const k = Math.max(Math.abs(x), Math.abs(y), 1e-3); x = (x / k) * 0.92; y = (y / k) * 0.86; }
    const q = (this.pool[list.length] ??= { x: 0, y: 0, onScreen: true, kind, label: '', dist: 0, value: 0 });
    q.x = ((x + 1) / 2) * g.width; q.y = ((1 - y) / 2) * g.height; q.onScreen = on; q.kind = kind; q.label = label; q.dist = dist; q.value = value;
    list.push(q);
  }
  private markers(p: V3, focus: Ball | undefined) {
    const g = this.g, { sim } = g; this.m.markers.length = 0;
    if (g.phase !== 'build') return;
    // joints matter when you are at the snowman or when they are about to go
    for (const s of sim.stacks.values()) for (const j of s.joints) {
      const d = hyp(j.pos.x - p.x, j.pos.z - p.z);
      if (d < 2.4 || j.load > 0.8) this.put('joint', j.load > 0.8 ? 'Pack me!' : 'Joint', j.pos, 0, d, clamp(j.load));
    }
    const main = g.mainStack(), ms = main === null ? undefined : sim.stacks.get(main);
    if (ms && ms.balls.length > 0) {
      const b = sim.balls.get(ms.balls[0]); if (b) { const d = hyp(b.pos.x - p.x, b.pos.z - p.z); if (d > 6) this.put('stack', ms.balls.length > 1 ? 'Your snowman' : 'Your ball', b.pos, ms.height + 0.25 - b.radius, d, ms.stability); }
    }
    for (const b of sim.balls.values()) {
      if (b === focus || b.state !== 'free' && !(b.state === 'stacked' && g.player.isLone(b)) || b.stack === main) continue;
      const d = hyp(b.pos.x - p.x, b.pos.z - p.z); if (d > 3 && d < 25) this.put('ball', `${Math.round(b.mass)} kg`, b.pos, b.radius + 0.2, d, b.radius);
    }
    g.pickups.forEachMarked(p, (label, pos, d, lift) => this.put('decor', label, pos, lift, d, 0));
  }
}
