import type { RenderApi, Settings } from '../core/contracts';
type Q = Settings['quality'];
const ORDER: Q[] = ['low', 'medium', 'high'];

/** Steps quality down when frames stay slow. The player's own setting is the ceiling and is never overwritten. */
export class Quality {
  private now: Q = 'high'; private slow = 0; private grace = 4; private avg = 0.016; private worst = 0; private worstT = 0; private n = 0; private sum = 0; private good = 0; private retries = 2;
  constructor(private render: RenderApi, private want: () => Q) { this.now = want(); }
  set() { this.now = this.want(); this.render.setQuality(this.now); this.slow = 0; this.grace = 4; }
  sample(dt: number) {
    if (dt > 0.5) return; // tab switch or a loading hitch, not the GPU
    this.avg += (dt - this.avg) * 0.05; this.n++; this.sum += dt;
    this.worstT -= dt; if (dt > this.worst || this.worstT < 0) { this.worst = dt; this.worstT = 3; }
    if ((this.grace -= dt) > 0) return;
    this.slow = this.avg > 0.0235 ? this.slow + dt : Math.max(0, this.slow - dt * 2);
    if (this.slow > 4) {
      const i = ORDER.indexOf(this.now); this.slow = 0; this.grace = 5;
      if (i > 0) { this.now = ORDER[i - 1]; this.render.setQuality(this.now); }
    }
    // something else may have been hogging the machine: try again, but not for ever
    this.good = this.now !== this.want() && this.avg < 0.0175 ? this.good + dt : 0;
    if (this.good > 15 && this.retries > 0) { this.retries--; this.good = 0; this.grace = 3; this.now = ORDER[ORDER.indexOf(this.now) + 1]; this.render.setQuality(this.now); }
  }
  stats() { return { fps: Math.round(1 / this.avg), avgFps: Math.round(this.n / Math.max(1e-3, this.sum)), worstMs: Math.round(this.worst * 1000), quality: this.now }; }
}
