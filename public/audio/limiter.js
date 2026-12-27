/** Look-ahead brickwall limiter. Sliding-minimum gain, box-smoothed over the look-ahead, so it never overshoots or clicks. */
class Limiter extends AudioWorkletProcessor {
  constructor() {
    super();
    const n = this.n = Math.round(sampleRate * 0.004);
    this.l = new Float32Array(n); this.r = new Float32Array(n); this.box = new Float32Array(n).fill(1);
    this.qv = new Float32Array(n + 1); this.qi = new Float64Array(n + 1);
    this.head = 0; this.count = 0; this.t = 0; this.w = 0; this.sum = n; this.env = 1;
    this.ceil = 10 ** (-2.7 / 20); this.rel = 1 - Math.exp(-1 / (sampleRate * 0.09));
  }
  process(inputs, outputs) {
    const inp = inputs[0], out = outputs[0], n = this.n, cap = n + 1, { l, r, box, qv, qi, ceil, rel } = this;
    const oL = out[0], oR = out[1] ?? out[0], iL = inp[0], iR = inp[1] ?? inp[0];
    for (let i = 0; i < oL.length; i++) {
      const a = iL ? iL[i] : 0, b = iR ? iR[i] : 0, p = Math.max(Math.abs(a), Math.abs(b)), g = p > ceil ? ceil / p : 1;
      while (this.count && qv[(this.head + this.count - 1) % cap] >= g) this.count--;
      const k = (this.head + this.count) % cap; qv[k] = g; qi[k] = this.t; this.count++;
      if (qi[this.head] <= this.t - n) { this.head = (this.head + 1) % cap; this.count--; }
      const m = qv[this.head];
      this.env = m < this.env ? m : this.env + (m - this.env) * rel;
      const w = this.w;
      this.sum += this.env - box[w]; box[w] = this.env;
      l[w] = a; r[w] = b;
      const o = this.w = w + 1 === n ? 0 : w + 1, gain = Math.min(1, this.sum / n);
      oL[i] = l[o] * gain; oR[i] = r[o] * gain; this.t++;
    }
    if (this.t % 48000 < 128) { let s = 0; for (let i = 0; i < n; i++) s += box[i]; this.sum = s; }   // cancel float drift
    return true;
  }
}
registerProcessor('snow-limiter', Limiter);
