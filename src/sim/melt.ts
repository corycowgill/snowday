/** Energy balance per surface texel. Everything is driven by elapsed clock hours. */
import { SURF_N } from '../core/ballSurface';
import type { V3 } from '../core/contracts';
import type { DayState } from '../core/day';
import { shadeAt } from '../core/layout';
import { groundHeight } from '../core/terrain';
import type { Core } from './core';
import { coverage, neckCover } from './decorate';
import { chunk, shatter } from './dynamics';
import { clamp, norm, rot, smooth, unrot, v3 } from './math';
import { DX, DY, DZ, GRAIN, polish, settle, WT } from './surface';
import { T } from './tuning';
import type { SimBall } from './types';

const S = v3(), castX: number[] = [], castY: number[] = [], castZ: number[] = [], castR: number[] = [], castK: number[] = [], t = v3();

/** Melt one ball by its accumulated hours. */
function meltBall(C: Core, b: SimBall, day: DayState, dh: number) {
  if (!b.insul) coverage(C, b);
  const s = b.surface, ins = b.insul!, hot = b.hot!, R = b.radius, sun = day.sunDir, warm = Math.max(0, day.airTemp);
  const shade = shadeAt(b.pos.x, b.pos.y, b.pos.z, sun.x, sun.y, sun.z), st = C.stacks.get(b.stack); if (st) st.info.shade = b.index === 0 ? shade : (st.info.shade * 3 + shade) / 4;
  const cold = clamp((day.airTemp + 6) / 7, 0.08, 1), hard = 350 / clamp(b.density, 220, 550), wet = (1 + T.MELT_WET * Math.min(0.15, b.wetness)) * (1 - T.CHILL_HOLD * C.chill), dirt = 1 + T.MELT_DIRT * b.dirt;
  const kS = T.MELT_SUN * day.sunPower * (1 - shade) * cold * hard * wet * dirt * dh, kD = (T.MELT_SKY * day.sunPower * cold + T.MELT_AIR * warm) * hard * wet * dh;
  unrot(b.quat, sun, S); let nc = 0;
  const cast = (p: V3, r: number, k: number) => {
    t.x = p.x - b.pos.x; t.y = p.y - b.pos.y; t.z = p.z - b.pos.z; const a = t.x * sun.x + t.y * sun.y + t.z * sun.z;
    if (a < -R || t.x * t.x + t.y * t.y + t.z * t.z - a * a > (R * 1.2 + r) ** 2) return;
    unrot(b.quat, t, t); castX[nc] = t.x; castY[nc] = t.y; castZ[nc] = t.z; castR[nc] = r; castK[nc++] = k;
  };
  if (kS > 0) {
    if (st) for (const id of st.info.balls) if (id !== b.id) { const o = C.balls.get(id)!; cast(o.pos, o.radius, 0.9); }
    for (const q of C.decor.values()) if (q.d.shade > 0 && q.ball >= 0) { const u = rot(q.quat, v3(0, q.d.reach > 0.2 ? q.d.reach * 1.9 : 0.05, 0)); cast(v3(q.pos.x + u.x, q.pos.y + u.y, q.pos.z + u.z), q.d.shade, 0.85); }
  }
  let lost = 0, sunny = 0;
  for (let i = 0; i < SURF_N; i++) {
    let m = kD; const q = s[i], x = DX[i], y = DY[i], z = DZ[i], c = x * S.x + y * S.y + z * S.z;
    if (c > 0 && kS > 0) {
      let k = c; const r = R * q;
      for (let j = 0; j < nc; j++) {
        const ax = castX[j] - x * r, ay = castY[j] - y * r, az = castZ[j] - z * r, a = ax * S.x + ay * S.y + az * S.z; if (a <= 0) continue;
        const d2 = ax * ax + ay * ay + az * az - a * a, r2 = castR[j] * castR[j]; if (d2 < r2) k *= 1 - castK[j] * Math.min(1, (1 - d2 / r2) * 4);
      }
      m += kS * k * (1 + T.MELT_HEAT * hot[i]); sunny += WT[i] * k;
    }
    m *= (1 - 0.9 * ins[i]) * (0.72 + 0.56 * GRAIN[i]);
    const e = Math.min(m / R, 0.2 * q); s[i] = q - e; lost += WT[i] * e * q * q;
  }
  const kg = Math.min(b.mass * 0.6, 3 * lost * b.mass), depth = lost * R; // depth = mean metres lost
  if (st && depth > 0) for (const i of [b.index - 1, b.index]) { const j = st.joints[i]; if (!j) continue; const d = depth * (1 - 0.9 * neckCover(C, st, i)); j.erode += d * T.MELT_NECK * (1 - 0.6 * j.collar); j.collar = Math.max(0, j.collar - d * T.MELT_COLLAR); }
  b.mass -= kg; polish(b, clamp((depth / R) * 45, 0, 0.7));
  // part of the water soaks in; small balls and warm air go sodden first; cold air dries it back a little
  const soak = T.MELT_SOAK * day.thaw * smooth(-1.5, 2, day.airTemp) * (0.38 + 0.62 * (1 - shade)) * Math.min(2, 0.3 / b.radius) * dh;
  b.wetness = clamp(b.wetness + (0.03 * kg) / b.mass + soak - 0.002 * Math.max(0, -day.airTemp) * dh * (b.wetness > 0.03 ? 1 : 0), 0, 0.2);
  settle(b); C.setMass(b);
  b.meltRate += (clamp(depth / dh / 0.03) - b.meltRate) * 0.5; b.dripAcc = Math.min(4, b.dripAcc + kg * 9);
  b.slumpAcc += depth * (b.wetness > 0.09 ? 1 : 0.15) * (0.4 + sunny * 2);
  const low = b.pos.y - R - groundHeight(b.pos.x, b.pos.z) < 0.35;
  if (low && kg > 0) { b.puddle = Math.min(1.5 * R + 0.15, Math.max(b.puddle, R * 0.45) + (kg * 0.035) / Math.max(0.2, b.puddle + R)); C.field.wetten(b.pos.x, b.pos.z, R + b.puddle * 0.6, kg * 0.02, kg * 0.004); }
  else if (kg > 0 && st) { const base = C.balls.get(st.info.balls[0])!; base.puddle = Math.min(1.5 * base.radius + 0.15, base.puddle + kg * 0.02); }
  if (b.slumpAcc > 0.035) { b.slumpAcc = 0; slump(C, b, sun); }
  if (b.mass < T.MIN_MASS || b.radius < 0.06) shatter(C, b, 'crumble');
}

