import { describe, expect, test } from 'vitest';
import { sampleSurface } from '../core/ballSurface';
import { DECOR } from '../core/decor';
import { DAYS, dayStateAt } from '../core/day';
import { LAYOUT, shadeAt } from '../core/layout';
import { FIELD_RES, groundHeight } from '../core/terrain';
import { DECOR_META } from '../world/decor/meta';
import { Bot } from './bot';
import { FRAME } from './decorate';
import { slopeAt } from './roll';
import { mulberry, rot, unrot, v3 } from './math';

/** the spot of open yard that sees least sun over a day */
const SHADY = (() => {
  let best = { x: 0, z: 0, s: -1 };
  for (let x = -16; x <= 16; x += 0.5) for (let z = -16; z <= 16; z += 0.5) {
    if (LAYOUT.some((p) => p.collider && Math.hypot(p.x - x, p.z - z) < 1.9 + (p.collider.kind === 'box' ? Math.hypot(p.collider.hx, p.collider.hz) : 0)) || slopeAt(x, z) > 0.08) continue;
    let s = 0; for (let h = 9; h <= 16; h += 0.5) { const d = dayStateAt(DAYS[2], h).sunDir; s += shadeAt(x, 0.3, z, d.x, d.y, d.z); } if (s > best.s) best = { x, z, s };
  }
  return best;
})();
const HOUR = 11.8; // starting here a three-ball build is finished at about 13:20

