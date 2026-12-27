import { boot } from './game/boot';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const debug = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');

Promise.resolve((window as unknown as { __introOn?: Promise<void> }).__introOn).then(() => boot(canvas)).then((game) => {
  const fit = () => game.resize(innerWidth, innerHeight, devicePixelRatio || 1);
  addEventListener('resize', fit); fit();
  if (debug) (window as unknown as { __game: unknown }).__game = game.debug();
  let last = performance.now(), id = 0, failed = 0;
  const loop = (now: number) => {
    id = requestAnimationFrame(loop);
    const dt = Math.max(0, (now - last) / 1000); last = now;
    if (document.hidden) return;
    try { game.frame(dt); failed = 0; } catch (e) {
      // one bad frame should not end the day, a broken game should not spam
      if (failed++ < 3) console.error(e);
      if (failed > 120) { cancelAnimationFrame(id); throw e; }
    }
  };
  id = requestAnimationFrame(loop);
}).catch((e) => console.error('boot failed', e));