/** A sodden slab lets go of the sunny side. */
function slump(C: Core, b: SimBall, sun: V3) {
  const w = norm(v3(sun.x + (C.rng() - 0.5) * 1.2, 0.15 + C.rng() * 0.5, sun.z + (C.rng() - 0.5) * 1.2)), d = unrot(b.quat, w), s = b.surface; let v = 0;
  for (let i = 0; i < SURF_N; i++) { const c = DX[i] * d.x + DY[i] * d.y + DZ[i] * d.z; if (c > 0.82) { const e = 0.07 * Math.min(1, (c - 0.82) * 14) * s[i]; s[i] -= e; v += 3 * WT[i] * e * s[i] * s[i]; } }
  const kg = v * b.mass; b.mass -= kg; settle(b); C.setMass(b);
  const p = v3(b.pos.x + w.x * b.radius, b.pos.y + w.y * b.radius, b.pos.z + w.z * b.radius);
  for (let i = 0; i < 3; i++) chunk(C, { ...p }, v3(w.x * 0.4 + C.rng() * 0.3, 0.1, w.z * 0.4 + C.rng() * 0.3), b.radius * (0.08 + 0.07 * C.rng()), b.wetness);
  C.field.give(p.x, p.z, 0.25, kg, b.wetness); C.emit('slump', { ball: b.id, pos: p });
}

export function stepMelt(C: Core, day: DayState, dt: number, dh: number) {
  C.chill = Math.max(0, C.chill - (Math.max(0, day.airTemp) * dh) / T.CHILL);
  C.drips = Math.min(2, C.drips + dt * T.DRIP_RATE);
  const list = [...C.balls.values()]; if (!list.length) return;
  for (const b of list) b.meltAcc += dh;
  const peak = T.MELT_SUN * day.sunPower + T.MELT_AIR * Math.max(0, day.airTemp) + 1e-4;
  // one or two balls a step, and only once there is something worth re-uploading to the GPU
  for (let k = 0, done = 0; k < list.length && done < 2; k++) {
    const b = list[C.meltTurn++ % list.length]; if (!C.balls.has(b.id) || b.meltAcc * peak < 4e-4) continue;
    let a = b.meltAcc; b.meltAcc = 0; done++;
    while (a > 1e-7 && C.balls.has(b.id)) { const e = Math.min(a, 0.12); meltBall(C, b, day, e); a -= e; }
  }
  for (const b of list) {
    if (b.dripAcc < 1 || C.drips < 1 || !C.balls.has(b.id) || b.state === 'pushed') continue;
    if (C.rng() > dt * 8 * (0.15 + b.meltRate)) continue;
    b.dripAcc -= 1; C.drips -= 1; // from the belly, biased to the sunny side
    const a = Math.atan2(day.sunDir.z, day.sunDir.x) + (C.rng() + C.rng() - 1) * 2.4, y = -0.15 - 0.55 * C.rng(), h = Math.sqrt(1 - y * y);
    C.emit('drip', { pos: { x: b.pos.x + Math.cos(a) * h * b.radius, y: b.pos.y + y * b.radius, z: b.pos.z + Math.sin(a) * h * b.radius }, size: 0.3 + 0.7 * C.rng() });
  }
}
