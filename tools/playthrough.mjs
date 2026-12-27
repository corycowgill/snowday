/**
 * Plays one whole day with real keyboard and mouse input and reports timings, fps and errors.
 *   node tools/playthrough.mjs [url] [--day=0] [--hour=11] [--shots=shots/play] [--size=1600x900] [--quick] [--headed]
 * It reads window.__game to know where things are, but only ever acts through input events.
 * --quick stops after the stack. Exit code 0 = reached the results without page errors.
 */
import { chromium } from 'playwright';

const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const url = args.find((a) => !a.startsWith('--')) ?? 'http://127.0.0.1:5173/?debug', day = +opt('day', 0), shots = opt('shots', 'shots/play');
const [W, H] = opt('size', '1600x900').split('x').map(Number), quick = args.includes('--quick');
const b = await chromium.launch({ channel: 'chrome', headless: !args.includes('--headed'), args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const errors = new Map(), report = [], t0 = Date.now();
let p, mx = W / 2, my = H / 2, stage = 'boot', mark = t0;
const sleep = (ms) => p.waitForTimeout(ms);
const G = (f, a) => p.evaluate(f, a);
const done = async (name) => {
  const s = await G(() => { const s = __game.stats; return { fps: s.fps, worst: s.worstMs, q: s.quality, calls: s.info.calls, tris: s.info.triangles, geo: s.memory.geometries, tex: s.memory.textures, kid: (() => { const r = __game.game.kid.root, q = r.getWorldPosition(r.position.clone()); let top = r; while (top.parent) top = top.parent; return r.visible && top.type === 'Scene' && Number.isFinite(q.x + q.y + q.z) ? 'ok' : 'MISSING'; })() }; }).catch(() => ({}));
  report.push({ step: name, sec: +((Date.now() - mark) / 1000).toFixed(1), ...s }); mark = Date.now();
  await p.screenshot({ path: `${shots}-${String(report.length).padStart(2, '0')}-${name}.png` }).catch(() => {});
  console.log(JSON.stringify(report.at(-1)));
};
const need = async (what, f, a, ms = 15000) => { try { await p.waitForFunction(f, a, { timeout: ms }); } catch { throw new Error(`${stage}: gave up waiting for ${what}`); } };
/** relative mouse motion; a jump over 400 px is ignored by the game, so the hand can be put back in the middle */
const look = async (dx, dy = 0) => {
  if (Math.abs(mx + dx - W / 2) > W / 2 - 60 || Math.abs(my + dy - H / 2) > H / 2 - 40) { const far = mx > W / 2 ? 80 : W - 80; mx = far; my = H / 2; await p.mouse.move(mx, my); }
  mx += dx; my += dy; await p.mouse.move(mx, my);
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const info = () => G(() => { const g = __game.game, P = g.player, q = g.sim.player.pos, h = P.heldBall; return { yaw: g.rig.view, pitch: g.rig.pitch, x: q.x, z: q.z, st: P.state, phase: g.phase, stamina: P.stamina, held: h && { id: h.id, r: h.radius, m: h.mass, round: h.roundness }, near: !!P.near, balls: [...g.sim.balls.values()].map((b) => ({ id: b.id, r: b.radius, m: b.mass, x: b.pos.x, z: b.pos.z, i: b.index, s: b.stack, state: b.state })), toast: g.narrator.toast?.title }; });
const face = async (yaw, i) => { const e = wrap(yaw - i.yaw), dx = Math.max(-170, Math.min(170, -e / 0.0023)); if (Math.abs(e) > 0.03) await look(dx * 0.75, 0); return Math.abs(e); };
/** walk until within `stop` metres of a point */
const goTo = async (x, z, stop, { ms = 25000, run = false } = {}) => {
  const end = Date.now() + ms; let walking = false, last = { x: 0, z: 0, t: Date.now() }, side = 0;
  try {
    while (Date.now() < end) {
      const i = await info(), dx = x - i.x, dz = z - i.z, d = Math.hypot(dx, dz);
      if (d < stop) return true;
      if (Math.hypot(i.x - last.x, i.z - last.z) > 0.25) last = { x: i.x, z: i.z, t: Date.now() };
      else if (Date.now() - last.t > 1200) { side = side ? 0 : 0.9; last.t = Date.now(); } // blocked: go round
      const e = await face(Math.atan2(dx, dz) + side, i);
      if (!walking && e < 0.6) { walking = true; await p.keyboard.down('w'); if (run) await p.keyboard.down('Shift'); }
      await sleep(40);
    }
    return false;
  } finally { await p.keyboard.up('w'); if (run) await p.keyboard.up('Shift'); }
};
/** start a ball here and roll it in a wandering loop until it has this radius, staying around (cx, cz) */
const roll = async (radius, cx, cz, ms = 60000) => {
  for (let tries = 0; tries < 6; tries++) {
    await p.mouse.down(); await sleep(900);
    const i = await info(); if (i.st === 'roll') break;
    await p.mouse.up(); await goTo(cx + tries, cz + 2, 0.5, { ms: 3000 });
  }
  const end = Date.now() + ms; let a = (await info()).yaw, id = null, r = 0; await p.keyboard.down('w');
  try {
    while (Date.now() < end) {
      const i = await info(); if (!i.held) { console.log('lost the ball', i.st, i.toast); break; }
      id = i.held.id; r = i.held.r; if (r >= radius) break;
      const out = Math.hypot(i.x - cx, i.z - cz); // spiral, turn home when far out
      a = out > 5.5 ? Math.atan2(cx - i.x, cz - i.z) + 0.5 : a + 0.05;
      await face(a, i); await sleep(45);
    }
  } finally { await p.keyboard.up('w'); await p.mouse.up(); }
  await sleep(250); console.log(`ball ${id} r=${r.toFixed(3)}`); return id;
};
const ball = async (id) => (await info()).balls.find((q) => q.id === id);
const stackTall = () => G(() => Math.max(0, ...[...__game.sim.stacks.values()].map((s) => s.balls.length)));
const pat = async (id, ms) => { const q = await ball(id); await goTo(q.x, q.z, q.r + 0.75, { ms: 6000 }); await p.mouse.down({ button: 'right' }); await sleep(ms); await p.mouse.up({ button: 'right' }); };
const liftTo = async (id, baseId) => {
  for (let n = 0; n < 5; n++) {
    const q = await ball(id); if (!q) return false;
    await goTo(q.x, q.z, q.r + 0.7, { ms: 8000 });
    await p.keyboard.down('e');
    for (let k = 0; k < 40; k++) { const s = (await info()).st; if (s !== 'lift' && k > 3) break; await sleep(100); }
    await p.keyboard.up('e');
    let i = await info(); console.log(`lift ${id} (${q.m.toFixed(1)} kg): ${i.st}`);
    if (i.st !== 'carry') { await sleep(2500); if (q.m > 34) { await p.keyboard.down('c'); await sleep(1500); await p.keyboard.up('c'); } continue; }
    const s = await ball(baseId); await goTo(s.x, s.z, s.r + q.r + 0.62, { ms: 15000 });
    for (let k = 0; k < 90; k++) { // steer the ghost onto the centre, set down when it is there
      const v = await G(() => { const P = __game.player, g = __game.game, pr = P.preview; if (!pr || !P.near) return { st: P.state }; const t = g.sim.balls.get(P.near.balls.at(-1)).pos, ex = pr.pos.x - t.x, ez = pr.pos.z - t.z, y = g.rig.view; return { st: P.state, valid: pr.valid, why: pr.reason, off: pr.offset, right: -Math.cos(y) * ex + Math.sin(y) * ez, fwd: Math.sin(y) * ex + Math.cos(y) * ez }; });
      if (v.st !== 'carry') break;
      if (v.right === undefined) { await goTo(s.x, s.z, s.r + q.r + 0.5, { ms: 900 }); continue; }
      if (k === 0 || k === 89) console.log('aim', JSON.stringify(v));
      if (v.valid && v.off < 0.025 + 0.0008 * k) { await p.mouse.down(); await sleep(60); await p.mouse.up(); await sleep(900); break; }
      await look(Math.max(-40, Math.min(40, -v.right * 900)), Math.max(-40, Math.min(40, v.fwd * 900))); await sleep(50);
    }
    i = await info(); if (i.st !== 'carry' && (await stackTall()) >= 2 && i.balls.find((x) => x.id === id)?.i > 0) return true;
    if (i.st === 'carry') { await p.keyboard.press('e'); await sleep(600); }
  }
  return false;
};
let code = 1;
try {
  p = await b.newPage({ viewport: { width: W, height: H } });
  const err = (t) => errors.set(t, (errors.get(t) ?? 0) + 1);
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) err(`${m.text().slice(0, 700)} ${m.location().url}`); if (m.text().startsWith('[dev]')) console.log(m.text().slice(0, 300)); });
  p.on('pageerror', (e) => err(`PAGEERROR ${e.stack ?? e}`.slice(0, 900)));
  await p.goto(url); await need('title', () => window.__game?.state === 'title', null, 240000); await sleep(2500); await done('title');

  stage = 'menus'; await p.keyboard.press('Enter'); await need('day select', () => __game.state === 'daySelect'); await sleep(1400); await done('daySelect');
  for (let i = 0; i < day; i++) { await p.keyboard.press('ArrowRight'); await sleep(400); }
  await p.keyboard.press('Enter'); await need('build', () => __game.state === 'build', null, 20000); await done('intro');

  if (opt('hour')) { await G((h) => __game.setHour(h), +opt('hour')); await sleep(3000); } // skip ahead to a time of day
  stage = 'base'; await goTo(0, 0, 0.4, { ms: 6000 }); const base = await roll(0.36, 0, -1); await done('base-rolled');
  await pat(base, 3500); for (let i = 0; i < 2; i++) { await p.keyboard.press('q'); await sleep(550); } await done('base-packed');
  const B = await ball(base);
  stage = 'middle'; await goTo(B.x + 3, B.z + 2, 0.5, { ms: 8000 }); const mid = await roll(0.25, B.x + 3, B.z + 1); await pat(mid, 1800); await done('middle-rolled');
  if (!(await liftTo(mid, base))) console.log('MIDDLE NOT STACKED'); await done('middle-stacked');
  stage = 'head'; await goTo(B.x - 3, B.z + 2, 0.5, { ms: 9000 }); const head = await roll(0.175, B.x - 3, B.z + 1); await pat(head, 1200); await done('head-rolled');
  if (!(await liftTo(head, base))) console.log('HEAD NOT STACKED'); await done('head-stacked');
  stage = 'pack'; await goTo(B.x, B.z, B.r + 0.8, { ms: 6000 });
  for (const dy of [0, -60]) { await look(0, dy); await p.keyboard.down('f'); await sleep(4500); await p.keyboard.up('f'); await sleep(400); } await done('joints-packed');
  console.log('stack', JSON.stringify(await G(() => { const g = __game.game, s = g.sim.stacks.get(g.mainStack()); return { n: s.balls.length, h: s.height, m: s.mass, stab: s.stability, joints: s.joints.map((j) => ({ l: +j.load.toFixed(2), s: +j.strength.toFixed(2), c: +j.collar.toFixed(2), o: +j.offset.toFixed(3) })) }; })));
  if ((await stackTall()) < 3) errors.set('playthrough: did not reach three balls', 1);
  if (!quick) {
    stage = 'crate'; await goTo(3.4, -6.2, 1.35, { ms: 25000, run: true }); await p.mouse.down(); await sleep(80); await p.mouse.up(); await need('crate', () => __game.stats.crate, null, 3000); await sleep(1500); await done('crate');
    stage = 'decorate'; await goTo(B.x, B.z, B.r + 0.9, { ms: 25000, run: true }); await p.keyboard.press('Tab'); await need('decorate', () => __game.state === 'decorate', null, 3000); await sleep(1200); await done('bag');
    const spots = [['carrot', 2, 0, 0.05], ['coal', 2, -0.38, 0.36], ['coal', 2, 0.38, 0.36], ['coal', 2, -0.4, -0.25], ['coal', 2, 0, -0.38], ['coal', 2, 0.4, -0.25], ['button', 1, 0, 0.4], ['button', 1, 0, 0.05], ['button', 1, 0, -0.25], ['bowtie', 2, 0, -0.7], ['beanie', 2, 0, 1.2]];
    for (const [def, bi, dy, el] of spots) {
      for (let k = 0; k < 24 && (await G(() => __game.game.decorator.def?.id)) !== def; k++) { await p.keyboard.press('e'); await sleep(50); }
      const s = await G(([bi, dy, el]) => {
        const g = __game.game, st = g.sim.stacks.get(g.decorator.stack), q = g.sim.balls.get(st.balls[Math.min(bi, st.balls.length - 1)]), c = g.rig.cam, a = Math.atan2(c.position.x - q.pos.x, c.position.z - q.pos.z) + dy, r = q.radius * 0.97;
        const v = c.position.clone().set(q.pos.x + Math.sin(a) * Math.cos(el) * r, q.pos.y + Math.sin(el) * r, q.pos.z + Math.cos(a) * Math.cos(el) * r).project(c); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
      }, [bi, dy, el]);
      [mx, my] = s; await p.mouse.move(mx, my, { steps: 4 }); await sleep(160); await p.mouse.down(); await sleep(50); await p.mouse.up(); await sleep(160);
    }
    console.log('placed', await G(() => __game.stats.placed)); await done('dressed');
    await p.keyboard.press('Escape'); await need('build again', () => __game.state === 'build', null, 3000); await sleep(700);
    stage = 'photo'; await p.keyboard.down('p'); await need('photo', () => __game.state === 'photo', null, 4000); await p.keyboard.up('p'); await sleep(1500); await done('photo');
    stage = 'survival'; await need('survival', () => __game.state === 'survival', null, 9000); await sleep(9000); await done('survival-mid');
    await need('results', () => __game.state === 'results', null, 60000); await sleep(4500); await done('results');
    console.log('results', JSON.stringify(await G(() => { const { photo, ...r } = __game.model.results; return { ...r, photo: !!photo }; })));
    stage = 'again'; await G(() => { window.__mem = __game.stats.memory; });
  }
  code = errors.size ? 2 : 0;
} catch (e) { console.log('PLAYTHROUGH FAILED at', stage, '-', e.message); if (p) { console.log(JSON.stringify(await info().catch(() => null))); await done(`failed-${stage}`).catch(() => {}); } }
finally { await b.close(); }
console.log(`total ${((Date.now() - t0) / 1000).toFixed(0)} s, ${errors.size} distinct errors`);
for (const [t, n] of errors) console.log(`x${n} ${t}`);
process.exit(code);
