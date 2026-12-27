import type { Ball, SimApi, V3 } from '../core/contracts';
import { clamp, hyp, wobble } from './util';

export interface Targets { ball: number | null; stack: number | null; joint: number; dist: number }
const REACH = 1.05;

/** What the player means: close, roughly where they look, and it does not flicker between two choices. */
export function findTargets(sim: SimApi, cam: V3, fwd: V3, prev: Targets): Targets {
  const p = sim.player.pos, fl = hyp(fwd.x, fwd.z) || 1, fx = fwd.x / fl, fz = fwd.z / fl, slope = fwd.y / fl;
  let best: Ball | null = null, score = 1e9, dist = 9;
  for (const b of sim.balls.values()) {
    if (b.state !== 'free' && b.state !== 'stacked') continue;
    const s = b.stack >= 0 ? sim.stacks.get(b.stack) : undefined;
    if (s && s.balls[0] !== b.id) continue; // a stack counts once, by its base
    const dx = b.pos.x - p.x, dz = b.pos.z - p.z, l = hyp(dx, dz) || 1, d = l - b.radius;
    if (d > REACH || Math.abs(b.pos.y - p.y) > 1.6 + b.radius) continue;
    const face = (dx * fx + dz * fz) / l, had = prev.ball !== null && (b.id === prev.ball || (s?.id ?? -9) === prev.stack);
    if (face < -0.35 && d > 0.45) continue;
    const c = d + 0.75 * (1 - face) - (had ? 0.2 : 0);
    if (c < score) { score = c; best = b; dist = d; }
  }
  const out: Targets = { ball: best?.id ?? null, stack: null, joint: -1, dist };
  if (!best) return out;
  const s = best.stack >= 0 ? sim.stacks.get(best.stack) : undefined;
  if (!s) return out;
  out.stack = s.id;
  if (s.balls.length < 2) return out;
  // height where the view passes the snowman picks the ball and the joint
  const h = cam.y + slope * hyp(best.pos.x - cam.x, best.pos.z - cam.z);
  let bd = 1e9, jd = 1e9;
  for (const id of s.balls) {
    const b = sim.balls.get(id); if (!b) continue;
    const e = Math.abs(b.pos.y - h) / b.radius - (id === prev.ball ? 0.15 : 0);
    if (e < bd) { bd = e; out.ball = id; }
  }
  s.joints.forEach((j, i) => { // a joint in trouble is easier to hit
    const e = Math.abs(j.pos.y - h) - (i === prev.joint ? 0.06 : 0) - clamp(j.load) * 0.4 + (j.collar > 0.92 ? 0.7 : j.collar * 0.35); // and a well packed one steps aside
    if (e < jd) { jd = e; out.joint = i; }
  });
  return out;
}

/**
 * Aim for the ball in your arms, in units of the top ball's radius. Look input nudges it, the weight makes it wander:
 * a light head is easy to centre, a strained one has to be timed.
 */
export function aimPlacement(off: { x: number; y: number }, look: { x: number; y: number }, dt: number, yaw: number,
  top: Ball, radius: number, effort: number, stamina: number, time: number, out: V3) {
  off.x += look.x * 1.5; off.y -= look.y * 1.5;
  const l = hyp(off.x, off.y);
  if (l > 0.85) { off.x *= 0.85 / l; off.y *= 0.85 / l; }
  if (l < 0.22) { const k = 1 - Math.min(1, dt * 0.7); off.x *= k; off.y *= k; } // gentle help near the middle
  const sway = (0.03 + 0.2 * effort * effort) * (1.35 - 0.5 * stamina) * clamp(0.6 + radius);
  const ax = (off.x + wobble(time * 0.9, 1) * sway) * top.radius, ay = (off.y + wobble(time * 0.8, 2) * sway) * top.radius;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  out.x = top.pos.x - fz * ax + fx * ay; out.z = top.pos.z + fx * ax + fz * ay; out.y = top.pos.y + top.radius;
}
