/** Lifts a light ball with impatient tapping, beside and away from a stack: it must stay in the kid's arms. */
import { chromium } from 'playwright';
const url = process.argv[2] ?? 'http://127.0.0.1:5173/?debug', b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let bad = 0;
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); await p.goto(url); await p.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 120000 }); await p.mouse.move(640, 360);
  for (const beside of [false, true]) for (const taps of [1, 2, 3, 5]) {
    await p.evaluate(() => { __game.game.tutorial.active = false; __game.gotoPhase('build', 0); __game.game.tutorial.start(false); }); await p.waitForTimeout(500);
    await p.evaluate((q) => { if (q) __game.spawn(-0.95, 0.5, 0.36); __game.spawn(0, 0.6, 0.18); }, beside); await p.waitForTimeout(500);
    for (let i = 0; i < taps; i++) { await p.keyboard.press('e', { delay: 50 }); await p.waitForTimeout(130); }
    await p.waitForTimeout(1500); const up = await p.evaluate(() => __game.player.state);
    await p.keyboard.press('e', { delay: 50 }); await p.waitForTimeout(900); const down = await p.evaluate(() => __game.player.state);
    const ok = up === 'carry' && down !== 'carry'; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', beside ? 'beside stack' : 'open yard  ', taps, 'taps ->', up, '; later tap ->', down);
  }
} finally { await b.close(); } process.exit(bad ? 1 : 0);
