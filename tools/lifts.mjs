/** Can a player reliably lift, carry and place all three balls? Real key presses, several habits. Also checks the kid stays visible.
 *  Usage: node tools/lifts.mjs [url] [runs] */
import { chromium } from 'playwright';
const url = process.argv[2] ?? 'http://127.0.0.1:5173/?debug', runs = Number(process.argv[3] ?? 5);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0; const check = (ok, name, x = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, typeof x === 'string' ? x : JSON.stringify(x)); };
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), sleep = (ms) => p.waitForTimeout(ms), G = (f, a) => p.evaluate(f, a);
  p.setDefaultTimeout(240000); p.on('pageerror', (e) => check(false, 'page error', String(e).slice(0, 300)));
  await p.goto(url); await p.waitForFunction(() => window.__game?.state === 'title');
  await G(() => { // log every state change, frame by frame
    window.__log = []; const P = __game.player, go = P.go.bind(P); P.go = (s) => { __log.push(s); go(s); };
    window.__kid = () => { const g = __game.game, r = g.kid.root; let top = r, shown = true, meshes = 0, bad = 0; for (let o = r; o; o = o.parent) { shown &&= o.visible; top = o; } r.updateWorldMatrix(true, true); r.traverse((o) => { if (o.isMesh) { meshes += o.visible ? 1 : 0; if (o.matrixWorld.elements.some((v) => !Number.isFinite(v))) bad++; } }); const e = r.children[0].matrixWorld.elements, k = g.phase === 'title' ? { x: e[12], z: e[14] } : g.sim.player.pos, c = g.rig.cam, v = c.position.clone().set(e[12], e[13] + 0.6, e[14]).project(c), seen = Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1; return { ok: top === g.render.scene && shown && meshes > 0 && !bad && seen && Math.hypot(e[12] - k.x, e[14] - k.z) < 0.6, inScene: top === g.render.scene, shown, seen, meshes, bad, off: +Math.hypot(e[12] - k.x, e[14] - k.z).toFixed(2), camDist: +g.rig.cam.position.distanceTo(g.rig.shot.target).toFixed(2) }; };
  });
  await G(() => { window.__steps = 0; window.__cues = []; const g = __game.game, f = g.render.stampFootprint; g.render.stampFootprint = (...a) => { __steps++; f(...a); }; for (const k of ['uiMove', 'uiSelect', 'uiBack', 'starSlam', 'transition', 'resultsShown']) g.bus.on(k, (e) => __cues.push(k + (e.stage ? ':' + e.stage : ''))); });
  const kid = async (n) => { const k = await G(() => __kid()); check(k.ok, `kid visible: ${n}`, k); };
  await kid('title');
  const day = async (d = 0) => { await G((d) => { __game.gotoPhase('build', d); __game.setHour(9); __game.game.tutorial.start(false); }, d); await sleep(500); };
  const habits = {
    hold: async () => { await p.keyboard.down('e'); await sleep(1500); await p.keyboard.up('e'); },
    tap: async () => { await p.keyboard.press('e', { delay: 70 }); await sleep(1300); },
    'three quick taps': async () => { for (let i = 0; i < 3; i++) { await p.keyboard.press('e', { delay: 60 }); await sleep(240); } await sleep(700); },
    'hold, let go, tap once': async () => { await p.keyboard.down('e'); await sleep(420); await p.keyboard.up('e'); await sleep(90); await p.keyboard.press('e', { delay: 60 }); await sleep(900); },
  };
  for (const [name, lift] of Object.entries(habits)) for (const where of ['away', 'beside']) for (let n = 0; n < runs; n++) {
    await day();
    const id = await G((w) => { const s = __game.sim, k = s.player.pos, y = __game.game.rig.yaw, f = [Math.sin(y), Math.cos(y)], r = [-Math.cos(y), Math.sin(y)], d = w === 'beside' ? 1.45 : 3.6, at = (a, c) => [k.x + f[0] * a + r[0] * c, k.z + f[1] * a + r[1] * c];
      const [x, z] = at(d, 0), base = __game.spawn(x, z, 0.36), mid = __game.spawn(...at(d + 1.6, 1.2), 0.25); __game.sim.flattenTop(base, 0.6);
      window.__near = at(0.72, w === 'beside' ? -0.2 : 0); return { x, z, mid }; }, where).then(async (o) => { await sleep(200);
      const n = await G((o) => { const s = __game.sim, d = __game.day, k = { ...s.player.pos }, yaw = s.player.yaw, run = (n) => { while (n--) s.step(1 / 60, d); }; s.teleportPlayer(o.x + 0.86, o.z, -Math.PI / 2); run(6); s.beginCarry(o.mid); s.setLift(1); run(45); s.place(s.preview(o.x, o.z)); run(40); s.teleportPlayer(k.x, k.z, yaw); return s.balls.get(o.mid).index; }, o); if (n !== 1) check(false, 'test setup: middle ball not stacked', String(n)); await sleep(500); return G(() => __game.spawn(__near[0], __near[1], 0.175)); });
    await sleep(700); await G(() => { __log.length = 0; }); await p.mouse.move(640 + (n % 2), 360); await lift();
    const up = await G((id) => ({ st: __game.player.state, held: __game.player.heldBall?.id === id, log: __log.join('>') }), id);
    let placed = null;
    if (up.held && up.st === 'carry') {
      await p.keyboard.down('w'); for (let i = 0; i < 60 && !(await G(() => __game.player.near && __game.player.preview?.valid)); i++) await sleep(60); await p.keyboard.up('w'); await sleep(150);
      await p.mouse.down(); await sleep(60); await p.mouse.up(); await sleep(900);
      placed = await G((id) => ({ n: Math.max(...[...__game.sim.stacks.values()].map((s) => s.balls.length)), idx: __game.sim.balls.get(id)?.index, log: __log.join('>') }), id);
    }
    check(up.held && up.st === 'carry' && placed?.n === 3, `${name}, ${where} #${n + 1}`, { ...up, placed });
    if (n === 0) await kid(`after ${name}, ${where}`);
  }
  await day(1); await kid('day 2 start'); await day(1); await kid('restart'); await p.keyboard.down('w'); await sleep(900); await p.keyboard.up('w'); await kid('walking'); await p.screenshot({ path: 'shots/lifts-walk.png' }); check((await G(() => __steps)) > 0, 'footsteps stamp prints', String(await G(() => __steps)));
  // quit through the real pause menu path, then start again with the keyboard
  await G(() => __game.gotoPhase('title')); await sleep(1500); await kid('back at title'); await p.keyboard.press('Enter'); await sleep(2500); await p.keyboard.press('Enter'); await p.waitForFunction(() => __game.state === 'build'); await sleep(800); await kid('new day from the menu');
  // to the results: the sounds need every cue on the bus
  await G(() => { __game.setHour(12); __game.buildDemo('huge'); __game.decorateDemo(); __game.gotoPhase('survival'); }); await p.waitForFunction(() => __game.state === 'results'); await sleep(6000);
  const cues = await G(() => [...new Set(__cues)]); for (const k of ['uiSelect', 'transition:cover', 'transition:reveal', 'resultsShown', 'starSlam']) check(cues.includes(k), `bus gets ${k}`, cues.join(' '));
  await G(() => __game.gotoPhase('build', 0)); await sleep(500); await G(() => __game.buildDemo('sloppy')); await sleep(6000); const n = await G(() => Math.max(...[...__game.sim.stacks.values()].map((s) => s.balls.length))); check(n === 3, 'sloppy demo still stands after 6 s', String(n));
 await day(2); await kid('new day after quitting');
  console.log(failed, 'failed');
} catch (e) { failed++; console.log('FAILED', e.message.slice(0, 500)); } finally { await b.close(); }
process.exitCode = failed ? 1 : 0;