describe('field', () => {
  test('varied, dry under roofs, thin on the pond', async () => {
    const { sim } = await Bot.make(0), f = sim.field, house = LAYOUT[0], pine = LAYOUT.find((p) => p.id === 'p1')!;
    expect(f.sample(house.x, house.z).depth).toBeLessThan(0.01); expect(f.sample(12.5, 11).depth).toBeLessThan(0.05);
    expect(f.sample(pine.x + 0.9, pine.z).depth).toBeLessThan(0.15);
    let lo = 9, hi = 0; for (let i = 0; i < 400; i++) { const d = f.sample(-6 + (i % 20) * 0.6, -4 + Math.floor(i / 20) * 0.5).depth; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    expect(lo).toBeGreaterThan(0.15); expect(hi - lo).toBeGreaterThan(0.05); expect(f.dirty).toEqual({ x0: 0, z0: 0, x1: FIELD_RES, z1: FIELD_RES }); f.clearDirty(); expect(f.dirty).toBeNull();
  });
  test('sun wets open snow before shade, and it thins', async () => {
    const b = await Bot.make(1), f = b.sim.field, d0 = f.sample(0, 0).depth; b.timelapse(12, 5);
    expect(f.sample(0, 2).wetness).toBeGreaterThan(f.sample(SHADY.x, SHADY.z).wetness * 1.1); expect(f.sample(0, 2).wetness).toBeGreaterThan(0.012);
    b.timelapse(16, 4); expect(f.sample(0, 0).depth).toBeLessThan(d0);
  });
});

describe('kid', () => {
  test('walks, runs, is slowed by snow, stays in bounds and out of the house', async () => {
    const b = await Bot.make(0), P = b.sim.player; b.sim.teleportPlayer(0, 0, 0); b.sim.movePlayer(4.2, 0); b.run(1.5);
    expect(P.vel.x).toBeGreaterThan(2.6); expect(P.vel.x).toBeLessThan(4.2); let c = 0; for (let x = 0; x < 3; x += 0.05) for (const z of [-0.09, 0.09]) c = Math.max(c, b.sim.field.sample(x, z).compaction); expect(c).toBeGreaterThan(0.2);
    b.run(12); expect(Math.abs(P.pos.x)).toBeLessThanOrEqual(21.001);
    b.sim.teleportPlayer(1, -12, 0); b.sim.movePlayer(0, -4); b.run(4); expect(P.pos.z).toBeGreaterThan(-15.4); expect(P.pos.z).toBeLessThan(-14.8);
  });
  test('ice is slippery', async () => {
    const b = await Bot.make(0), P = b.sim.player, glide = (x: number, z: number) => { b.sim.teleportPlayer(x, z, 0); b.sim.movePlayer(2, 0); b.run(1.5); const q = P.pos.x; b.sim.movePlayer(0, 0); b.run(1.5); return P.pos.x - q; };
    expect(glide(10, 11)).toBeGreaterThan(4 * glide(-6, 3));
  });
});

describe('rolling', () => {
  test('growth hits the feel targets and never stalls', async () => {
    const b = await Bot.make(0), { ball } = b.sim.startBall(0, 3.4); expect(ball!.radius).toBeCloseTo(0.12, 2); expect(ball!.stack).toBe(ball!.id);
    const c = await Bot.make(0), [, head] = c.roll(0, 3.4, 0.22); expect(head).toBeGreaterThan(9); expect(head).toBeLessThan(16);
    const d = await Bot.make(0), [id, base] = d.roll(0, 3.4, 0.45), big = d.sim.balls.get(id)!; expect(base).toBeGreaterThan(36); expect(base).toBeLessThan(54);
    expect(big.density).toBeGreaterThan(200); expect(big.mass).toBeCloseTo((4 / 3) * Math.PI * big.radius ** 3 * big.density, 1); expect(big.wetness).toBeGreaterThan(0.02); expect(big.roundness).toBeGreaterThan(0.8);
    const g = d.log.filter((l) => l.k === 'ballGrew'); for (let i = 1; i < g.length; i++) expect(g[i].t - g[i - 1].t).toBeLessThan(4);
  });
  test('one direction makes a log, steering fixes it', async () => {
    const b = await Bot.make(0), a = b.sim.startBall(-15, -1).ball!; b.sim.teleportPlayer(-15.7, -1, 1.57); b.sim.beginPush(a.id); for (let i = 0; i < 1000; i++) { b.sim.push(1, 0, 1); b.step(); }
    const log = a.roundness; expect(log).toBeLessThan(0.75);
    for (let i = 0; i < 1500; i++) { const k = i * 0.012; b.sim.push(Math.cos(k * 1.7), Math.sin(k), 1); b.step(); } expect(a.roundness).toBeGreaterThan(log + 0.08);
  });
  test('strips the yard, and bare ground adds dirt', async () => {
    const b = await Bot.make(0); b.roll(0, 3.4, 0.42); const f = b.sim.field; let bare = 0, all = 0;
    for (let x = -5; x < 5; x += 0.1) for (let z = -1; z < 4; z += 0.1) { all++; if (f.sample(x, z).depth < 0.08) bare++; } expect(bare / all).toBeGreaterThan(0.04);
    const g = [...b.sim.balls.values()][0]; f.depth.fill(0); b.goto(g.id); b.sim.beginPush(g.id); const d0 = g.dirt, r0 = g.radius; for (let i = 0; i < 300; i++) { b.sim.push(1, 0.3, 1); b.step(); }
    expect(g.dirt).toBeGreaterThan(d0 + 0.05); expect(g.radius).toBeLessThanOrEqual(r0 + 1e-3);
  });
  test('motion is smooth: no jitter, kid stays behind, nothing shoots off', async () => {
    const b = await Bot.make(0), a = b.sim.startBall(0, 3.4).ball!, P = b.sim.player; b.sim.teleportPlayer(0, 4, Math.PI); b.sim.beginPush(a.id);
    let px = { ...a.pos }, pv: { x: number; y: number; z: number } | null = null, worst = 0, wy = 0;
    for (let i = 0; i < 900; i++) {
      const k = Math.sin(i * 0.01) * 2; b.sim.push(Math.sin(k), -Math.cos(k), 1); b.step(); const v = { x: a.pos.x - px.x, y: a.pos.y - px.y, z: a.pos.z - px.z };
      if (pv && i > 30) { worst = Math.max(worst, Math.hypot(v.x - pv.x, v.z - pv.z)); wy = Math.max(wy, Math.abs(v.y - pv.y)); } pv = v; px = { ...a.pos };
      if (i > 40) { const g = Math.hypot(P.pos.x - a.pos.x, P.pos.z - a.pos.z); expect(g).toBeGreaterThan(a.radius * 0.8); expect(g).toBeLessThan(a.radius + 0.75); }
    }
    expect(worst).toBeLessThan(0.004); expect(wy).toBeLessThan(0.003); // metres per frame per frame
    b.sim.endPush(); b.run(3); expect(a.stack).toBe(a.id);
  });
  test('released on the sledding hill it rolls down and settles', async () => {
    const b = await Bot.make(0), a = b.sim.startBall(-14.8, 2).ball!, y0 = a.pos.y, x0 = a.pos.x; expect(a).toBeTruthy(); b.run(8);
    expect(a.pos.x).toBeGreaterThan(x0 + 1.5); expect(a.pos.y).toBeLessThan(y0 - 0.3); expect(a.pos.x).toBeLessThan(5); b.run(12); expect(a.stack).toBe(a.id);
  });
  test('powder barely sticks', async () => {
    const b = await Bot.make(1), f = b.sim.field; expect(b.sim.startBall(SHADY.x, SHADY.z).reason).toBe('tooDry');
    f.wetness.fill(0.0075); const a = b.sim.startBall(0, 3.4).ball!; b.sim.teleportPlayer(0, 4, Math.PI); b.sim.beginPush(a.id); b.frozen = true;
    for (let i = 0; i < 900; i++) { b.sim.push(Math.sin(i * 0.01), -1, 1); b.step(); } expect(a.radius).toBeLessThan(0.15);
    for (let i = 0; i < 60 && b.sim.balls.has(a.id); i++) b.sim.pat(a.id, a.pos, 1); expect(b.log.some((l) => l.k === 'ballBroke' && l.e.reason === 'crumble')).toBe(true); expect(b.sim.debris.length).toBeGreaterThan(4);
  });
});

describe('stacking', () => {
  test('a decent build holds rock steady, preview matches the result, day ends in a melt', async () => {
    const b = await Bot.make(0, HOUR), r = b.build({ r: [0.4, 0.29, 0.2], pats: 12, collar: 1, off: 0.02, dress: true }), s = b.sim.stacks.get(r.stack)!;
    for (const p of r.places) expect(p && typeof p === 'object' && p.ok).toBe(true);
    expect(s.balls).toEqual(r.ids); expect(s.stability).toBeGreaterThan(0.45); expect(b.sim.decor.size).toBe(8);
    b.frozen = true; b.run(6); const top = b.sim.balls.get(r.ids[2])!, p0 = { ...top.pos }; let jig = 0, last = { ...top.pos };
    for (let i = 0; i < 1200; i++) { b.step(); jig = Math.max(jig, Math.hypot(top.pos.x - last.x, top.pos.y - last.y, top.pos.z - last.z)); last = { ...top.pos }; }
    expect(Math.hypot(top.pos.x - p0.x, top.pos.y - p0.y, top.pos.z - p0.z)).toBeLessThan(0.002); expect(jig).toBeLessThan(0.0003); expect(b.count('collapse')).toBe(0); expect(b.count('crack')).toBe(0);
    b.frozen = false; b.timelapse(24, 4, () => b.count('collapse') > 0); expect(b.count('collapse')).toBe(1); expect(b.hour).toBeGreaterThan(15.8); expect(b.hour).toBeLessThan(19); expect(b.count('drip')).toBeGreaterThan(20); expect(b.bad).toBe('');
    b.run(4); expect(b.count('collapse')).toBe(1);
  });
  test('sloppy and bare falls sooner; careful work lasts', async () => {
    const a = await Bot.make(0, HOUR), r = a.build({ off: 0.04 }); a.timelapse(24, 4, () => a.count('collapse') > 0); expect(a.sim.balls.has(r.ids[0])).toBe(true); expect(a.hour).toBeGreaterThan(14.2); expect(a.hour).toBeLessThan(16);
    const c = await Bot.make(0, HOUR); c.build({ pats: 30, flat: true, collar: 3, dress: true }); c.timelapse(17, 4, () => c.count('collapse') > 0); expect(c.count('collapse')).toBe(0);
  });
  test('predictedStability equals the analysis after placing', async () => {
    for (const off of [0, 0.03, 0.06]) {
      const b = await Bot.make(0); b.frozen = true; const [lo] = b.roll(0, 5, 0.36), [up] = b.roll(0, 0, 0.26), { p, ok } = b.carryTo(up, lo, off, 0); expect(ok).toBe(true); expect(p.offset).toBeCloseTo(off, 3);
      const s = b.sim.stacks.get(lo)!; expect(Math.abs(s.stability - p.predictedStability)).toBeLessThan(0.02); expect(Math.abs(s.joints[0].strength - p.bond)).toBeLessThan(0.01);
      const q = b.sim.balls.get(up)!.pos; expect(Math.hypot(q.x - p.pos.x, q.y - p.pos.y, q.z - p.pos.z)).toBeLessThan(0.03);
    }
  });
  test('bad offset: warning cracks, then one collapse and a tumble', async () => {
    const b = await Bot.make(0); b.frozen = true; const [lo] = b.roll(0, 5, 0.4), [up] = b.roll(0, 0, 0.3); const { p } = b.carryTo(up, lo, 0.2, 0); expect(p.predictedStability).toBe(0); const t0 = b.t; b.run(6);
    const c = b.log.find((l) => l.k === 'collapse')!, k = b.log.filter((l) => l.k === 'crack' && l.t < c.t && l.t > t0 - 1); expect(c).toBeTruthy(); expect(c.t - t0).toBeGreaterThan(1); expect(c.t - t0).toBeLessThan(4);
    expect(k.length).toBeGreaterThan(2); for (let i = 1; i < k.length; i++) expect((k[i].e as { severity: number }).severity).toBeGreaterThanOrEqual((k[i - 1].e as { severity: number }).severity);
    expect(b.count('collapse')).toBe(1); expect(b.count('impact', c.t)).toBeGreaterThan(0); const u = b.sim.balls.get(up); if (u) { expect(u.pos.y - groundHeight(u.pos.x, u.pos.z)).toBeLessThan(0.7); expect(Math.hypot(u.pos.x, u.pos.z)).toBeLessThan(20); }
  });
  test('packing snow into a cracking joint saves it', async () => {
    const b = await Bot.make(0); b.frozen = true; const [lo] = b.roll(0, 5, 0.4), [up] = b.roll(0, 0, 0.3); b.carryTo(up, lo, 0.16, 0); b.run(0.8); expect(b.count('crack')).toBeGreaterThan(0);
    for (let i = 0; i < 8; i++) { const j = b.sim.stacks.get(lo)!.joints[0]; b.sim.packJoint(lo, 0, j.pos, 0.45); b.run(0.3); } b.run(6); expect(b.count('collapse')).toBe(0); expect(b.sim.stacks.get(lo)!.stability).toBeGreaterThan(0.2);
  });
  test('tiny base and powder fail', async () => {
    const b = await Bot.make(0); b.frozen = true; const [lo] = b.roll(0, 5, 0.15), [up] = b.roll(0, 0, 0.32); expect(b.carryTo(up, lo, 0.02, 0).ok).toBe(true); b.run(6); expect(b.count('collapse') + b.count('ballBroke')).toBeGreaterThan(0);
    const c = await Bot.make(0); c.frozen = true; const [l2] = c.roll(0, 5, 0.36), [u2] = c.roll(0, 0, 0.26); for (const x of c.sim.balls.values()) x.wetness = 0.004; const { p } = c.carryTo(u2, l2); expect(p.predictedStability).toBeLessThan(0.05); c.run(6); expect(c.count('collapse')).toBe(1);
  });
  test('limits: too high, too far, five balls, nonsense ids', async () => {
    const b = await Bot.make(0); b.frozen = true; const [lo] = b.roll(0, 5, 0.2), ids: number[] = []; for (let i = 0; i < 5; i++) ids.push(b.roll(-2 + i, 0, 0.13 + 0.001 * i)[0]);
    for (let i = 0; i < 4; i++) expect(b.carryTo(ids[i], lo).ok).toBe(true); const l = b.carryTo(ids[4], lo); expect(l.ok).toBe(false); expect(l.p.reason).toBe('tooHigh');
    expect(b.sim.preview(15, 15).reason).toBe('tooFar'); expect(b.sim.place(b.sim.preview(15, 15))).toBe(false); b.sim.drop(true); b.run(1); expect(b.sim.balls.get(ids[4])!.state).toBe('free');
    const s = b.sim; s.beginPush(999); s.beginCarry(999); s.drop(false); s.endPush(); s.pat(999, v3(), 1); s.shave(999, 1); s.flattenTop(999, 1); s.packJoint(999, 0, v3(), 1); s.packJoint(lo, 77, v3(), 1); s.detachDecor(999); s.driveRamp(1, 0.1); s.cancelRamp(); expect(s.beginRamp(999, 1)).toBe(false);
    s.attachDecor('nope', 999, v3(NaN), v3(), NaN); s.movePlayer(NaN, 1); s.step(NaN, b.day); s.step(-1, b.day); s.step(50, b.day); s.raycastSnow(v3(NaN), v3(0, 0, 0), 5); b.run(1); expect(b.bad).toBe('');
  });
  test('ramp: heavy middle goes up, letting go rolls back, clean drive seats well', async () => {
    const b = await Bot.make(0); b.frozen = true; const [lo] = b.roll(-3, 5, 0.45), [up] = b.roll(-3, 0, 0.36); expect(b.sim.liftInfo(up, 1).kind).toBe('impossible'); b.goto(up); expect(b.sim.beginRamp(up, lo)).toBe(true);
    for (let i = 0; i < 90; i++) { b.sim.driveRamp(1, 1 / 60); b.step(); } const a = b.sim.driveRamp(1, 1 / 60).progress; expect(a).toBeGreaterThan(0.1); let slid = false; for (let i = 0; i < 100; i++) { slid = b.sim.driveRamp(0, 1 / 60).slipping || slid; b.step(); } expect(slid).toBe(true); expect(b.sim.driveRamp(0, 1 / 60).progress).toBeLessThan(a);
    let done = false; for (let i = 0; i < 1500 && !done; i++) { done = b.sim.driveRamp(1, 1 / 60).done; b.step(); } expect(done).toBe(true); b.run(1); const s = b.sim.stacks.get(lo)!; expect(s.balls).toEqual([lo, up]); expect(s.joints[0].offset).toBeLessThan(0.05); expect(s.stability).toBeGreaterThan(0.3); b.run(5); expect(b.count('collapse')).toBe(0);
  });
});

describe('hands', () => {
  test('lift bands, pats, shave, flatten, scoop, drop', async () => {
    const b = await Bot.make(0); b.frozen = true; const [id] = b.roll(0, 3.4, 0.27), a = b.sim.balls.get(id)!, s = b.sim; expect(s.liftInfo(id, 1).kind).toBe('strain'); expect(s.liftInfo(id, 0).max).toBeLessThan(s.liftInfo(id, 1).max);
    const d0 = a.density, r0 = a.radius, m0 = a.mass; b.packAll(id, 30); expect(a.density).toBeGreaterThan(d0 * 1.05); expect(a.radius).toBeLessThan(r0); expect(a.mass).toBeCloseTo(m0, 3); expect(a.packing).toBeGreaterThan(0.6);
    s.shave(id, 5); expect(a.mass).toBeCloseTo(m0 - 5, 1); for (let i = 0; i < 3; i++) s.flattenTop(id, 1); const top = unrot(a.quat, v3(0, 1, 0)); expect(sampleSurface(a.surface, top.x, top.y, top.z)).toBeLessThan(0.86);
    const kg = s.scoop(3, 3, 0.25); expect(kg).toBeGreaterThan(0.2); expect(kg).toBeLessThan(0.8); expect(s.scoop(1, -19, 0.25)).toBeLessThan(0.05);
    b.goto(id); s.beginCarry(id); for (let i = 0; i < 40; i++) { s.setLift(i / 39); b.step(); } expect(a.state).toBe('carried'); expect(a.pos.y - s.player.pos.y).toBeGreaterThan(0.6); s.drop(false); b.run(3); const broke = b.log.find((l) => l.k === 'ballBroke'); expect(broke ? (broke.e as { reason: string }).reason : 'whole').toMatch(/drop|whole/);
  });
  test('raycast lands on the heightmap; decorations sit on it and follow the model frames', async () => {
    for (const d of DECOR) expect(FRAME[d.id] ?? 'surface').toBe(DECOR_META[d.id].frame);
    const b = await Bot.make(0); b.frozen = true; const r = b.build({ r: [0.36, 0.27, 0.2] }), s = b.sim, head = s.balls.get(r.ids[2])!, eps = 0.006;
    const surf = (q: { ball: number; pos: { x: number; y: number; z: number } }) => { const a = s.balls.get(q.ball)!, w = v3(q.pos.x - a.pos.x, q.pos.y - a.pos.y, q.pos.z - a.pos.z), l = Math.hypot(w.x, w.y, w.z), u = unrot(a.quat, w); return Math.abs(l - a.radius * sampleSurface(a.surface, u.x / l, u.y / l, u.z / l)); };
    const c = b.stick('carrot', head.id, v3(0.1, 0, 1)); expect(surf(c)).toBeLessThan(eps); const y = rot(c.quat, v3(0, 1, 0)), z = rot(c.quat, v3(0, 0, 1)); expect(y.z).toBeGreaterThan(0.85); expect(z.y).toBeGreaterThan(0.85);
    const h = b.stick('tophat', head.id, v3(0.2, 1, 0.1)); expect(surf(h)).toBeLessThan(eps); expect(Math.hypot(h.pos.x - head.pos.x, h.pos.z - head.pos.z)).toBeLessThan(0.02); expect(rot(h.quat, v3(0, 1, 0)).y).toBeGreaterThan(0.999);
    const sc = b.stick('scarf', head.id, v3(0, -0.5, 1)); expect(sc.ball).toBe(head.id); expect(sc.localPos).toEqual(v3()); const st = b.stick('stick', r.ids[1], v3(1, 0.2, 0)), g = b.stick('mitten', r.ids[1], v3(1, 0.25, 0.05)); b.step();
    const hand = rot(st.quat, v3(0, 0.36, 0)); expect(Math.hypot(g.pos.x - st.pos.x - hand.x, g.pos.y - st.pos.y - hand.y, g.pos.z - st.pos.z - hand.z)).toBeLessThan(1e-3);
    const bo = b.stick('boots', r.ids[0], v3(0, -0.2, 1)); expect(bo.ball).toBe(r.ids[0]); expect(bo.pos.y).toBeLessThan(s.balls.get(r.ids[0])!.pos.y); const hit = s.raycastSnow(v3(c.pos.x, c.pos.y, c.pos.z + 2), v3(0, 0, -1), 5); expect(hit!.decor).toBe(c.id);
    const m = s.stacks.get(r.stack)!; b.run(0.1); expect(m.decorMass).toBeCloseTo([c, h, sc, st, g, bo].reduce((t, q) => t + DECOR.find((d) => d.id === q.def)!.mass, 0), 2);
    s.detachDecor(st.id); expect(s.decor.has(st.id)).toBe(false); expect(g.ball).toBe(-1); b.run(3); expect(g.pos.y - groundHeight(g.pos.x, g.pos.z)).toBeLessThan(0.45);
  });
});

describe('melting', () => {
  test('sun side goes first, props fall out, shade saves you on the Big Thaw', async () => {
    const last = async (x: number, z: number) => {
      const b = await Bot.make(2); b.sim.teleportPlayer(x, z + 0.7, Math.PI); const a = b.sim.startBall(x, z).ball!; b.sim.beginPush(a.id); for (let i = 0; i < 700; i++) { b.sim.push(Math.sin(i * 0.03), Math.cos(i * 0.03), 1); b.step(); } b.sim.push(0, 0, 0); b.run(0.6); b.sim.endPush(); b.run(1); const m = a.mass;
      const f = unrot(a.quat, v3(0, 0, 1)), k = unrot(a.quat, v3(0, 0, -1)); const c = b.stick('coal', a.id, v3(0, 0.3, 1)); b.timelapse(13, 4); return { b, a, keep: a.mass / m, south: sampleSurface(a.surface, f.x, f.y, f.z), north: sampleSurface(a.surface, k.x, k.y, k.z), c };
    };
    const sun = await last(0, 3), shade = await last(SHADY.x, SHADY.z); expect(sun.south).toBeLessThan(sun.north); expect(shade.keep).toBeGreaterThan(sun.keep + 0.08); expect(sun.a.puddle).toBeGreaterThan(0.05); expect(sun.a.wetness).toBeGreaterThan(0.07);
    sun.b.timelapse(19, 3); expect(sun.b.count('decorFell')).toBe(1); expect(sun.b.count('drip') / sun.b.t).toBeLessThan(12); expect(sun.b.bad).toBe('');
  });
  test('neglect early in the day costs little', async () => { const b = await Bot.make(0), [id] = b.roll(0, 3.4, 0.3), m = b.sim.balls.get(id)!.mass; b.timelapse(12.8, 6); const a = b.sim.balls.get(id)!.mass / m; b.timelapse(16, 6); const z = b.sim.balls.get(id)!.mass / m; expect(a).toBeGreaterThan(0.75); expect(z).toBeLessThan(a - 0.15); });
});

test('reset is clean and repeatable', async () => {
  const b = await Bot.make(0), run = () => { b.sim.reset(DAYS[0]); b.hour = 8; b.t = 0; b.log.length = 0; const r = b.build({ r: [0.24, 0.18, 0.14], dress: true, off: 0.08 }); b.run(4); return JSON.stringify([...b.sim.balls.values()].map((x) => [x.id, x.pos, x.mass])) + r.ids + b.count('crack'); };
  const a = run(); for (let i = 0; i < 6; i++) b.sim.reset(DAYS[i % 3]); expect(b.sim.balls.size + b.sim.stacks.size + b.sim.decor.size + b.sim.debris.length).toBe(0); expect(run()).toBe(a); b.sim.dispose(); b.sim.dispose();
}, 60000);
test('step cost with four stacked balls', async () => {
  const b = await Bot.make(0, 12); b.build({ r: [0.31, 0.24, 0.18, 0.14], at: [[-4, 5], [-4, 1], [-4, -2], [-4, -4.5]], pats: 10, collar: 2, dress: true }); expect([...b.sim.stacks.values()][0].balls.length).toBe(4);
  const t0 = performance.now(); for (let i = 0; i < 1200; i++) b.step(); const ms = (performance.now() - t0) / 1200; console.log('SHADY', SHADY, 'step ms', ms.toFixed(3)); expect(ms).toBeLessThan(2.5); expect(b.count('collapse')).toBe(0);
});
test('fuzz: a toddler at the controls never breaks it', async () => {
  for (let seed = 1; seed <= 4; seed++) {
    const b = await Bot.make(seed % 3), s = b.sim, R = mulberry(seed), pick = () => { const k = [...s.balls.keys()]; return k.length ? k[Math.floor(R() * k.length)] : 1; }; if (seed % 3 === 1) s.field.wetness.fill(0.03);
    let pv: ReturnType<typeof s.preview> | null = null;
    for (let i = 0; i < 9000; i++) {
      const P = s.player.pos, id = pick(), a = s.balls.get(id), at = a ? { x: a.pos.x + R() - 0.5, y: a.pos.y + R() - 0.5, z: a.pos.z + R() - 0.5 } : v3();
      if (i % 9 === 0) switch (Math.floor(R() * 24)) {
        case 0: s.startBall(P.x + R(), P.z + R()); break; case 1: case 2: s.beginPush(id); break; case 3: s.endPush(); break; case 4: case 23: if (a) { s.teleportPlayer(a.pos.x, a.pos.z + a.radius + 0.4, Math.PI); s.beginCarry(id); s.setLift(R() * 1.2); } break; case 5: s.drop(R() < 0.6); break;
        case 6: case 20: case 21: case 22: if (a && a.state !== 'carried') { s.setLift(1); s.teleportPlayer(a.pos.x, a.pos.z + a.radius + 0.6, Math.PI); b.step(); pv = s.preview(a.pos.x + R() * 0.12, a.pos.z + R() * 0.12); s.place(pv); } break; case 7: if (pv) s.place(pv); break; case 8: s.pat(id, at, R()); break; case 9: s.flattenTop(id, R()); break; case 10: s.packJoint(id, 0, at, R()); break; case 11: s.shave(id, R() * 5); break;
        case 12: case 13: s.attachDecor(DECOR[Math.floor(R() * DECOR.length)].id, id, at, { x: R() - 0.5, y: R() - 0.5, z: R() - 0.5 }, R() * 6); break; case 14: s.detachDecor([...s.decor.keys()][0] ?? 0); break; case 15: s.beginRamp(id, pick()); break; case 16: s.cancelRamp(); break; case 17: if (a) s.teleportPlayer(a.pos.x + 0.7, a.pos.z, 0); break; case 18: s.scoop(P.x, P.z, R()); break; default: s.raycastSnow({ x: P.x, y: 2, z: P.z }, { x: R() - 0.5, y: -R(), z: R() - 0.5 }, 10);
      }
      const t = i * 0.004; s.movePlayer(Math.cos(t) * 4, Math.sin(t * 1.7) * 4); s.push(Math.cos(t * 3), Math.sin(t * 2), R()); s.driveRamp(R() * 2 - 0.5, 0.016); b.step([1 / 144, 1 / 60, 1 / 25][i % 3], 4);
      if (b.hour > 22) b.hour = 22;
      for (const x of s.balls.values()) { if (Math.abs(x.pos.x) > 22 || Math.abs(x.pos.z) > 22 || x.pos.y > 6 || x.pos.y < -2) b.bad ||= `ball ${x.id} ${x.state} at ${JSON.stringify(x.pos)}`; if (x.stack >= 0 && !s.stacks.get(x.stack)?.balls.includes(x.id)) b.bad ||= `ball ${x.id} lost its stack`; }
      for (const st of s.stacks.values()) if (st.balls.some((q, k) => s.balls.get(q)?.index !== k) || st.joints.length !== st.balls.length - 1 || !Number.isFinite(st.height + st.stability + st.mass)) b.bad ||= 'stack ' + st.id;
      for (const d of s.decor.values()) if (!Number.isFinite(d.pos.x + d.pos.y + d.pos.z + d.quat.w + d.grip) || (d.ball >= 0 && !s.balls.has(d.ball))) b.bad ||= 'decor ' + d.def;
      if (!Number.isFinite(P.x + P.y + P.z)) b.bad ||= 'player'; if (b.bad) break;
    }
    console.log('fuzz', seed, ['stacked', 'collapse', 'ballBroke', 'decorFell', 'crack', 'slump'].map((k) => k + ' ' + b.count(k as 'crack')).join(', '));
    expect(b.bad).toBe('');
  }
}, 120000);
test('spawnBall gives a finished, stackable ball', async () => {
  const b = await Bot.make(0), s = b.sim as typeof b.sim & { spawnBall(x: number, z: number, r: number, o?: object): import('../core/contracts').Ball }; b.frozen = true;
  const lo = s.spawnBall(0, 0, 0.4, { packing: 0.8, roundness: 0.95, density: 380 }), up = s.spawnBall(2, 0, 0.28, { roundness: 0.6 }); expect(lo.radius).toBeCloseTo(0.4, 2); expect(lo.density).toBeCloseTo(380, 0); expect(lo.roundness).toBeGreaterThan(0.88); expect(up.roundness).toBeGreaterThan(0.5); expect(up.roundness).toBeLessThan(0.7);
  b.goto(up.id); expect(s.beginPush(up.id)).toBe(true); s.endPush(); b.run(0.5); expect(b.carryTo(up.id, lo.id).ok).toBe(true); b.run(5); expect(s.stacks.get(lo.id)!.balls).toEqual([lo.id, up.id]);
});
