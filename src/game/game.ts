import type * as THREE from 'three';
import type { AudioApi, Bus, GamePhase, KidView, RenderApi, SnowView, UIAction, UIApi, V3, WorldView } from '../core/contracts';
import { DAYS, dayStateAt, type DayState } from '../core/day';
import { groundHeight } from '../core/terrain';
import { CameraRig } from './camera';
import { bagOrder, Decorator } from './decorator';
import { buildDemo, decorateDemo, spawn, type DemoKind, type SimPlus } from './demo';
import { Hud } from './hud';
import { Input } from './input';
import { Hints, Narrator } from './narrator';
import { Pickups } from './pickups';
import { Player } from './player';
import { Quality } from './quality';
import { Rumble } from './rumble';
import { Sequences } from './sequences';
import { loadSave, writeSave } from './storage';
import { Tutorial } from './tutorial';
import { clamp, set3, v3, wrapPi } from './util';

export interface Modules { sim: SimPlus; render: RenderApi; world: WorldView; snow: SnowView & { setRamp?: (from: V3 | null, to: V3 | null) => void }; kid: KidView; ui: UIApi; audio: AudioApi; bus: Bus }
const freshStats = () => ({ pats: 0, packs: 0, scoops: 0, flattens: 0, placed: 0, picked: 0, ramps: 0, crate: false });
const MENU: GamePhase[] = ['boot', 'title', 'daySelect', 'paused', 'results'];

export class Game {
  readonly sim: SimPlus; readonly render: RenderApi; readonly world: WorldView; readonly snow: Modules['snow']; readonly kid: KidView; readonly ui: UIApi; readonly audio: AudioApi; readonly bus: Bus;
  readonly save = loadSave();
  phase: GamePhase = 'boot'; day: DayState = dayStateAt(DAYS[0], 9.6); dayIndex = 0;
  readonly input: Input; readonly rig: CameraRig; readonly narrator: Narrator; readonly hints: Hints; readonly player: Player; readonly pickups: Pickups;
  private readonly rumble: Rumble;
  readonly decorator: Decorator; readonly seq: Sequences; readonly tutorial: Tutorial; readonly hud: Hud; readonly quality: Quality;
  bag = new Map<string, number>(); bagList: { id: string; count: number }[] = [];
  stats = freshStats(); photoHold = 0; photoTex: THREE.Texture | null = null;
  width = 1; height = 1; titleSpot = v3(0, 0, -3); timeScale = 1;
  private before: GamePhase = 'build'; private busy = false; private overUI = false; private off: (() => void)[] = []; private saveT = 0; private tallest = 0;

