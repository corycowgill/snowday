/** Checks the moves the playthrough does not reach: heavy lift, ramp, shave, ice, powder, collapse, gamepad, pause, restart leaks. */
import { chromium } from 'playwright';
const url = process.argv[2] ?? 'http://127.0.0.1:5173/?debug';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), errs = new Map(), sleep = (ms) => p.waitForTimeout(ms), G = (f, a) => p.evaluate(f, a);
p.on('pageerror', (e) => errs.set(String(e.stack ?? e).slice(0, 600), 1));
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) errs.set(m.text().slice(0, 400), 1); });
let bad = 0;
const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${typeof info === 'string' ? info : JSON.stringify(info)}`); };
const fresh = async (day = 0) => { await G((d) => { __game.game.tutorial.active = false; __game.gotoPhase('build', d); __game.game.tutorial.start(false); }, day); await sleep(400); };
/** put a finished ball in front of the kid, who looks at -z from (0,1.5) */
const put = (r, x, z) => G(([r, x, z]) => __game.spawn(x, z, r), [r, x, z]);
const st = () => G(() => { const g = __game.game, P = g.player; return { s: P.state, ph: g.phase, stam: +P.stamina.toFixed(2), toast: g.narrator.toast?.title, prompts: g.hud.m.prompts.map((q) => q.verb), tb: P.targets.ball }; });
const until = async (f, ms = 6000, a) => { try { await p.waitForFunction(f, a, { timeout: ms }); return true; } catch { return false; } };
try {
  await p.goto(url); await p.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 240000 }); await p.mouse.move(640, 360); await sleep(500);
  await fresh(); await put(0.42, 0, 0.4); await sleep(300);
  await p.keyboard.down('e'); const seen = await until(() => __game.player.state === 'lift'); await sleep(1300); await p.keyboard.up('e'); let s = await st();
  ok('too heavy: comic attempt, toast', seen && s.toast === 'Too heavy', s);
  const m0 = await G(() => [...__game.sim.balls.values()][0].mass); await sleep(1500); await p.keyboard.down('c'); await sleep(1600); await p.keyboard.up('c');
  ok('shave makes it lighter', (await G(() => [...__game.sim.balls.values()][0].mass)) < m0 - 2, await st());

  await fresh(); await put(0.27, 0, 0.62); await sleep(300); await p.keyboard.press('e'); await sleep(200); await p.keyboard.up('e'); await sleep(1500); s = await st();
  ok('strain lift let go: set down again', s.s === 'free', s);

  await fresh(); await put(0.5, 0, -1.6); await put(0.38, 0.2, 0.4); await sleep(400); await p.keyboard.press('r'); await sleep(400);
  ok('ramp starts', (await st()).s === 'ramp', await st()); await p.screenshot({ path: 'shots/mech-ramp0.png' });
  await p.mouse.down(); await sleep(1800); await p.screenshot({ path: 'shots/mech-ramp1.png' });
  const up = await until(() => [...__game.sim.stacks.values()].some((q) => q.balls.length === 2), 15000); await p.mouse.up(); ok('ramp puts it on top', up, await st());
  await sleep(300);
  await fresh(); await put(0.5, 0, -1.6); await put(0.38, 0.2, 0.4); await sleep(400); await p.keyboard.press("r"); await sleep(400); await p.mouse.down(); await sleep(1100); await p.mouse.up(); await p.keyboard.press('e'); await sleep(1500); s = await st();
  ok('ramp can be cancelled', s.s === 'free' && (await G(() => __game.sim.balls.size)) === 2, s);

  await fresh(1); await p.mouse.down(); await sleep(900); await p.mouse.up(); s = await st(); ok('powder will not stick', s.toast === 'Too powdery', s);
  await G(() => { __game.sim.teleportPlayer(9.5, 11, Math.PI / 2); __game.game.rig.yaw = Math.PI / 2; }); await p.keyboard.down('Shift'); await p.keyboard.down('w'); const slip = await until(() => __game.player.state === 'slip', 4000); await p.keyboard.up('w'); await p.keyboard.up('Shift'); await sleep(1500);
  ok('slips on the pond and gets up', slip && (await st()).s === 'free', await st());

  await fresh(); await G(() => __game.buildDemo('sloppy', 0, 0)); await sleep(1500); ok('sloppy demo stands or fell, no crash', true, await G(() => ({ stacks: [...__game.sim.stacks.values()].map((q) => [q.balls.length, +q.stability.toFixed(2)]) })));
  await fresh(); const t0 = await G(() => { __game.buildDemo('huge', 0, -0.5); __game.decorateDemo(); const g = __game.game; return { h: g.sim.stacks.get(g.mainStack())?.height, n: g.sim.stacks.get(g.mainStack())?.balls.length }; }); await sleep(600);
  ok('huge demo is four balls', t0.n === 4, t0); await p.screenshot({ path: 'shots/mech-huge.png' });
  await p.keyboard.press('Tab'); await sleep(500); s = await st(); ok('tab with an empty bag reveals finds', s.ph === 'build', s);
  await G(() => __game.gotoPhase('decorate')); await sleep(1300); await p.screenshot({ path: 'shots/mech-huge-bag.png' }); await p.mouse.move(640, 200); await sleep(200);
  await p.mouse.down({ button: 'right' }); await p.mouse.move(900, 200, { steps: 12 }); await p.mouse.up({ button: 'right' }); await sleep(700); await p.screenshot({ path: 'shots/mech-huge-bag2.png' }); await p.keyboard.press('Tab'); await sleep(700); ok('tab closes the bag', (await st()).ph === 'build', await st());
  await p.keyboard.press('Escape'); await sleep(500); ok('esc pauses', (await st()).ph === 'paused'); await p.keyboard.press('Escape'); await sleep(600); ok('esc resumes', (await st()).ph === 'build', await st());
  await G(() => window.dispatchEvent(new Event('blur'))); await sleep(300); ok('blur pauses', (await st()).ph === 'paused'); await p.keyboard.press('Enter'); await sleep(500); ok('enter resumes', (await st()).ph === 'build', await st());
  await G(() => __game.setHour(15.98)); ok('end of day forces the photo', await until(() => __game.state === 'photo', 8000), await st()); await sleep(1700); await p.screenshot({ path: 'shots/mech-huge-photo.png' });

  // gamepad
  await fresh(); await G(() => { const B = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: B, timestamp: 1, index: 0, id: 'fake' }; window.__pad = pad; navigator.getGamepads = () => [pad]; });
  const btn = async (i, ms) => { await G((i) => { __pad.buttons[i].pressed = true; __pad.buttons[i].value = 1; __pad.timestamp++; }, i); await sleep(ms); await G((i) => { __pad.buttons[i].pressed = false; __pad.buttons[i].value = 0; }, i); };
  await G(() => { __pad.axes[1] = -1; }); await sleep(900); const moved = await G(() => { __pad.axes[1] = 0; return __game.sim.player.pos.z; }); await sleep(200);
  ok('stick walks', moved < 1, { z: moved, dev: await G(() => __game.model.device) });
  await G(() => { __pad.buttons[0].pressed = true; }); await sleep(700); await G(() => { __pad.axes[1] = -1; __pad.axes[0] = 0.3; }); await sleep(2500); s = await st(); await G(() => { __pad.buttons[0].pressed = false; __pad.axes[0] = __pad.axes[1] = 0; }); ok('A rolls a ball', s.s === 'roll', s); await sleep(500);
  await btn(9, 100); await sleep(400); ok('menu pauses', (await st()).ph === 'paused'); await btn(9, 100); await sleep(400); ok('menu resumes', (await st()).ph === 'build', await st());
  await G(() => { navigator.getGamepads = () => []; });

  // restarts must not pile up GPU objects
  const mem = []; for (let i = 0; i < 6; i++) { await fresh(i % 3); await G(() => { __game.buildDemo('good', 0, -0.5); __game.decorateDemo(); }); await sleep(700); mem.push(await G(() => { const m = __game.stats.memory; return [m.geometries, m.textures, __game.game.render.scene.children.length]; })); }
  ok('no leaks across restarts', mem[5][0] <= mem[2][0] + 3 && mem[5][1] <= mem[2][1] + 3 && mem[5][2] <= mem[2][2] + 2, mem);
} catch (e) { bad++; console.log('FAILED', e.message); }
await b.close(); console.log(`${bad} failed, ${errs.size} errors`); for (const e of errs.keys()) console.log(e);
process.exit(bad || errs.size ? 1 : 0);
