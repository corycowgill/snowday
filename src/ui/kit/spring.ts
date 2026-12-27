/** Damped spring, sub-stepped so a long frame cannot blow it up. */
export class Spring {
  v = 0;
  constructor(public x = 0, public k = 220, public c = 20) {}
  step(dt: number, to: number): number {
    let t = Math.min(dt, 0.1);
    while (t > 0) {
      const h = Math.min(t, 1 / 120);
      this.v += ((to - this.x) * this.k - this.v * this.c) * h;
      this.x += this.v * h; t -= h;
    }
    return this.x;
  }
  kick(v: number) { this.v += v; }
  set(x: number) { this.x = x; this.v = 0; }
}
/** Frame-rate independent exponential approach. */
export const approach = (x: number, to: number, rate: number, dt: number) => to + (x - to) * Math.exp(-rate * dt);
