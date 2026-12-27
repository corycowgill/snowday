/** Mittens: scoop, start, pat, flatten, shave, and the ray that finds the snow under the cursor. */
import { sampleSurface } from '../core/ballSurface';
import type { V3 } from '../core/contracts';
import { stickiness } from '../core/day';
import { FIELD_CELL } from '../core/terrain';
import type { Core } from './core';
import { shatter } from './dynamics';
import { fieldDensity } from './field';
import { clamp, finite, norm, rot, unrot, v3 } from './math';
import { restHeight } from './roll';
import { settleOnGround } from './stacks';
import { clipTop, dent, localDir, settle, surfaceNormal, volume } from './surface';
import { T } from './tuning';
import type { SimBall } from './types';

export function scoop(C: Core, x: number, z: number, r: number, cap = 0.55): { kg: number; wet: number } {
  if (!finite(x, z, r)) return { kg: 0, wet: 0 };
  r = clamp(r, 0.1, 1); const F = C.field, A = FIELD_CELL * FIELD_CELL; let have = 0;
  F.each(x, z, r, (i, _x, _z, d) => { have += Math.max(0, F.depth[i] - 0.01) * (1 - (d / r) ** 2) * A * fieldDensity(F.wetness[i], F.compaction[i]); });
  const k = have > 0 ? Math.min(0.85, cap / have) : 0; let kg = 0, wm = 0;
  F.each(x, z, r, (i, _x, _z, d) => { const t = Math.max(0, F.depth[i] - 0.01) * (1 - (d / r) ** 2) * k, m = t * A * fieldDensity(F.wetness[i], F.compaction[i]); kg += m; wm += m * F.wetness[i]; F.depth[i] -= t; });
  return { kg, wet: kg > 0 ? wm / kg : 0 };
}

export function startBall(C: Core, x: number, z: number): { ball: SimBall | null; reason: '' | 'noSnow' | 'tooDry' | 'slush' } {
  if (!finite(x, z)) return { ball: null, reason: 'noSnow' };
  x = clamp(x, -20.8, 20.8); z = clamp(z, -20.8, 20.8); const F = C.field, w = F.wetAt(x, z);
  let d = 0; for (const [a, b] of [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]]) d += F.depthAt(x + a, z + b) / 5;
  if (d < T.STARTER_MIN_DEPTH) return { ball: null, reason: 'noSnow' };
  if (w < T.STARTER_MIN_WET) return { ball: null, reason: 'tooDry' };
  if (w > T.STARTER_MAX_WET) return { ball: null, reason: 'slush' };
  const rho = clamp(185 + 2200 * w, 170, 500), need = volume(T.STARTER_R) * rho, got = scoop(C, x, z, 0.3, need);
  if (got.kg < need * 0.45) return { ball: null, reason: 'noSnow' };
  const b = C.addBall(x, 0, z, Math.cbrt(got.kg / rho / 4.18879), rho, got.wet);
  b.integrity = 0.55 + 0.45 * clamp(stickiness(got.wet) * 1.6); b.pos.y = restHeight(C, b, x, z);
  settleOnGround(C, b); C.emit('ballCreated', { ball: b.id, pos: { ...b.pos } }); return { ball: b, reason: '' };
}

