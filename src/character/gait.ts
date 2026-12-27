/** Feet. Every stance foot is locked to a world position; swings aim at where the body will be. Nothing here can skate. */
import type { Bus } from '@/core/contracts';
import { groundHeight, groundNormal, onPond } from '@/core/terrain';
import { clamp, damp, mix, sstep } from './channels';

export interface Foot {
  side: 1 | -1; x: number; y: number; z: number; yaw: number;   // world: where the ball of the foot is
  pitch: number; toe: number; roll: number;                     // + = heel up
  swing: boolean; s: number; fx: number; fy: number; fz: number; fyaw: number; fp: number; tx: number; tz: number; tyaw: number;
  dur: number; planted: number; gp: number; gr: number;
}
const mk = (side: 1 | -1): Foot => ({ side, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, toe: 0, roll: 0, swing: false, s: 0, fx: 0, fy: 0, fz: 0, fyaw: 0, fp: 0, tx: 0, tz: 0, tyaw: 0, dur: 0.2, planted: 9, gp: 0, gr: 0 });
const BALL_Z = 0.055, HALF = 0.073;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const N = { x: 0, y: 1, z: 0 };

export interface GaitIn { x: number; y: number; z: number; yaw: number; vx: number; vz: number; depth: number; sink: number; wide: number; back: number; lift: number; airborne: boolean }

export class Gait {
  L = mk(1); R = mk(-1); private feet = [this.L, this.R]; phase = 0; duty = 0.6; cycle = 0.5; speed = 0; moving = 0; run = 0;
  /** impulse of the latest plant, decays fast */
  thud = 0; private started = false; private going = false; private emitCd = 0;
  constructor(private bus: Bus) {}

  private ground(g: GaitIn, x: number, z: number) { return g.y + groundHeight(x, z) - groundHeight(g.x, g.z) - g.sink; }
  private home(f: Foot, g: GaitIn, lead: number, out: { x: number; z: number }) {
    const c = Math.cos(g.yaw), s = Math.sin(g.yaw), lx = f.side * (HALF + g.wide), lz = BALL_Z - g.back;
    out.x = g.x + g.vx * lead + lx * c + lz * s; out.z = g.z + g.vz * lead - lx * s + lz * c; return out;
  }
  reset(g: GaitIn) {
    for (const f of this.feet) { const h = this.home(f, g, 0, T); f.x = h.x; f.z = h.z; f.yaw = g.yaw + f.side * 0.16; f.y = this.ground(g, f.x, f.z); f.swing = false; f.pitch = f.toe = 0; f.planted = 9; this.slope(f); }
    this.started = true; this.going = false; this.phase = 0;
  }
  private slope(f: Foot) {
    groundNormal(f.x, f.z, N); const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    f.gp = clamp(Math.atan2(N.x * s + N.z * c, N.y), -0.5, 0.5); f.gr = clamp(-Math.atan2(N.x * c - N.z * s, N.y), -0.4, 0.4);
  }
  private lift(f: Foot, dur: number) { f.swing = true; f.s = 0; f.dur = dur; f.fx = f.x; f.fy = f.y; f.fz = f.z; f.fyaw = f.yaw; f.fp = f.pitch; }
  private plant(f: Foot, g: GaitIn) {
    f.swing = false; f.x = f.tx; f.z = f.tz; f.yaw = f.tyaw; f.y = this.ground(g, f.x, f.z); f.planted = 0; this.slope(f); this.thud = 1;
    if (this.emitCd <= 0) {
      this.emitCd = 0.06;
      this.bus.emit('footstep', { pos: { x: f.x, y: f.y + g.sink, z: f.z }, foot: f.side > 0 ? 'L' : 'R', depth: g.depth, speed: this.speed, surface: onPond(f.x, f.z) ? 'ice' : g.depth < 0.025 ? 'bare' : 'snow' });
    }
  }

