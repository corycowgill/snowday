/** Plays with fingers on an emulated iPhone: menus, walking, rolling, lifting, stacking, packing, dressing, photo. node tools/touch.mjs [url] [WxH] */
import { chromium } from 'playwright';
const url = process.argv[2] ?? 'http://127.0.0.1:5173/?debug', [W, H] = (process.argv[3] ?? '852x393').split('x').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const cx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
// what an iPhone does not have
await cx.addInitScript(() => { const g = WebGL2RenderingContext.prototype.getExtension; WebGL2RenderingContext.prototype.getExtension = function (n) { return n === 'OES_texture_float_linear' ? null : g.call(this, n); }; const l = WebGL2RenderingContext.prototype.getSupportedExtensions; WebGL2RenderingContext.prototype.getSupportedExtensions = function () { return l.call(this).filter((n) => n !== 'OES_texture_float_linear'); }; delete window.OffscreenCanvas; delete Element.prototype.requestPointerLock; const c = HTMLMediaElement.prototype.canPlayType; HTMLMediaElement.prototype.canPlayType = function (t) { return /ogg/.test(t) ? '' : c.call(this, t); }; });
const p = await cx.newPage(), cdp = await cx.newCDPSession(p), errs = new Map(), sleep = (ms) => p.waitForTimeout(ms), G = (f, a) => p.evaluate(f, a);
p.on('pageerror', (e) => errs.set(String(e.stack ?? e).slice(0, 500), 1)); p.on('console', (m) => { if (m.type() === 'error') errs.set(m.text().slice(0, 400), 1); });
const got = []; p.on('request', (r) => { if (/audio\//.test(r.url())) got.push(r.url().split('/').pop()); });
const F = new Map(), send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...F].map(([id, q]) => ({ id, x: q[0], y: q[1] })) });
const down = (id, x, y) => { F.set(id, [x, y]); return send('touchStart'); }, up = (id) => { F.delete(id); return send('touchEnd'); };
const move = async (id, x, y, n = 6) => { const [a, c] = F.get(id); for (let i = 1; i <= n; i++) { F.set(id, [a + ((x - a) * i) / n, c + ((y - c) * i) / n]); await send('touchMove'); await sleep(16); } };
const tap = async (x, y, ms = 70) => { await down(9, x, y); await sleep(ms); await up(9); };
/** centre of a thumb button, found the way a finger would: by where the UI says it is */
const at = (verb) => G((v) => { let n = 0, sx = 0, sy = 0; for (let y = 4; y < innerHeight; y += 6) for (let x = 4; x < innerWidth; x += 6) if (__game.game.ui.touchAt(x, y) === v) { n++; sx += x; sy += y; } return n ? [sx / n, sy / n] : null; }, verb);
const press = async (id, verb) => { const q = await at(verb); if (!q) throw new Error('no button: ' + verb); await down(id, ...q); return q; };
const shot = (n) => p.screenshot({ path: `shots/touch-${n}.png` }), st = () => G(() => { const g = __game.game, P = g.player; return { ph: g.phase, s: P.state, dev: g.input.device, prompts: g.hud.m.prompts.map((q) => q.verb), balls: g.sim.balls.size, n: Math.max(0, ...[...g.sim.stacks.values()].map((s) => s.balls.length)) }; });
const until = async (f, ms = 8000, a) => { try { await p.waitForFunction(f, a, { timeout: ms }); return true; } catch { return false; } };
let bad = 0; const ok = async (name, pass) => { if (!pass) bad++; console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : JSON.stringify(await st())); };
try {
  await p.goto(url); await p.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 120000 }); await sleep(1600); await shot('title');
  const vx = (x) => x * Math.min(H / 1080, W / 1920);
  await tap(vx(400), vx(Math.min(W, H) < 500 ? 644 : 684)); await ok('tap starts', await until(() => __game.state === 'daySelect')); await sleep(1300); await shot('days');
  await tap(W - vx(156), vx(92)); await ok('Go! picks the day', await until(() => __game.state === 'build', 15000)); await sleep(1800); await shot('build');
  const z0 = await G(() => ({ ...__game.sim.player.pos })); await down(1, 130, H - 90); await move(1, 130, H - 90 - 50); await sleep(900); await shot('walk');
  const w1 = await G(() => Math.hypot(__game.sim.player.vel.x, __game.sim.player.vel.z)); await move(1, 130, H - 90 - 85); await sleep(500); const w2 = await G(() => Math.hypot(__game.sim.player.vel.x, __game.sim.player.vel.z)); await up(1);
  await ok(`stick walks (${w1.toFixed(1)} m/s), pushed out it runs (${w2.toFixed(1)})`, w1 > 1 && w2 > w1 * 1.3);
  const y0 = await G(() => __game.game.rig.yaw); await down(2, W * 0.6, H * 0.35); await move(2, W * 0.6 + 90, H * 0.35, 10); await up(2); const y1 = await G(() => __game.game.rig.yaw); await ok(`swipe looks (${Math.abs(y1 - y0).toFixed(2)} rad)`, Math.abs(y1 - y0) > 0.2);
  await tap(...(await at('pause'))); await ok('pause button', await until(() => __game.state === 'paused')); await sleep(700); await shot('pause'); await G(() => __game.game.action({ type: 'resume' })); await sleep(300);
  await G(() => { __game.game.tutorial.active = false; __game.gotoPhase('build', 0); __game.game.tutorial.start(false); }); await sleep(800);
  // two thumbs: hold the big button, steer with the stick, look with the holding thumb
  const q = await press(1, 'primary'); await sleep(700); await down(2, 120, H - 90); await move(2, 135, H - 140); await ok('hold and steer rolls', await until(() => __game.player.state === 'roll'));
  await sleep(1500); await move(1, q[0] - 60, q[1], 8); await sleep(1500); await shot('roll'); await up(2); await up(1); await sleep(500);
  await G(() => { for (const x of [...__game.sim.balls.keys()]) void x; __game.gotoPhase('build', 1); __game.game.tutorial.start(false); __game.gotoPhase('build', 0); __game.game.tutorial.start(false); __game.spawn(0, -0.9, 0.36); __game.spawn(0.05, 0.75, 0.2); }); await sleep(900); await shot('near');
  const L = await press(1, 'lift'); await ok('lift button', await until(() => __game.player.state === 'carry', 6000)); await up(1); await sleep(600); void L;
  await down(2, 130, H - 90); await move(2, 130, H - 138); await until(() => __game.player.near && __game.player.preview, 6000); await up(2); await sleep(400);
  // aim by swiping: steer the offset to the middle
  await down(3, W * 0.6, H * 0.35); for (let i = 0; i < 60; i++) { const o = await G(() => { const P = __game.player; return P.preview ? [P.aimOff.x, P.aimOff.y, P.preview.offset, P.preview.valid] : null; }); if (!o || (o[3] && o[2] < 0.05)) break; const [a, c] = F.get(3); F.set(3, [a - Math.sign(o[0]) * Math.min(4, Math.abs(o[0]) * 30), c + Math.sign(o[1]) * Math.min(4, Math.abs(o[1]) * 30)]); await send('touchMove'); await sleep(40); } await up(3); await shot('aim');
  await tap(...(await at('primary'))); await ok('set on top', await until(() => [...__game.sim.stacks.values()].some((s) => s.balls.length === 2))); await sleep(900);
  await press(1, 'scoop'); await sleep(2600); await shot('pack'); await up(1); await ok('joint packed', (await G(() => __game.game.stats.packs)) > 0);
  await G(() => { for (const d of ['carrot', 'coal', 'button', 'tophat', 'stick', 'scarf']) __game.game.bag.set(d, 4); __game.game.refreshBag(); }); await sleep(500);
  await tap(...(await at('bag'))); await ok('bag opens', await until(() => __game.state === 'decorate')); await sleep(1500); await shot('dress');
  await G(() => { __game.game.decorator.index = 0; }); const head = await G(() => { const g = __game.game, s = [...g.sim.stacks.values()].find((x) => x.balls.length === 2), h = g.sim.balls.get(s.balls[1]).pos, v = g.rig.cam.position.clone().set(h.x, h.y, h.z).project(g.rig.cam); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; });
  await tap(...head); await sleep(500); await ok('tap on the snow sticks it on', (await G(() => __game.game.stats.placed)) === 1);
  await tap(W / 2 + 30, H - 36); await sleep(300); const idx = await G(() => __game.game.decorator.index); await ok(`tap in the bag picks another (${idx})`, idx > 0);
  await down(1, head[0], head[1] + 60); await move(1, head[0] + 4, head[1] + 90); await sleep(300); await shot('drag'); await up(1); await sleep(200); const pr = await at('primary'); await tap(...pr); await sleep(400); await ok('drag, then the button', (await G(() => __game.game.stats.placed)) === 2);
  await tap(...(await at('back'))); await ok('done closes the bag', await until(() => __game.state === 'build')); await sleep(700);
  await G(() => { __game.sim.teleportPlayer(4, 4, 0); }); await sleep(800); await press(1, 'photo'); await ok('hold for the photo', await until(() => __game.state === 'photo', 4000)); await up(1);
  await ok('results', await until(() => __game.state === 'results', 90000)); await sleep(6500); await shot('results');
  await p.setViewportSize({ width: H, height: W }); await sleep(1500); await shot('upright');
  console.log('audio files', got.join(' '), JSON.stringify(await G(() => ({ fps: __game.stats.avgFps, q: __game.stats.quality }))));
} catch (e) { bad++; console.log('FAILED', e.message.slice(0, 500), JSON.stringify(await st().catch(() => 0))); await shot('fail'); }
await b.close(); console.log(`${bad} failed, ${errs.size} errors`); for (const e of errs.keys()) console.log(e); process.exit(bad || errs.size ? 1 : 0);