export function pat(C: Core, b: SimBall, at: V3, strength: number): number {
  if (!finite(at.x, at.y, at.z, strength)) return 0;
  const k = clamp(strength), stick = stickiness(b.wetness), room = 1 - b.packing, soggy = clamp((b.wetness - 0.1) / 0.08), d = localDir(b, at);
  if (k <= 0) return 0;
  const q = clamp(k * (0.25 + 0.75 * stick) * (0.35 + 0.65 * room) * (1 - 0.6 * soggy));
  b.packing = clamp(b.packing + 0.045 * k * room * (0.2 + 0.8 * stick));
  dent(b, d, 0.011 * k * clamp((560 - b.density) / 260) * (0.4 + 0.6 * stick), 0.78, 0.3 * k); // presses in and evens out toward a sphere
  settle(b); b.integrity = clamp(b.integrity + 0.02 * q); C.setMass(b);
  C.emit('packed', { ball: b.id, pos: { ...at }, normal: rot(b.quat, surfaceNormal(b, d)), quality: q });
  if (stick < 0.16 && b.packing > 0.26) { // powder does not forgive a heavy mitten
    b.integrity -= 0.07 * k * (1.3 - stick / 0.16); b.crack = clamp(1 - b.integrity);
    C.emit('crack', { ball: b.id, pos: { ...at }, severity: b.crack }); if (b.integrity < 0.2) shatter(C, b, 'crumble');
  }
  return q;
}
export function flattenTop(C: Core, b: SimBall, amount: number) {
  const s = C.stacks.get(b.stack); if (!(amount > 0) || (s && b.index < s.info.balls.length - 1)) return;
  const up = unrot(b.quat, v3(0, 1, 0)), r = b.radius, top = r * sampleSurface(b.surface, up.x, up.y, up.z), h = Math.max(0.76 * r, top - 0.09 * r * clamp(amount)), v0 = volume(r);
  clipTop(b, up, h); settle(b);
  const kg = b.mass * clamp(1 - volume(b.radius) / v0, 0, 0.3) * 0.55; b.mass -= kg; settle(b); b.packing = clamp(b.packing + 0.01 * clamp(amount)); // half is pressed in, half falls off
  C.field.give(b.pos.x, b.pos.z, r * 1.6, kg, b.wetness); C.setMass(b);
}
export function shave(C: Core, b: SimBall, kg: number) {
  if (!(kg > 0)) return; kg = Math.min(kg, b.mass * 0.25, b.mass - 1.2); if (!(kg > 0)) return;
  const s = b.surface; for (let i = 0; i < s.length; i++) if (s[i] > 1) s[i] += (1 - s[i]) * Math.min(0.5, (kg / b.mass) * 2); // proud bits go first
  settle(b); b.radius = Math.cbrt((b.mass - kg) / b.density / 4.18879); b.mass -= kg; settle(b); C.setMass(b); C.field.give(b.pos.x, b.pos.z, b.radius * 1.7, kg, b.wetness);
}

export function raycast(C: Core, o: V3, dir: V3, max: number) {
  if (!finite(o.x, o.y, o.z, dir.x, dir.y, dir.z)) return null;
  const D = norm({ ...dir }), L = v3(), p = v3(); let best: { ball: number; point: V3; normal: V3; decor: number } | null = null, bt = Number.isFinite(max) ? max : 100;
  for (const b of C.balls.values()) {
    const R = b.radius * b.sMax * 1.02, ox = o.x - b.pos.x, oy = o.y - b.pos.y, oz = o.z - b.pos.z, h = ox * D.x + oy * D.y + oz * D.z, q = h * h - (ox * ox + oy * oy + oz * oz - R * R);
    if (q < 0) continue; const e = Math.sqrt(q); let t = Math.max(0, -h - e); const end = Math.min(-h + e, bt); if (end < t) continue;
    const f = (u: number) => { p.x = ox + D.x * u; p.y = oy + D.y * u; p.z = oz + D.z * u; const l = Math.hypot(p.x, p.y, p.z); if (l < 1e-6) return -R; unrot(b.quat, p, L); return l - b.radius * sampleSurface(b.surface, L.x / l, L.y / l, L.z / l); };
    let a = t, hit = f(t) <= 0;
    while (!hit && t < end) { a = t; t += Math.max(0.004, f(t) * 0.6); hit = f(t) <= 0; }
    if (!hit) continue; let c = t; for (let i = 0; i < 12; i++) { const m = (a + c) / 2; if (f(m) > 0) a = m; else c = m; }
    if (c >= bt) continue; f(c); norm(L); bt = c;
    best = { ball: b.id, point: v3(o.x + D.x * c, o.y + D.y * c, o.z + D.z * c), normal: norm(rot(b.quat, surfaceNormal(b, L))), decor: -1 };
  }
  for (const q of C.decor.values()) { // props as small spheres centred on their visible bulk
    const R = C.balls.get(q.ball)?.radius ?? 0.2, l = Math.min(0.3, q.d.reach) * 0.8 + 0.02, u = rot(q.quat, q.def === 'scarf' ? v3(0, -1.2 * R, R) : q.def === 'lights' ? v3(0, 0, R) : v3(0, l, 0)), r = q.d.slot === 'hat' ? 0.14 : 0.05 + Math.min(0.1, q.d.reach * 0.3);
    const x = q.pos.x + u.x - o.x, y = q.pos.y + u.y - o.y, z = q.pos.z + u.z - o.z, h = x * D.x + y * D.y + z * D.z, m2 = x * x + y * y + z * z - h * h;
    if (m2 > r * r || h < 0) continue; const t = h - Math.sqrt(r * r - m2); if (t < 0 || t >= bt) continue;
    bt = t; const pt = v3(o.x + D.x * t, o.y + D.y * t, o.z + D.z * t); best = { ball: q.ball, point: pt, normal: norm(v3(pt.x - o.x - x, pt.y - o.y - y, pt.z - o.z - z)), decor: q.id };
  }
  return best;
}
