import type { SnowField } from '../core/contracts';
import { dayStateAt, snowKind, stickiness, type DayConfig, type DayState } from '../core/day';
import { LAYOUT, shadeAt } from '../core/layout';
import { FIELD_CELL, FIELD_RES as N, groundHeight, POND } from '../core/terrain';
import { clamp, lerp, noise2, smooth } from './math';
import { T } from './tuning';

const HALF = 24, SN = 64, SC = 48 / SN;
/** Loose snow on the ground, kg/m3. */
export const fieldDensity = (w: number, c: number) => 88 + 1050 * w + 170 * c;

export class Field implements SnowField {
  depth = new Float32Array(N * N); wetness = new Float32Array(N * N); compaction = new Float32Array(N * N);
  dirty: SnowField['dirty'] = null;
  private shade = new Float32Array(SN * SN); private shadeRow = 0;
  private rowHour = new Float64Array(N); private row = 0; private sinceDirty = 0;
  private wet0 = 0;
  /** result of the last take() */
  got = { mass: 0, wet: 0, bare: 0 };

  clearDirty() { this.dirty = null; }
  mark(x0: number, z0: number, x1: number, z1: number) {
    x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(N, x1); z1 = Math.min(N, z1);
    if (x1 <= x0 || z1 <= z0) return;
    const d = this.dirty;
    if (!d) this.dirty = { x0, z0, x1, z1 };
    else { d.x0 = Math.min(d.x0, x0); d.z0 = Math.min(d.z0, z0); d.x1 = Math.max(d.x1, x1); d.z1 = Math.max(d.z1, z1); }
  }

