import type { HudModel, Verb } from '../core/contracts';
import type { Game } from './game';
import { hyp, wrapPi } from './util';

interface Step { title: string; text: string | ((g: Game) => string); verb: Verb | null; done: (g: Game, t: Tutorial) => boolean }
const biggest = (g: Game) => { let r = 0; for (const b of g.sim.balls.values()) r = Math.max(r, b.radius); return r; };
const tallest = (g: Game) => { let n = 0; for (const s of g.sim.stacks.values()) n = Math.max(n, s.balls.length); return n; };

/** Learn by doing. Each step ends when the thing is done, also when the player was ahead of us. */
const STEPS: Step[] = [
  { title: 'Stretch your legs', text: 'Take a walk. Fresh snow, best sound there is.', verb: 'move', done: (_g, t) => t.walked > 2.5 },
  { title: 'Start a snowball', text: 'Hold to grab some snow, then walk to roll it.', verb: 'primary', done: (g) => biggest(g) > 0.2 },
  { title: 'Make it the base', text: 'Knee high is good. Keep turning or you get a log.', verb: 'move', done: (g, t) => (biggest(g) > 0.27 && t.turned > 2) || biggest(g) > 0.34 },
  { title: 'Give it a pat', text: 'Packed snow is strong snow. Four good ones.', verb: 'pat', done: (g) => g.stats.pats >= 4 },
  { title: 'Now a smaller one', text: 'Roll a second ball, two thirds the size.', verb: 'primary', done: (g) => g.sim.balls.size >= 2 && [...g.sim.balls.values()].filter((b) => b.radius > 0.17).length >= 2 },
  { title: 'Pick it up', text: 'Close to it, lift. Big ones need a steady heave.', verb: 'lift', done: (g) => g.player.state === 'carry' || tallest(g) >= 2 },
  { title: 'Stack it', text: 'Carry it over, look to aim, then set it down dead centre.', verb: 'primary', done: (g) => tallest(g) >= 2 },
  { title: 'Glue the joint', text: 'Hold to smear snow into the gap.', verb: 'scoop', done: (g) => g.stats.packs >= 2 },
  { title: 'Dress it up', text: (g) => (g.bagCount() > 0 ? 'Open your bag beside the snowman.' : 'Raid the crate near the house first.'), verb: 'bag', done: (g) => g.stats.placed >= 1 },
];

export class Tutorial {
  active = false; walked = 0; turned = 0;
  private i = 0; private held = 0; private heading: number | null = null;
  private view: NonNullable<HudModel['tutorial']> = { step: 1, total: STEPS.length, title: '', text: '', verb: null };
  constructor(private g: Game, private onDone: (skipped: boolean) => void) {}
  start(on: boolean) { this.active = on; this.i = 0; this.held = 0; this.walked = this.turned = 0; this.heading = null; }
  /** Clock runs slower until the first proper ball exists: nobody should lose daylight to reading. */
  get clockScale() { return !this.active || this.g.day.config.snowWetness < 0.012 ? 1 : /* dry snow needs the sun to move */ this.i < 2 ? 0.25 : 0.7; }
  update(dt: number) {
    if (!this.active) return;
    const g = this.g, v = g.sim.player.vel, sp = hyp(v.x, v.z);
    this.walked += sp * dt;
    if (g.player.state === 'roll' && sp > 0.2) {
      const h = Math.atan2(v.x, v.z);
      if (this.heading !== null) this.turned += Math.abs(wrapPi(h - this.heading));
      this.heading = h;
    } else this.heading = null;
    if (g.player.state !== 'ramp' && g.input.holdTime('back') > 0.8) { g.input.mute('back'); this.finish(true); return; }
    this.held += dt;
    let to = this.i; // whoever skips ahead takes the lessons in between with them
    if (this.held > 0.7) for (let k = STEPS.length - 1; k >= this.i; k--) if (STEPS[k].done(g, this)) { to = k + 1; break; }
    if (to > this.i) { this.i = to; this.held = 0; g.bus.emit('uiSelect', {}); if (this.i >= STEPS.length) this.finish(false); }
  }
  private finish(skipped: boolean) { this.active = false; this.onDone(skipped); }
  model(): HudModel['tutorial'] {
    if (!this.active) return null;
    const s = STEPS[this.i], v = this.view;
    v.step = this.i + 1; v.title = s.title; v.verb = s.verb;
    v.text = typeof s.text === 'string' ? s.text : s.text(this.g);
    if (this.i === 0) v.text += this.g.input.device === 'touch' ? ' (Hold this card to skip lessons.)' : this.g.input.device === 'gamepad' ? ' (Hold B to skip lessons.)' : ' (Hold Backspace to skip lessons.)';
    return v;
  }
}