  constructor(m: Modules, readonly canvas: HTMLCanvasElement) {
    this.sim = m.sim; this.render = m.render; this.world = m.world; this.snow = m.snow; this.kid = m.kid; this.ui = m.ui; this.audio = m.audio; this.bus = m.bus;
    this.input = new Input(canvas); this.rig = new CameraRig(m.render.camera); this.narrator = new Narrator(m.bus); this.hints = new Hints(this.narrator);
    this.player = new Player(this); this.pickups = new Pickups(this); this.decorator = new Decorator(this); this.seq = new Sequences(this);
    this.tutorial = new Tutorial(this, (skipped) => { this.save.tutorialDone = true; this.persist(); if (skipped) this.narrator.say('skip', 0); });
    this.hud = new Hud(this); this.quality = new Quality(m.render, () => this.save.settings.quality); this.rumble = new Rumble(m.bus, this.input, () => this.save.settings.shake);
    this.dayIndex = clamp(Math.floor(this.save.lastDay), 0, DAYS.length - 1);
    m.ui.onAction = (a) => this.action(a);
    m.ui.onCue = (c) => { const { type, ...e } = c; this.bus.emit(type, e as never); };
    this.input.touchAt = (x, y) => m.ui.touchAt(x, y);
    this.input.onGesture = () => this.audio.unlock();
    this.input.onLost = () => { if (this.phase === 'build' || this.phase === 'decorate') this.pause(); };
    this.wire(); this.applySettings();
    this.rig.skip = (id) => id === this.player.held;
  }
  persist() { writeSave(this.save); }
  private applySettings() {
    const s = this.save.settings;
    this.input.sensitivity = s.sensitivity; this.input.invertY = s.invertY; this.rig.shakeOn = s.shake; this.quality.set();
  }
  private wire() {
    const b = this.bus, live = () => this.phase === 'build' || this.phase === 'decorate';
    const on: Bus['on'] = (k, f) => { const o = b.on(k, f); this.off.push(o); return o; };
    on('footstep', (e) => { if (e.surface === 'snow') this.render.stampFootprint(e.pos.x, e.pos.z, this.sim.player.yaw, e.foot, e.depth); });
    on('stacked', (e) => {
      this.rig.punch(2.5); this.rig.shake(0.12); if (!live()) return;
      const n = e.index + 1;
      if (this.narrator.milestone(n === 2 ? 'two' : n === 3 ? 'three' : 'four') && n >= 3) this.player.go('cheer');
    });
    on('ballGrew', (e) => { if (!live()) return; if (e.radius > 0.52) this.narrator.milestone('huge'); else if (e.radius > 0.34) this.narrator.milestone('big'); });
    on('ballBroke', (e) => { if (live()) { this.narrator.say(e.reason === 'crush' ? 'crush' : 'crumble', 4); this.rig.shake(clamp(e.radius)); } });
    on('collapse', (e) => {
      this.rig.shake(clamp(0.35 + e.mass / 200)); if (!live()) return;
      this.narrator.say('collapse', 3);
      if (this.phase === 'decorate') this.leaveDecorate();
      if (!this.player.busy) this.player.go('sad');
    });
    on('impact', (e) => { const p = this.sim.player.pos; if (e.strength > 0.3) this.rig.shake(0.3 * e.strength * clamp(1 - Math.hypot(e.pos.x - p.x, e.pos.z - p.z) / 8)); });
    on('decorFell', () => { if (live()) this.narrator.say('fell', 12); });
  }

  // ── inventory
  bagCount() { let n = 0; for (const c of this.bag.values()) n += c; return n; }
  bagKinds() { return this.bagList.length; }
  refreshBag() { this.bagList = bagOrder(this.bag); }
  /** in the bag plus on (or fallen off) the snowman */
  owned(def: string) { let n = this.bag.get(def) ?? 0; for (const d of this.sim.decor.values()) if (d.def === def) n++; return n; }

  // ── which snowman counts
  mainStack(): number | null {
    let best: number | null = null, score = 0;
    for (const s of this.sim.stacks.values()) {
      const c = s.balls.length * 1000 + s.mass; if (this.player.held !== null && s.balls.length === 1 && s.balls[0] === this.player.held) continue;
      if (c > score) { score = c; best = s.id; }
    }
    return best;
  }
  canPhoto() { const id = this.mainStack(), s = id === null ? undefined : this.sim.stacks.get(id); return !!s && (s.balls.length > 1 || s.mass > 12); }

