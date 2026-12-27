import type { Bus, HudModel } from '../core/contracts';
import { FELL_LINES, MILES, SAY, type Line, type Tone } from './copy';
import { pick } from './util';

type Toast = NonNullable<HudModel['toast']>;
const RANK: Record<Tone, number> = { good: 1, warn: 2, bad: 3 };

/** Decides what is worth saying, once, and not over something more important. */
export class Narrator {
  toast: Toast | null = null;
  private id = 0; private age = 0; private last = new Map<string, number>(); private now = 0;
  private queue: { line: Line; until: number }[] = [];
  private miles = new Set<string>();
  constructor(private bus: Bus) {}
  reset() { this.toast = null; this.queue.length = 0; this.last.clear(); this.miles.clear(); }
  /** cooldown: do not repeat the same line for this many seconds */
  say(key: keyof typeof SAY, cooldown = 8) {
    if (this.now - (this.last.get(key) ?? -1e9) < cooldown) return false;
    this.last.set(key, this.now); this.show(SAY[key] as Line); return true;
  }
  show(line: Line) {
    if (this.toast && this.age < 1.6 && RANK[line[2]] <= RANK[this.toast.tone]) {
      if (this.queue.length < 2) this.queue.push({ line, until: this.now + 5 });
      return;
    }
    this.toast = { id: ++this.id, title: line[0], detail: line[1], tone: line[2] }; this.age = 0;
  }
  milestone(key: keyof typeof MILES) {
    if (this.miles.has(key)) return false;
    this.miles.add(key);
    const [title, detail] = MILES[key];
    this.show([title, detail, 'good']); this.bus.emit('milestone', { title, detail });
    return true;
  }
  quip() { this.show([pick(FELL_LINES), 'Pick up the pieces.', 'bad']); }
  update(dt: number) {
    this.now += dt; this.age += dt;
    if (this.toast && this.age > 3.4) this.toast = null;
    if (!this.toast || this.age > 1.8) {
      const n = this.queue.shift();
      if (n && n.until > this.now) { this.toast = null; this.show(n.line); }
    }
  }
}

/** Watches the player struggle and offers one useful sentence. */
export class Hints {
  private dry = 0; private thaw = 0; private red = 0; private logT = 0;
  constructor(private n: Narrator) {}
  reset() { this.dry = this.thaw = this.red = this.logT = 0; }
  failedStart(reason: '' | 'noSnow' | 'tooDry' | 'slush') {
    if (reason === 'tooDry') { this.dry++; this.n.say('tooDry', this.dry > 2 ? 14 : 4); }
    else if (reason === 'noSnow') this.n.say('noSnow', 5);
    else if (reason === 'slush') this.n.say('slush', 5);
  }
  update(dt: number, s: { maxLoad: number; thaw: number; progress: number; rolling: { roundness: number; radius: number } | null }): 0 | 1 | 2 | 3 {
    this.red = s.maxLoad > 0.82 ? this.red + dt : 0;
    if (this.red > 1) this.n.say('jointRed', 25);
    this.logT = s.rolling && s.rolling.radius > 0.2 && s.rolling.roundness < 0.55 ? this.logT + dt : 0;
    if (this.logT > 1.5) this.n.say('log', 40);
    const lvl = s.progress > 0.88 ? 3 : s.thaw > 0.68 || s.progress > 0.68 ? 2 : s.thaw > 0.42 || s.progress > 0.42 ? 1 : 0;
    if (lvl > this.thaw) { this.thaw = lvl; this.n.say(lvl === 3 ? 'thaw3' : lvl === 2 ? 'thaw2' : 'thaw1', 0); return lvl; }
    return 0;
  }
}