  update(dt: number, g: GaitIn) {
    if (!this.started) this.reset(g);
    const v = Math.hypot(g.vx, g.vz), { L, R } = this; this.speed = v; this.emitCd -= dt; this.thud *= 1 - damp(16, dt);
    const go = v > (this.going ? 0.07 : 0.13) && !g.airborne;
    this.moving += ((go ? 1 : 0) - this.moving) * damp(go ? 11 : 8, dt); this.run = sstep(1.5, 3.2, v);
    // short legs: quick feet. Wading takes longer, higher steps.
    const wade = sstep(0.08, 0.28, g.depth), len = (0.25 + 0.31 * v - 0.017 * v * v) * mix(1, 0.94, wade), T0 = len / Math.max(v, 0.15);
    this.cycle = clamp(T0, 0.25, 1.15); const reach = 0.33; this.duty = clamp(reach / Math.max(0.05, v * this.cycle), 0.27, 0.67);
    if (go && !this.going) { // lead with the foot that is further behind
      const bL = (L.x - g.x) * g.vx + (L.z - g.z) * g.vz, bR = (R.x - g.x) * g.vx + (R.z - g.z) * g.vz; this.phase = bL < bR ? this.duty : (this.duty + 0.5) % 1;
    }
    this.going = go;
    if (go) this.phase = (this.phase + dt / this.cycle) % 1;
    for (const f of this.feet) {
      f.planted += dt; const p = (this.phase + (f.side > 0 ? 0 : 0.5)) % 1, st = p / this.duty, other = f.side > 0 ? R : L;
      if (g.airborne) { // hang under the hips; the caller lifts them
        const h = this.home(f, g, 0, T), k = damp(12, dt); f.swing = false; f.x += (h.x - f.x) * k; f.z += (h.z - f.z) * k; f.yaw += wrap(g.yaw + f.side * 0.12 - f.yaw) * k; f.y = this.ground(g, f.x, f.z); f.pitch += (0.5 - f.pitch) * damp(14, dt); f.toe = 0; continue;
      }
      if (go) {
        if (!f.swing && p >= this.duty) this.lift(f, 0);
        if (f.swing) {
          const s = clamp((p - this.duty) / (1 - this.duty)); if (p < this.duty) { this.plant(f, g); continue; }
          f.s = Math.max(f.s, s); const left = (1 - p) * this.cycle, h = this.home(f, g, left + this.duty * this.cycle * 0.5, T);
          f.tx = h.x; f.tz = h.z; f.tyaw = g.yaw + f.side * mix(0.13, 0.04, this.run);
        }
      } else {
        const h = this.home(f, g, 0, T);
        if (!f.swing) {
          const e = Math.hypot(f.x - h.x, f.z - h.z), a = Math.abs(wrap(g.yaw + f.side * 0.16 - f.yaw));
          if ((e > 0.055 || a > 0.5) && !other.swing && f.planted > 0.05) this.lift(f, clamp(0.26 - e * 0.25, 0.15, 0.26));
        } else { // corrective or finishing step
          f.s += dt / Math.max(0.12, f.dur || 0.18); f.tx = h.x; f.tz = h.z; f.tyaw = g.yaw + f.side * 0.16; if (f.s >= 1) { this.plant(f, g); continue; }
        }
      }
      const run = this.run;
      if (f.swing) {
        const s = f.s, e = s * s * (3 - 2 * s), k = mix(e, s, 0.35), hgt = go ? mix(0.045, 0.12, run) + g.lift + wade * 0.13 : 0.035 + g.lift + wade * 0.06;
        f.x = mix(f.fx, f.tx, k); f.z = mix(f.fz, f.tz, k); f.yaw = f.fyaw + wrap(f.tyaw - f.fyaw) * e;
        const arc = Math.sin(Math.PI * Math.pow(s, mix(0.85, 0.7, wade))); f.y = mix(f.fy, this.ground(g, f.tx, f.tz), e) + hgt * arc;
        const up = go ? mix(0.62, 1.15, run) + wade * 0.25 : 0.35, strike = go ? mix(-0.34, -0.1, run) : 0;
        f.pitch = s < 0.3 ? mix(f.fp, up, sstep(0, 0.3, s)) : mix(up, strike, sstep(0.3, 0.92, s)); f.toe = -Math.max(0, f.pitch) * 0.25;
      } else {
        f.y = this.ground(g, f.x, f.z);
        const heel = go ? sstep(0.52, 1, st) * mix(0.5, 0.95, run) : 0, land = go ? mix(f.pitch, 0, damp(28, dt)) : f.pitch * (1 - damp(20, dt));
        f.pitch = Math.max(heel, 0) > 0.001 ? heel : Math.min(land, 0) || land; f.toe = -Math.max(0, f.pitch) * 0.95;
      }
    }
  }
}
const T = { x: 0, z: 0 };