  // ── phases
  setPhase(to: GamePhase) {
    if (to === this.phase) return;
    const from = this.phase; this.phase = to; this.photoHold = 0;
    this.input.context = to === 'decorate' ? 'decorate' : to === 'build' || to === 'intro' ? 'build' : 'menu';
    if (to === 'build' || to === 'intro') this.input.lock(); else this.input.unlock();
    this.input.cursor(to === 'photo' || to === 'survival' || to === 'intro' ? 'none' : 'default');
    this.input.flush(); this.bus.emit('phase', { from, to });
  }
  private async go(kind: Parameters<UIApi['transition']>[0], cb: () => void) {
    if (this.busy) return;
    this.busy = true; let ran = false;
    try { await this.ui.transition(kind, () => { ran = true; cb(); }); } catch (e) { console.error(e); if (!ran) cb(); } finally { this.busy = false; }
  }
  private action(a: UIAction) {
    if (a.type === 'settings') { Object.assign(this.save.settings, a.patch); this.applySettings(); this.saveT = 0.6; return; }
    if (this.busy) return;
    const p = this.phase;
    switch (a.type) {
      case 'start': if (p === 'title') this.setPhase('daySelect'); break;
      case 'back': if (p === 'daySelect') this.setPhase('title'); else if (p === 'results') void this.go('zipper', () => this.toTitle()); break;
      case 'pickDay': if (p === 'daySelect') void this.go('zipper', () => this.startDay(a.index)); break;
      case 'resume': if (p === 'paused') this.setPhase(this.before); break;
      case 'restart': if (p === 'paused' || p === 'results') void this.go('snowball', () => this.startDay(this.dayIndex)); break;
      case 'nextDay': if (p === 'results') void this.go('zipper', () => this.startDay((this.dayIndex + 1) % DAYS.length)); break;
      case 'quit': if (p === 'paused' || p === 'results') void this.go('zipper', () => this.toTitle()); break;
      case 'bagSelect': if (p === 'decorate') this.decorator.index = clamp(a.index, 0, this.bagList.length - 1); break;
      case 'closeBag': if (p === 'decorate') this.leaveDecorate(); break;
      case 'finish': if (p === 'build' || p === 'decorate' || p === 'paused') this.toPhoto(); break;
    }
  }
  private clean(full: boolean) {
    this.decorator.leave(); this.player.reset(); this.bag.clear(); this.refreshBag(); this.stats = freshStats(); this.tallest = 0;
    this.narrator.reset(); this.hints.reset(); this.hud.resetScore(); this.seq.results = null; this.snow.setGhost(null, 0); this.snow.highlight(null);
    this.render.setFocus(8, 0); this.pickups.reset(full);
  }
  toTitle() {
    this.photoTex?.dispose(); this.photoTex = null;
    const c = DAYS[0]; this.day = dayStateAt(c, 9.6); this.sim.reset(c); this.clean(false); this.tutorial.start(false);
    const s = this.titleSpot; s.y = groundHeight(s.x, s.z);
    try {
      this.sim.teleportPlayer(s.x + 3, s.z + 1, 0);
      const id = buildDemo(this.sim, this.day, 'good', s.x, s.z); if (id >= 0) decorateDemo(this.sim, id, 0.12);
    } catch (e) { console.warn('[dev] title snowman failed', e); }
    this.sim.teleportPlayer(s.x + 1.05, s.z + 0.35, 0); this.seq.t = 0; this.setPhase('title'); this.rig.cut(0);
  }
  startDay(i: number, phase: 'intro' | 'build' = 'intro') {
    this.dayIndex = clamp(i, 0, DAYS.length - 1); this.save.lastDay = this.dayIndex; this.persist();
    const c = DAYS[this.dayIndex];
    this.photoTex?.dispose(); this.photoTex = null;
    this.day = dayStateAt(c, c.startHour); this.sim.reset(c); this.clean(true); this.sim.teleportPlayer(0, 1.5, Math.PI);
    this.player.frame.yaw = Math.PI; this.rig.yaw = Math.PI; this.rig.pitch = 0.24; this.seq.t = 0; this.tutorial.start(!this.save.tutorialDone);
    this.setPhase(phase); this.rig.cut(0);
  }
  pause() { if (this.busy || (this.phase !== 'build' && this.phase !== 'decorate')) return; this.before = this.phase; this.setPhase('paused'); }
  private leaveDecorate() { this.decorator.leave(); this.player.go('free'); this.rig.cut(0.6); this.render.setFocus(8, 0); this.setPhase('build'); }
  private openBag() {
    const { sim } = this, p = sim.player.pos;
    if (this.bagCount() === 0) { this.pickups.reveal = 7; this.narrator.say('emptyBag', 4); return; }
    let best = -1, d = 3.2;
    for (const s of sim.stacks.values()) {
      const b = sim.balls.get(s.balls[0]); if (!b) continue;
      const q = Math.hypot(b.pos.x - p.x, b.pos.z - p.z) - b.radius - s.balls.length * 0.4; if (q < d) { d = q; best = s.id; }
    }
    if (best < 0) { this.pickups.reveal = 7; this.narrator.say(sim.balls.size ? 'revealed' : 'noStack', 4); return; }
    this.player.release(); this.refreshBag();
    if (this.decorator.enter(best)) this.setPhase('decorate'); else this.player.go('free');
  }
  toPhoto() {
    if (this.busy) return;
    if (this.phase === 'decorate') this.decorator.leave();
    this.player.release(); this.player.preview = null; this.snow.setGhost(null, 0); this.snow.highlight(null);
    const id = this.mainStack();
    if (id === null || !this.seq.beginPhoto(id)) {
      if (this.day.hour < this.day.config.endHour) { this.narrator.say('noPhoto', 2); if (this.phase !== 'build') this.setPhase('build'); return; }
      this.narrator.show(['Day over', 'And not a snowman in sight. Next time.', 'warn']); void this.go('snowball', () => this.toTitle()); return;
    }
    this.tutorial.active = false; this.setPhase('photo');
  }

