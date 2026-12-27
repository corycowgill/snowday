import * as THREE from 'three';
import type { CreateUI, HudModel, UIAction, UIApi, UIInput } from '../core/contracts';
import type { Ctx } from './ctx';
import { SAFE } from './ctx';
import { Transitions, type Wipe } from './fx/transitions';
import { BallCard } from './hud/ballcard';
import { BAG_TOP, Bag } from './hud/bag';
import { SnowGauge } from './hud/gauge';
import { setBuilding } from './hud/glyphs';
import { Markers } from './hud/markers';
import { Prompts } from './hud/prompts';
import { Score } from './hud/score';
import { StackCard } from './hud/stackcard';
import { Stamina } from './hud/stamina';
import { Toast } from './hud/toast';
import { Tracker } from './hud/tracker';
import { Tutorial } from './hud/tutorial';
import { loadDecorSheet } from './kit/decorSheet';
import { Focus } from './kit/focus';
import { IconSheet } from './kit/icons';
import { bakeLogo } from './kit/logo';
import { U, makeMaterials, setLight } from './kit/materials';
import { Painter, Prog } from './kit/painter';
import { Spring } from './kit/spring';
import { loadFonts } from './kit/text';
import { C, clamp01 } from './kit/theme';
import { DaySelect } from './screens/daySelect';
import { Loading } from './screens/loading';
import { Finder, Intro, Survival } from './screens/moments';
import { Pause } from './screens/pause';
import { Results } from './screens/results';
import { Title } from './screens/title';

/** UIApi plus development extras. */
export interface UIExtra extends UIApi {
  stats: { quads: number; draws: number; cpu: number };
  /** dev: freeze a wipe at a given amount */
  pose: (k: Wipe | null, p?: number, dir?: number) => void;
}
const noop = () => {}, CUE = { move: { type: 'uiMove' }, select: { type: 'uiSelect' }, back: { type: 'uiBack' } } as const;

