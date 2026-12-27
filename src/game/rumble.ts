import type { Bus } from '../core/contracts';
import type { Input } from './input';
import type { Player } from './player';

/** What the pad's motors say. Strong is the heavy left one, weak the buzzy right one. */
export class Rumble {
  private t = 0; private off: (() => void)[] = [];
  constructor(bus: Bus, private input: Input, private on: () => boolean) {
    const kick = (strong: number, weak: number, ms: number) => { if (this.on()) this.input.rumble(strong, weak, ms); };
    this.off.push(
      bus.on('stacked', () => kick(0.7, 0.3, 180)), bus.on('collapse', (e) => kick(1, 0.8, 350 + Math.min(350, e.mass * 3))),
      bus.on('ballBroke', () => kick(0.7, 0.6, 220)), bus.on('crack', (e) => kick(0.1, 0.25 + 0.5 * e.severity, 110)),
      bus.on('packed', () => kick(0.12, 0.3, 60)), bus.on('jointPacked', () => kick(0.12, 0.3, 60)), bus.on('decorPlaced', () => kick(0.2, 0.45, 80)),
      bus.on('liftFail', () => kick(0.6, 0.2, 260)), bus.on('photo', () => kick(0, 0.6, 60)), bus.on('starSlam', () => kick(0.8, 0.3, 160)),
      bus.on('impact', (e) => { if (e.strength > 0.3) kick(0.5 * e.strength, 0.3 * e.strength, 130); }),
    );
  }
  /** the steady part: snow grinding under a rolling ball, arms shaking under a heavy one */
  update(dt: number, p: Player, speed: number) {
    if ((this.t -= dt) > 0 || !this.on()) return; this.t = 0.1;
    const m = p.heldBall?.mass ?? 0;
    if (p.state === 'roll' && speed > 0.3) this.input.rumble(Math.min(0.28, 0.03 + m / 260), 0.06, 130, true);
    else if ((p.state === 'lift' || p.state === 'carry') && p.effort > 0.5) this.input.rumble(0.12 * p.effort, 0.3 * p.effort * (1.2 - p.stamina * 0.7), 130, true);
  }
  dispose() { this.off.forEach((f) => f()); }
}