  // ── the frame. Order: input, UI, game, sim, views, camera, render, audio, HUD model.
  frame(raw: number) {
    this.quality.sample(raw);
    const dt = Math.min(raw, 0.05), { input, sim } = this;
    input.poll(dt, this.width, this.height);
    if (this.phase === 'paused' && input.padMenu()) this.action({ type: 'resume' });
    else if (this.phase === 'build' && !this.busy && input.take('pause')) { this.pause(); input.ui.back = false; }
    else if (this.phase === 'decorate') { if (input.padMenu() || input.take('pause')) this.pause(); if (input.take('back') || input.take('bag')) { input.ui.back = false; this.leaveDecorate(); } }
    if (this.busy) input.ui.pressed = input.ui.ok = input.ui.back = false;
    this.overUI = this.ui.update(dt, this.hud.m, input.ui);
    if (this.overUI) input.mute('primary');
    if (input.device === 'touch' && this.height > this.width && this.width < 500) this.pause(); // held upright: the UI asks for a turn
    if (this.saveT > 0 && (this.saveT -= dt) <= 0) this.persist();

    if (this.phase !== 'paused') {
      const g = dt * this.timeScale;
      this.tick(g);
      sim.step(g, this.day);
      this.narrator.update(g);
      if (this.phase === 'build' || this.phase === 'decorate') { const f = this.player.frame, p = sim.player; set3(f.pos, p.pos.x, p.pos.y, p.pos.z); } // no one-frame lag behind the ball
      this.kid.update(g, this.player.frame);
      this.pickups.update(g, sim.player.pos);
      this.world.update(g, this.day, sim.player.pos);
      this.rig.update(g, sim);
      // hide the kid only when the lens is practically inside them
      const c = this.rig.cam.position, k = sim.player.pos;
      this.kid.root.visible = !(this.phase === 'build' && Math.hypot(c.x - k.x, (c.y - k.y - 0.75) * 0.6, c.z - k.z) < 0.5);
      this.snow.update(g, sim, this.day);
      this.render.update(g, this.day, sim.field, sim.player.pos);
    }
    this.sound(dt);
    this.hud.build(dt);
    this.render.render(dt, this.overlay);
  }
  private overlay = (r: THREE.WebGLRenderer) => this.ui.render(r);

