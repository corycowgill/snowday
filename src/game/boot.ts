import { createBus, type HudModel, type UIApi, type UIInput, type RenderApi } from '../core/contracts';
import { Group, HalfFloatType, WebGLRenderTarget } from 'three';
import { touchFirst } from '../core/canvas';
import { DECOR } from '../core/decor';
import { DAYS, dayStateAt } from '../core/day';
import { Game, type Modules } from './game';
import { createAudio } from '../audio';
import { createKid } from '../character';
import { createRenderer } from '../render';
import { createSim } from '../sim';
import { createSnowView } from '../snow';
import { createUI } from '../ui';
import { createWorld } from '../world';
import { loadSave } from './storage';

const LOADING = ['Finding mittens', 'Letting it snow', 'Building a yard', 'Zipping up the coat'];
const idle: UIInput = { x: -1, y: -1, down: false, pressed: false, released: false, wheel: 0, nav: { x: 0, y: 0 }, ok: false, back: false, device: touchFirst() ? 'touch' : 'keyboard' };
const frame = () => new Promise<void>((f) => { requestAnimationFrame(() => f()); });
/** Set by index.html: resolves when the studio intro has ended, was skipped, or could not play. */
const intro = (window as unknown as { __intro?: Promise<void> }).__intro;

/** The UI wants a model before there is a game to make one. */
function bootModel(): HudModel {
  const save = loadSave();
  return {
    phase: 'boot', device: idle.device, day: dayStateAt(DAYS[0], 9.6), dayIndex: 0, prompts: [], ball: null, snow: { kind: 'packing', wetness: 0.03, depth: 0.2, stick: 1 },
    stamina: 1, handful: 0, stack: null, bag: [], bagIndex: 0, score: { total: 0, size: 0, style: 0, build: 0 }, toast: null, markers: [], tutorial: null, results: null,
    survival: null, settings: save.settings, bestScores: save.best, canContinue: false,
  };
}

/** Loads everything behind the UI's own loading screen, then hands over a running title scene. */
export async function boot(canvas: HTMLCanvasElement): Promise<Game> {
  const bus = createBus();
  const render = await createRenderer(canvas);
  render.setQuality(loadSave().settings.quality); // now, or every material compiles for the wrong one first
  const r = render.renderer, mark = (n: string) => performance.mark(`boot:${n}:${r.info.programs?.length ?? 0}`); // read by tools/boot-time.mjs
  mark('renderer');
  // the yard loads while the loading screen itself is still compiling
  let done = 0, ui: UIApi | null = null;
  const step = <T>(p: Promise<T>) => p.then((v) => { done++; ui?.setLoading(0.05 + done * 0.22, LOADING[done]); return v; });
  const parts = Promise.all([step(createSim(bus)), step(createWorld(render)), step(createKid(render, bus))]);
  parts.catch(() => {}); // reported where it is awaited
  ui = await createUI(r); mark('ui');
  const size = () => { const w = innerWidth, h = innerHeight, d = Math.min(2, devicePixelRatio || 1); render.resize(w, h, d); ui.resize(w, h, d); };
  size(); addEventListener('resize', size);
  let live = true, last = performance.now();
  const model = bootModel();
  const splash = () => { if (!live) return; const now = performance.now(); ui.update(Math.min(0.05, (now - last) / 1000), model, idle); last = now; r.setRenderTarget(null); r.setClearColor(0x2b1b4a, 1); r.clear(); ui.render(r); requestAnimationFrame(splash); };
  ui.setLoading(0.05 + done * 0.22, LOADING[done]); splash();
  try {
    const [sim, world, kid] = await parts; mark('sim world kid');
    if (!kid.root.parent) render.scene.add(kid.root);
    ui.setLoading(0.75, 'Zipping up the coat');
    // bakes the sky's environment map; materials compiled without one would all have to compile again
    render.update(1 / 60, model.day, sim.field, sim.player.pos); r.setRenderTarget(null); await frame();
    const snow = await createSnowView(render, world, bus);
    mark('snow');
    const audio = createAudio(bus);
    ui.setLoading(0.88, 'Practising the wave');
    await frame();
    const game = new Game({ sim, render, world, kid, snow, ui, audio, bus } as Modules, canvas);
    game.toTitle();
    // every decoration in shot once, so opening the crate or the bag does not hitch
    const shelf = new Group(), c = render.camera;
    DECOR.forEach((d, i) => { const o = world.decorModel(d.id); o.position.set((i % 5) * 0.5 - 1, Math.floor(i / 5) * 0.4 - 0.6, -4); shelf.add(o); });
    c.updateMatrixWorld(); shelf.applyMatrix4(c.matrixWorld); render.scene.add(shelf);
    // one tick without drawing: whatever the title adds to the scene is there to be compiled
    const draw = render.render; render.render = () => {}; try { game.frame(1 / 60); } finally { render.render = draw; }
    await warm(render, ui); mark('warm');
    // shadow and post programs only exist once something is drawn with them: one small step per screen frame
    game.resize(innerWidth, innerHeight, devicePixelRatio || 1);
    await render.warm((k) => { ui!.setLoading(0.92 + k * 0.07, 'Warming up'); return frame(); }); mark('warm passes');
    await intro; // the title waits for the studio card, never the other way round
    game.frame(1 / 60); render.scene.remove(shelf); await frame();
    mark('first frame'); ui.setLoading(1, 'Go!');
    removeEventListener('resize', size);
    return game;
  } finally { live = false; }
}
async function warm(render: RenderApi, ui: UIApi) {
  ui.setLoading(0.9, 'Warming up');
  // Programs differ between the screen and a linear target. The scene is drawn into a linear one, so compile for that.
  // tools/boot-time.mjs shows what still links late.
  const r = render.renderer, rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
  try {
    r.setRenderTarget(rt); const ready = r.compileAsync(render.scene, render.camera); r.setRenderTarget(null);
    await Promise.race([ready, new Promise((f) => setTimeout(f, 60000))]);
  } catch (e) { console.warn('[dev] shader warm-up', e); } finally { r.setRenderTarget(null); rt.dispose(); }
}