  reset(day: DayConfig, seed: number) {
    this.wet0 = day.snowWetness;
    const st = dayStateAt(day, day.startHour), sunny = new Float32Array(SN * SN);
    for (let i = 0; i < SN * SN; i++) {
      const x = ((i % SN) + 0.5) * SC - HALF, z = (Math.floor(i / SN) + 0.5) * SC - HALF, y = groundHeight(x, z);
      let s = 0;
      for (const h of [9, 10.5, 12]) { const d = dayStateAt(day, h).sunDir; s += 1 - shadeAt(x, y, z, d.x, d.y, d.z); }
      sunny[i] = s / 3; this.shade[i] = shadeAt(x, y, z, st.sunDir.x, st.sunDir.y, st.sunDir.z);
    }
    for (let iz = 0; iz < N; iz++) {
      const z = (iz + 0.5) * FIELD_CELL - HALF; this.rowHour[iz] = day.startHour;
      for (let ix = 0; ix < N; ix++) {
        const x = (ix + 0.5) * FIELD_CELL - HALF, i = iz * N + ix;
        const big = noise2(x * 0.16 + 9, z * 0.16, seed), mid = noise2(x * 0.5, z * 0.42, seed + 1), fine = noise2(x * 2.3, z * 2.3, seed + 2);
        let d = day.snowDepth * (0.74 + 0.3 * big + 0.17 * mid + 0.06 * fine);
        const p = Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);
        d = lerp(0.012 + 0.02 * mid, d, smooth(0.86, 1.06, p));
        this.depth[i] = d;
        const dry = clamp(1 - day.snowWetness / 0.012);
        let w = day.snowWetness * (0.78 + 0.44 * noise2(x * 0.22, z * 0.22 + 40, seed + 3));
        w += dry * 0.011 * this.coarse(sunny, x, z) * noise2(x * 0.3 + 70, z * 0.3, seed + 4); // damp sunny patches on a powder day
        this.wetness[i] = w; this.compaction[i] = 0.05 * fine;
      }
    }
    for (const o of LAYOUT) {
      const reach = Math.max(o.canopy?.r ?? 0, o.collider?.kind === 'box' ? Math.hypot(o.collider.hx, o.collider.hz) + 1.6 : (o.collider?.r ?? 0) + 0.5);
      const c = Math.cos(o.rot), s = Math.sin(o.rot);
      this.each(o.x, o.z, reach, (i, x, z, dist) => {
        let k = 1;
        if (o.canopy && o.model !== 'oak_bare') k *= 1 - 0.72 * (1 - smooth(o.canopy.r * 0.45, o.canopy.r, dist));
        const q = o.collider;
        if (q?.kind === 'box') {
          const rx = x - o.x, rz = z - o.z, lx = Math.abs(c * rx - s * rz) - q.hx, lz = Math.abs(s * rx + c * rz) - q.hz;
          const out = lx < 0 && lz < 0 ? Math.max(lx, lz) : Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
          k *= smooth(-0.02, 0.14, out) * (1 + 0.32 * Math.exp(-(((out - 0.55) / 0.35) ** 2)) * Math.min(1, q.hy)); // wind drift at walls
        } else if (q) k *= smooth(q.r * 0.8, q.r + 0.2, dist);
        this.depth[i] *= k;
      });
    }
    this.row = 0; this.shadeRow = 0; this.sinceDirty = 0; this.dirty = { x0: 0, z0: 0, x1: N, z1: N };
  }

  private coarse(a: Float32Array, x: number, z: number) {
    const fx = clamp((x + HALF) / SC - 0.5, 0, SN - 1.001), fz = clamp((z + HALF) / SC - 0.5, 0, SN - 1.001);
    const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = iz * SN + ix;
    return (a[k] * (1 - tx) + a[k + 1] * tx) * (1 - tz) + (a[k + SN] * (1 - tx) + a[k + SN + 1] * tx) * tz;
  }

  /** Weather for a few rows; each row remembers when it was last visited, so any clock speed works. */
  evolve(dt: number, day: DayState) {
    this.sinceDirty += dt;
    const s = day.sunDir;
    { const iz = this.shadeRow; this.shadeRow = (iz + 1) % SN; const z = (iz + 0.5) * SC - HALF;
      for (let ix = 0; ix < SN; ix++) { const x = (ix + 0.5) * SC - HALF; this.shade[iz * SN + ix] = shadeAt(x, groundHeight(x, z), z, s.x, s.y, s.z); } }
    const c = day.config, warm = Math.max(0, day.airTemp), cold = Math.max(0, -day.airTemp);
    const sunT = clamp((day.airTemp + 9) / 8, 0.5, 1) * day.sunPower;
    for (let n = 0; n < T.FIELD_ROWS_PER_STEP; n++) {
      const iz = this.row; this.row = (iz + 1) % N;
      if (this.row === 0 && this.sinceDirty > T.FIELD_DIRTY_EVERY) { this.mark(0, 0, N, N); this.sinceDirty = 0; }
      const dh = clamp(day.hour - this.rowHour[iz], 0, 1); this.rowHour[iz] = day.hour;
      if (dh <= 0) continue;
      const z = (iz + 0.5) * FIELD_CELL - HALF;
      const air = T.WET_AIR * warm * dh, fr = T.REFREEZE * cold * dh, fall = T.SNOWFALL * c.snowfall * (day.airTemp < 1 ? 1 : 0) * dh;
      for (let ix = 0, i = iz * N; ix < N; ix++, i++) {
        const d = this.depth[i]; if (d <= 0.0005) continue;
        const lit = 1 - this.coarse(this.shade, (ix + 0.5) * FIELD_CELL - HALF, z);
        let w = this.wetness[i];
        w += T.WET_SUN * sunT * lit * dh * (w < 0.02 ? 1 : 0.5) + air;
        if (w > this.wet0) w = Math.max(this.wet0, w - fr * (1 - 0.7 * lit) * Math.min(1, w * 30));
        this.wetness[i] = Math.min(0.2, w);
        const thin = (T.THIN_SUN * day.sunPower * lit * day.thaw + T.THIN_AIR * warm) * dh * (0.6 + Math.min(1, w * 8));
        this.depth[i] = Math.max(0, d - thin + fall);
      }
    }
  }

  each(x: number, z: number, r: number, f: (i: number, x: number, z: number, dist: number) => void) {
    const x0 = Math.max(0, Math.floor((x - r + HALF) / FIELD_CELL)), x1 = Math.min(N - 1, Math.floor((x + r + HALF) / FIELD_CELL));
    const z0 = Math.max(0, Math.floor((z - r + HALF) / FIELD_CELL)), z1 = Math.min(N - 1, Math.floor((z + r + HALF) / FIELD_CELL));
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const cx = (ix + 0.5) * FIELD_CELL - HALF, cz = (iz + 0.5) * FIELD_CELL - HALF, d = Math.hypot(cx - x, cz - z);
      if (d < r) f(iz * N + ix, cx, cz, d);
    }
    this.mark(x0, z0, x1 + 1, z1 + 1);
  }

  depthAt(x: number, z: number) { return this.bil(this.depth, x, z); }
  wetAt(x: number, z: number) { return this.bil(this.wetness, x, z); }
  compAt(x: number, z: number) { return this.bil(this.compaction, x, z); }
  private bil(a: Float32Array, x: number, z: number) {
    const fx = clamp((x + HALF) / FIELD_CELL - 0.5, 0, N - 1.001), fz = clamp((z + HALF) / FIELD_CELL - 0.5, 0, N - 1.001);
    const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = iz * N + ix;
    return (a[k] * (1 - tx) + a[k + 1] * tx) * (1 - tz) + (a[k + N] * (1 - tx) + a[k + N + 1] * tx) * tz;
  }
  sample(x: number, z: number) {
    const wetness = this.wetAt(x, z);
    return { depth: this.depthAt(x, z), wetness, compaction: this.compAt(x, z), kind: snowKind(wetness) };
  }

  /**
   * Lift snow under a disc that travelled `dx`, as if a parabolic strip of centre depth `lift` were peeled off.
   * Leaves mass, water and bare-ground share in `got`.
   */
  take(x: number, z: number, r: number, lift: number, dx: number, squash: number) {
    const k = (dx * lift) / (1.333 * r), A = FIELD_CELL * FIELD_CELL; let m = 0, wm = 0, bare = 0, n = 0;
    this.each(x, z, r, (i, _x, _z, dist) => {
      const g = 1 - (dist * dist) / (r * r), d = this.depth[i], w = this.wetness[i], c = this.compaction[i];
      const t = Math.min(d, k * g * (0.5 + 0.5 * stickiness(w))), kg = t * A * fieldDensity(w, c);
      m += kg; wm += kg * w; n++; if (d < 0.03) bare++;
      const sq = Math.min(0.5, (squash * g * dx) / r) * (1 - c);
      this.depth[i] = (d - t) * (1 - 0.5 * sq); this.compaction[i] = c + (1 - c) * sq;
    });
    this.got.mass = m; this.got.wet = m > 0 ? wm / m : 0; this.got.bare = n ? bare / n : 0;
    return m;
  }
  /** Put loose snow back on the ground. */
  give(x: number, z: number, r: number, kg: number, wet: number, cap = 0.5) {
    if (!(kg > 0)) return;
    const dv = kg / fieldDensity(wet, 0), h = (dv / (Math.PI * r * r)) * 2;
    this.each(x, z, r, (i, _x, _z, dist) => {
      const d = this.depth[i], a = h * (1 - (dist * dist) / (r * r)) * clamp((cap - d) / (cap * 0.4));
      this.wetness[i] = (this.wetness[i] * d + wet * a) / (d + a + 1e-6); this.depth[i] = d + a; this.compaction[i] *= d / (d + a + 1e-6);
    });
  }
  /** Loose snow cannot stand steeper than its angle of repose: let it slide around a disturbed spot. */
  slide(x: number, z: number, r: number) {
    const D = this.depth, max = FIELD_CELL * 0.8;
    this.each(x, z, r, (i) => {
      for (const n of [i + 1, i + N]) { if (n >= N * N) continue; const e = D[i] - D[n], a = Math.abs(e); if (a > max) { const m = (a - max) * 0.3 * Math.sign(e); D[i] -= m; D[n] += m; } }
    });
  }
  /** Tread down: boots. */
  press(x: number, z: number, r: number, amount: number) {
    this.each(x, z, r, (i, _x, _z, dist) => {
      const g = amount * (1 - (dist / r) ** 4), c = this.compaction[i], dc = (1 - c) * g;
      this.compaction[i] = c + dc; this.depth[i] *= 1 - 0.55 * dc;
    });
  }
  wetten(x: number, z: number, r: number, dw: number, melt: number) {
    this.each(x, z, r, (i, _x, _z, dist) => { const g = 1 - dist / r; this.wetness[i] = Math.min(0.2, this.wetness[i] + dw * g); this.depth[i] = Math.max(0, this.depth[i] - melt * g); });
  }
}