  private tick(dt: number) {
    switch (this.phase) {
      case 'title': case 'daySelect': this.seq.titleCam(dt); break;
      case 'intro': if (this.seq.introCam(dt) || (this.seq.t > 0.5 && this.input.move.y !== 0)) { this.setPhase('build'); this.rig.cut(0.6); } break;
      case 'build': this.build(dt); break;
      case 'decorate':
        this.player.update(dt);
        if (!this.decorator.update(dt, this.overUI)) { this.leaveDecorate(); break; }
        this.clock(dt * 0.45); this.photoKey(dt); break;
      case 'photo': if (this.seq.photo(dt)) { this.seq.beginSurvival(); this.setPhase('survival'); } break;
      case 'survival':
        if (this.seq.survival(dt) && !this.busy) { this.seq.finish(); void this.go('snowball', () => { this.seq.t = 0; this.setPhase('results'); this.bus.emit('resultsShown', { stars: this.seq.results?.stars ?? 0 }); }); }
        dayStateAt(this.day.config, this.seq.hour, this.day); break;
      case 'results': this.seq.resultsCam(dt); break;
    }
  }
  private build(dt: number) {
    const { input, player, sim, rig } = this, aiming = player.state === 'carry' && !!player.near;
    if (!this.busy) {
      if (input.take('bag') && player.state !== 'ramp') { this.openBag(); if (this.phase !== 'build') return; }
      this.photoKey(dt); if (this.phase !== 'build') return;
    }
    const v = sim.player.vel, sp = Math.hypot(v.x, v.z), pad = input.device !== 'keyboard'; // no hand free for the camera while pushing, so it follows
    rig.steer(input.look.x, input.look.y, dt, pad && sp > 0.5 && Math.abs(input.move.x) < 0.9 && input.move.y > -0.2 ? Math.atan2(v.x, v.z) : null, aiming ? 0.42 : null, aiming ? 0.35 : 1);
    player.update(dt);
    const b = player.heldBall, near = player.near, T = player.targets;
    // carrying up to the snowman frames it fully; working on it or standing by it leans that way
    const tall = T.stack === null || player.busy ? null : sim.stacks.get(T.stack) ?? null, ramp = player.state === 'ramp' ? sim.stacks.get(player.ramp.stack) ?? null : null;
    const s = near ?? ramp ?? (tall && tall.balls.length > 1 ? tall : null), base = s && sim.balls.get(s.balls[0]), st = player.state;
    const hands = st === 'pat' || st === 'pack' || st === 'shave' || st === 'flatten' || st === 'lift' || st === 'carry' || st === 'place';
    rig.follow(sim.player.pos, v, b ? { pos: b.pos, radius: b.radius, carried: player.state !== 'roll' } : null,
      base && s ? { x: base.pos.x, z: base.pos.z, y0: base.pos.y - base.radius, top: base.pos.y - base.radius + s.height } : null,
      near ? 1 : ramp ? 0.7 : 0.5, st === 'roll' ? 0 : 0.2, this.swing(base && s ? base.pos : hands && T.ball !== null ? sim.balls.get(T.ball)?.pos ?? null : null, ramp ? 0.65 : near || hands ? 0.5 : 0.38, st === 'roll'), dt);
    this.snow.setGhost(player.preview, b?.radius ?? 0);
    this.snow.highlight(player.state === 'free' ? player.targets.ball : null);
    this.snow.setRamp?.(player.state === 'ramp' ? player.ramp.from : null, player.state === 'ramp' ? player.ramp.to : null);
    this.rumble.update(dt, player, sp);
    this.tutorial.update(dt); this.clock(dt * this.tutorial.clockScale); this.watch(dt);
  }
  private swingSide = 1;
  /** Extra camera yaw that keeps the kid from standing between us and the work. Nothing when the view is already past them. */
  private swing(at: V3 | null, want: number, rolling: boolean) {
    if (!at) return rolling ? 0.12 : 0;
    const p = this.sim.player.pos, off = wrapPi(this.rig.yaw - Math.atan2(at.x - p.x, at.z - p.z));
    if (Math.abs(off) > 0.15) this.swingSide = Math.sign(off);
    return Math.abs(off) >= want ? 0 : this.swingSide * want - off;
  }
  private watch(dt: number) {
    const { sim, player } = this; let load = 0;
    for (const s of sim.stacks.values()) { for (const j of s.joints) load = Math.max(load, j.load); if (s.balls.length > 1) this.tallest = Math.max(this.tallest, s.height); }
    if (this.tallest > 2) this.narrator.milestone('giant'); else if (this.tallest > 1.35) this.narrator.milestone('tall');
    const w = this.hints.update(dt, { maxLoad: load, thaw: this.day.thaw, progress: this.day.progress, rolling: player.state === 'roll' ? player.heldBall : null });
    if (w) this.bus.emit('thawWarning', { level: w });
    this.refreshBag();
  }
  private clock(dt: number) {
    const c = this.day.config;
    if (this.phase !== 'build' && this.phase !== 'decorate') return;
    dayStateAt(c, Math.min(c.endHour, this.day.hour + (dt * (c.endHour - c.startHour)) / c.durationSec), this.day);
    if (this.day.hour >= c.endHour) this.toPhoto();
  }
  private photoKey(dt: number) {
    const { input } = this;
    if (!input.down('photo')) { this.photoHold = Math.max(0, this.photoHold - dt * 3); return; }
    if (!this.canPhoto()) { input.mute('photo'); this.narrator.say('noPhoto', 3); return; }
    this.photoHold = Math.min(1, this.photoHold + dt / 0.9);
    if (this.photoHold >= 1) { input.mute('photo'); this.toPhoto(); }
  }
  private snd: Parameters<AudioApi['update']>[1] = { day: this.day, phase: 'boot', listener: v3(), rolling: null, effort: 0, stability: 1, settings: this.save.settings };
  private rolling = { speed: 0, mass: 0, wetness: 0 };
  private sound(dt: number) {
    const s = this.snd, p = this.player, b = p.state === 'roll' || p.state === 'ramp' ? p.heldBall : null, v = this.sim.player.vel, id = this.mainStack();
    s.day = this.day; s.phase = this.phase; s.settings = this.save.settings; s.effort = MENU.includes(this.phase) ? 0 : p.effort;
    const c = this.rig.cam.position; set3(s.listener, c.x, c.y, c.z); s.listenerYaw = Math.atan2(this.rig.forward.x, this.rig.forward.z);
    if (b && this.phase === 'build') { this.rolling.speed = Math.hypot(v.x, v.z); this.rolling.mass = b.mass; this.rolling.wetness = b.wetness; s.rolling = this.rolling; } else s.rolling = null;
    s.stability = id === null ? 1 : this.sim.stacks.get(id)?.stability ?? 1;
    this.audio.update(dt, s);
  }
  resize(w: number, h: number, dpr: number) {
    this.width = Math.max(1, w); this.height = Math.max(1, h); const d = Math.min(2, dpr);
    this.render.resize(this.width, this.height, d); this.ui.resize(this.width, this.height, d);
  }

