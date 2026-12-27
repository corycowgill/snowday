/** Close look at each hands-on state in the real game. Saves shots/mom-*.png */
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }), sleep = (ms) => p.waitForTimeout(ms), G = (f, a) => p.evaluate(f, a), shot = (n) => p.screenshot({ path: `shots/mom-${n}.png` });
p.on('pageerror', (e) => console.log(String(e.stack ?? e).slice(0, 500)));
const spawn = (r, x, z) => G(([r, x, z]) => __game.spawn(x, z, r), [r, x, z]);
const fresh = async () => { await G(() => { __game.gotoPhase('build', 0); __game.setHour(10); __game.game.tutorial.start(false); }); await sleep(600); };
p.setDefaultTimeout(240000);
try {
await p.goto('http://127.0.0.1:5173/?debug'); await p.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 240000 }); await p.mouse.move(800, 450);
await fresh(); await p.mouse.down(); await sleep(700); await p.keyboard.down('w'); await p.keyboard.down('d'); await sleep(9000); await shot('roll'); await p.keyboard.up('w'); await p.keyboard.up('d'); await p.mouse.up();
await fresh(); await spawn(0.4, 0, -1.4); await spawn(0.26, 0, 0.6); await sleep(500); await p.mouse.down({ button: 'right' }); await sleep(900); await shot('pat'); await p.mouse.up({ button: 'right' }); await sleep(300);
await p.keyboard.down('e'); await sleep(500); await shot('lift'); for (let i = 0; i < 40 && (await G(() => __game.player.state)) === 'lift'; i++) await sleep(100); await p.keyboard.up('e'); console.log(await G(() => __game.player.state));
await sleep(300); await shot('carry'); await p.keyboard.down('w'); for (let i = 0; i < 30 && !(await G(() => __game.player.near)); i++) await sleep(100); await p.keyboard.up('w'); await sleep(900); await shot('aim');
for (let i = 0; i < 40; i++) { const o = await G(() => { const P = __game.player; if (!P.preview) return null; const t = __game.sim.balls.get(P.near.balls.at(-1)).pos, y = __game.game.rig.view, ex = P.preview.pos.x - t.x, ez = P.preview.pos.z - t.z; return [-Math.cos(y) * ex + Math.sin(y) * ez, Math.sin(y) * ex + Math.cos(y) * ez, P.preview.offset]; }); if (!o || o[2] < 0.03) break; await p.mouse.move(800 + (i % 2), 450); await G((o) => { __game.player.aimOff.x -= o[0]; __game.player.aimOff.y -= o[1]; }, o); await sleep(60); }
await shot('aim2'); await p.mouse.down(); await sleep(60); await p.mouse.up(); await sleep(250); await shot('place'); await sleep(900); await p.keyboard.down('f'); await sleep(1500); await shot('pack'); await p.keyboard.up('f'); await sleep(700); await shot('stand');
await p.keyboard.down('c'); await sleep(600); await shot('shave'); await p.keyboard.up('c');
await fresh(); await spawn(0.5, 0, -1.6); await spawn(0.38, 0.2, 0.4); await sleep(400); await p.keyboard.press('r'); await sleep(300); await p.mouse.down(); await sleep(2600); await shot('ramp'); await sleep(2500); await shot('ramp2'); await p.mouse.up();
await fresh(); await G(() => { __game.buildDemo('good', 0, -0.4); __game.gotoPhase('decorate'); }); await sleep(4500);
const at = (bi, dy, el) => G(([bi, dy, el]) => { const g = __game.game, st = g.sim.stacks.get(g.decorator.stack), q = g.sim.balls.get(st.balls[bi]), c = g.rig.cam, a = Math.atan2(c.position.x - q.pos.x, c.position.z - q.pos.z) + dy, r = q.radius * 0.97; const v = c.position.clone().set(q.pos.x + Math.sin(a) * Math.cos(el) * r, q.pos.y + Math.sin(el) * r, q.pos.z + Math.cos(a) * Math.cos(el) * r).project(c); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; }, [bi, dy, el]);
const use = async (id, bi, dy, el, n) => { for (let k = 0; k < 24 && (await G(() => __game.game.decorator.def?.id)) !== id; k++) { await p.keyboard.press('e'); await sleep(50); } await p.mouse.move(...(await at(bi, dy, el)), { steps: 3 }); await sleep(450); if (n) await shot(`ghost-${n}`); await p.mouse.down(); await sleep(50); await p.mouse.up(); await sleep(500); if (n) await shot(`stuck-${n}`); };
await use('carrot', 2, 0, 0.05, 'carrot'); await use('scarf', 2, 0, -0.7, 'scarf'); await use('tophat', 2, 0, 1.1, 'tophat'); await use('stick', 1, 1.2, 0.3, 'stick'); await use('stick', 1, -1.2, 0.3);
await G(() => __game.gotoPhase('photo')); await sleep(1800); await shot('photo');
} catch (e) { console.log('FAILED', e.message); } finally { await b.close(); }