export const createUI: CreateUI = async (renderer) => {
  await loadFonts();
  const mats = makeMaterials(), p = new Painter(), cam = new THREE.Camera(), scene = new THREE.Scene();
  const mesh = new THREE.Mesh(p.geo, mats), icons = new IconSheet(), wipes = new Transitions(), f = new Focus();
  mesh.frustumCulled = false; scene.add(mesh);
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true;
  U.uData.value = p.tex; U.uIcons.value = U.uDecor.value = U.uLogo.value = U.uPhoto.value = blank;

  let logoReady = false, scale = 1, posed = false, phase = '', phaseT = 0;
  const loading = new Loading(), title = new Title(), days = new DaySelect(), pause = new Pause(), intro = new Intro(), finder = new Finder(), survival = new Survival(), results = new Results();
  const tracker = new Tracker(), gauge = new SnowGauge(), ball = new BallCard(), stack = new StackCard(), prompts = new Prompts(), score = new Score();
  const stamina = new Stamina(), toast = new Toast(), markers = new Markers(), tutorial = new Tutorial(), bag = new Bag();
  const hud = new Spring(0, 130, 17), low = new Spring(0, 150, 18), introA = new Spring(0, 200, 26), load = new Spring(0, 60, 14), size = new THREE.Vector2();

  const api: UIExtra = {
    onAction: noop, onCue: noop, stats: { quads: 0, draws: 0, cpu: 0 }, update, render, resize,
    transition: (k, cb) => wipes.run(k, cb),
    setLoading: (v, l) => { loading.prog = clamp01(v); if (l) loading.label.set(l); },
    pose: (k, v = 0, d = 1) => { posed = !!k; if (k) wipes.pose(k, v, d); },
  };
  f.onMove = () => api.onCue(CUE.move); f.onSelect = () => api.onCue(CUE.select); f.onBack = () => api.onCue(CUE.back);
  wipes.onStage = (kind, stage) => api.onCue({ type: 'transition', kind, stage }); results.onStar = (i) => api.onCue({ type: 'starSlam', index: i });
  const c: Ctx = { p, f, m: null as unknown as HudModel, t: 0, dt: 0, W: 1920, H: 1080, x0: SAFE, x1: 1876, y0: SAFE, y1: 1036, act: (a: UIAction) => { if (!wipes.active) api.onAction(a); } };

  // Pictures bake in the background so the first frame is quick.
  const art = bakeLogo().then((t) => { U.uLogo.value = t; logoReady = true; return loadDecorSheet('SBDTitle'); }).then((t) => { U.uDecor.value = t; });
  art.catch((e) => console.warn('ui art', e));

  function resize(w: number, h: number, dpr: number) {
    scale = Math.max(0.2, Math.min(h / 1080, w / 1920)); c.W = w / scale; c.H = h / scale;
    const sw = Math.min(c.W, c.H * (21.5 / 9)); c.x0 = (c.W - sw) / 2 + SAFE; c.x1 = c.W - c.x0; c.y0 = SAFE; c.y1 = c.H - SAFE;
    U.uView.value.set(c.W, c.H); U.uPx.value = 1 / (scale * Math.max(0.5, dpr));
  }
  function enter(next: string) {
    phase = next; phaseT = 0;
    if (next === 'title') title.reset(); else if (next === 'daySelect') days.reset(); else if (next === 'results') results.reset(); else if (next === 'intro') intro.reset();
  }
  function photo(m: HudModel) {
    const t = m.results?.photo ?? null; if ((t ?? blank) === U.uPhoto.value) return;
    U.uPhoto.value = t ?? blank;
    // 1 = already display-encoded bytes, 2 = linear (the sampler decodes sRGB-tagged textures for us)
    U.uPhotoMode.value = !t ? 0 : t.type === THREE.UnsignedByteType && t.colorSpace === THREE.NoColorSpace ? 1 : 2;
  }
  function update(dt: number, m: HudModel, input: UIInput): boolean {
    const t0 = performance.now(); dt = Math.min(0.1, Math.max(0, dt)); c.dt = dt; c.t += dt; c.m = m; U.uTime.value = c.t % 1000;
    if (!icons.done && icons.bake(m.phase === 'boot' ? 14 : 6)) U.uIcons.value = icons.tex;
    wipes.update(dt); f.enabled = !wipes.active; f.begin(input, scale, dt);
    setBuilding(m.phase === 'build'); if (m.phase !== phase) enter(m.phase); phaseT += dt; photo(m);
    const menu = phase === 'boot' || phase === 'title' || phase === 'daySelect' || phase === 'results';
    setLight(m.day?.hour ?? 11, menu && phase !== 'title' ? null : m.day?.sunDir ?? null);
    p.begin();
    if (phase === 'title') title.draw(c, logoReady && icons.done); else if (phase === 'daySelect') days.draw(c); else if (phase === 'results') results.draw(c);
    else if (phase !== 'boot') world(m, dt);
    const lv = load.step(dt, phase === 'boot' ? 1 : 0); if (phase === 'boot' || lv > 0.02) loading.draw(c, phase === 'boot' ? 1 : clamp01(lv));
    p.end(); api.stats.quads = p.stats.quads; api.stats.draws = p.stats.draws + (wipes.active ? 1 : 0); api.stats.cpu = performance.now() - t0;
    return f.over || wipes.active || phase === 'paused' || (menu && phase !== 'title');
  }
  function world(m: HudModel, dt: number) {
    const play = phase === 'build' || phase === 'decorate', deco = phase === 'decorate';
    const hv = hud.step(dt, play || (phase === 'intro' && phaseT > 1.6) ? 1 : 0), lo = low.step(dt, phase === 'build' ? 1 : 0), edge = clamp01(hv);
    if (edge > 0.01) p.scene(8, c.W / 2, c.H - 95, c.W, 190, C.plum, C.plum, C.plum, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0.3 * edge);
    if (hv > 0.02) {
      markers.draw(c, m.markers, scale, play ? edge : 0); tracker.draw(c, m.day, hv); score.draw(c, m.score, hv);
      stack.draw(c, m.stack, play); gauge.draw(c, m.snow, lo); ball.draw(c, m.ball, phase === 'build'); tutorial.draw(c, m.tutorial, play);
      stamina.draw(c, m.stamina, m.handful, c.y1 - 132, phase === 'build' ? 1 : 0);
    }
    bag.draw(c, m, deco); finder.draw(c, phase === 'photo'); survival.draw(c, phase === 'survival');
    prompts.draw(c, m.prompts, deco ? c.H - BAG_TOP + 42 : phase === 'photo' ? c.y1 - 40 : c.y1 - 30, play || phase === 'photo' ? 1 : 0, c.x0 + (phase === 'build' ? 290 : 0), c.x1 - (phase === 'build' && m.ball ? 470 : 0), deco);
    intro.draw(c, clamp01(introA.step(dt, phase === 'intro' ? 1 : 0)));
    if (phase !== 'photo') toast.draw(c, m.toast, phase === 'survival' ? c.y0 + 330 : c.y0 + 184);
    pause.draw(c, phase === 'paused');
  }
  function render(r: THREE.WebGLRenderer) {
    const target = r.getRenderTarget(), auto = r.autoClear;
    r.setRenderTarget(null); r.autoClear = false; r.getSize(size); r.setViewport(0, 0, size.x, size.y); r.setScissorTest(false);
    if (p.n > 0) r.render(scene, cam);
    wipes.render(r, cam, posed); r.autoClear = auto; r.setRenderTarget(target);
  }
  renderer.getSize(size); resize(size.x, size.y, renderer.getPixelRatio());
  // Only what the loading screen draws has to be ready now; the rest compiles while it knits.
  const warm = (ids: number[]) => {
    const w = new THREE.Scene(); for (const i of ids) { const g = p.geo.clone(); g.clearGroups(); g.setDrawRange(0, 0); const o = new THREE.Mesh(g, mats[i]); o.frustumCulled = false; w.add(o); }
    return renderer.compileAsync(w, cam);
  };
  await warm([Prog.Cloth, Prog.Stitch, Prog.Text]); void warm([Prog.Puffer, Prog.Scene, Prog.Sprite, Prog.Photo]).then(() => art).then(() => wipes.compile(renderer, cam)).catch((e) => console.warn('ui shaders', e));
  return api;
};