  // ── testing
  debug() {
    const g = this;
    return {
      get sim() { return g.sim; }, get state() { return g.phase; }, get player() { return g.player; }, get model() { return g.hud.m; }, get day() { return g.day; }, get stats() { return { ...g.stats, ...g.quality.stats(), info: { ...g.render.renderer.info.render }, memory: { ...g.render.renderer.info.memory } }; },
      game: g,
      spawn: (x: number, z: number, r: number) => spawn(g.sim, x, z, r, { packing: 0.7, roundness: 0.95, wetness: 0.035, density: 380 })?.id,
      setHour(h: number) { dayStateAt(g.day.config, h, g.day); },
      buildDemo(kind: DemoKind = 'good', x?: number, z?: number) {
        const p = g.sim.player.pos; return buildDemo(g.sim, g.day, kind, x ?? p.x + Math.sin(g.rig.yaw) * 1.7, z ?? p.z + Math.cos(g.rig.yaw) * 1.7);
      },
      decorateDemo(items?: number) { const id = g.mainStack(); return id === null ? 0 : decorateDemo(g.sim, id, g.rig.yaw + Math.PI, items); },
      gotoPhase(to: GamePhase, dayIndex = g.dayIndex) {
        if (to === 'title') g.toTitle();
        else if (to === 'intro' || to === 'build') { if (to === 'build' && (g.phase === 'paused' || g.phase === 'decorate')) g.setPhase('build'); else g.startDay(dayIndex, to); }
        else if (to === 'decorate') { for (const d of ['carrot', 'coal', 'button', 'tophat', 'stick', 'scarf', 'pebble']) g.bag.set(d, 4); g.openBag(); }
        else if (to === 'photo') g.toPhoto();
        else if (to === 'survival') { if (g.phase !== 'photo') g.toPhoto(); g.seq.t = 99; }
        else g.setPhase(to);
      },
    };
  }
  dispose() { this.rumble.dispose(); this.off.forEach((f) => f()); this.input.dispose(); this.pickups.reset(false); this.photoTex?.dispose(); this.sim.dispose(); }
}
