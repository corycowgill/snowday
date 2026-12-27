import type { GamePhase } from '../core/contracts';
import { arrangeBar, LAYERS, type Ev, type Layer, type Style } from './arrange';
import { INST, pickNote, type Bank, type InstName } from './bank';
import { clamp01, Glide, isLive, lerp, type Mixer } from './mixer';
import { BUILD_FORM, chordAt, SONG, SURVIVAL_FORM, TITLE_FORM, type Chord, type Part } from './score';
import type { MusicHooks, Sting } from './sfx';

type Levels = Record<Layer, number>;
const L = (bass: number, kit: number, comp: number, pad: number, lead: number, spark: number, urgent: number): Levels => ({ bass, kit, comp, pad, lead, spark, urgent });
/** per-instrument trim (the samples are loudness matched) and reverb send per layer */
const TRIM: Record<InstName, number> = {
  clarinet: 0.62, accordion: 0.36, kalimba: 0.5, glock: 0.34, bass: 0.8, horn: 0.4, pizz: 0.6, stacc: 0.34, kick: 0.75, tap: 0.62, swirl: 0.46,
  snap: 0.68, clap: 0.55, shaker: 0.38, tick_hi: 0.4, tick_lo: 0.4, sleigh: 0.4, tom: 0.8, swell: 0.4,
};
const SEND = L(0.05, 0.14, 0.24, 0.3, 0.3, 0.45, 0.14), PAN = L(0, 0.1, -0.48, 0.36, 0.04, 0.55, -0.3);
const LOOKAHEAD = 1.0, NOTES = 110;

interface Strip { gain: GainNode; src: AudioBufferSourceNode | null; end: number; deck: number }
interface Deck { out: Glide; send: Glide; layers: Record<Layer, GainNode>; faders: Record<Layer, Glide> }
interface Song { style: Style; form: Part[]; deck: number; part: number; bar: number; events: Ev[]; i: number; barStart: number; spb: number; barEnd: number }
export interface MusicState { phase: GamePhase; progress: number; thaw: number; danger: number }

/** A look-ahead sequencer playing the score on sampled instruments, with one fader per layer and two decks to cross-fade songs. */
export class Music implements MusicHooks {
  private strips: Strip[] = []; private decks: Deck[] = [];
  private song: Song | null = null; private deck = 0;
  private want: 'none' | 'title' | 'build' | 'survival' | 'results' = 'none';
  private state: MusicState = { phase: 'boot', progress: 0, thaw: 0, danger: 0 };
  private urgency = 0; private lastSet = 0; private chord: Chord = chordAt(SONG.A, 0, 0);
  private resultsAt = -1; private stars = -1; private resultsStyle = 2;
  private lastHit = new Map<InstName, number>();
  private direct: GainNode;
  /** a survival collapse was heard; decides the results music only if nobody tells us the stars */
  fellDown = false;
  dropped = 0;

  constructor(private ctx: BaseAudioContext, private bank: Bank, private mix: Mixer, private rnd: () => number) {
    const gain = (v: number) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    for (let d = 0; d < 2; d++) {
      const out = gain(0), send = gain(0), layers = {} as Record<Layer, GainNode>, faders = {} as Record<Layer, Glide>;
      out.connect(mix.music); send.connect(mix.musicVerb);
      for (const l of LAYERS) {
        const g = gain(0), s = gain(SEND[l]), p = ctx.createStereoPanner();
        p.pan.value = PAN[l];
        g.connect(p).connect(out); p.connect(s).connect(send);
        layers[l] = g; faders[l] = new Glide(ctx, g.gain, 0);
      }
      this.decks.push({ out: new Glide(ctx, out.gain, 0), send: new Glide(ctx, send.gain, 0), layers, faders });
    }
    this.direct = gain(0.8);
    this.direct.connect(mix.music); this.direct.connect(gain(0.35)).connect(mix.musicVerb);
    for (let i = 0; i < NOTES; i++) this.strips.push({ gain: gain(0), src: null, end: -1, deck: -1 });
  }

  // ───────────────── state
  set(s: MusicState) {
    this.state = s;
    const p = s.phase, now = this.ctx.currentTime;
    const target = clamp01(clamp01((s.thaw - 0.5) * 2) * 0.8 + Math.max(0, s.progress - 0.82) * 1.6 + s.danger * 0.35);
    this.urgency += (target - this.urgency) * (1 - Math.exp(-(now - this.lastSet) / 2.5));
    this.lastSet = now;
    if (p !== 'paused') {
      const want = p === 'boot' ? 'none' : p === 'title' || p === 'daySelect' ? 'title' : p === 'survival' ? 'survival' : p === 'results' ? 'results' : 'build';
      if (want !== this.want) this.change(want);
      this.fade();
    }
    this.pump();
  }

  private change(want: typeof this.want) {
    const now = this.ctx.currentTime, was = this.want;
    this.want = want;
    if (this.song) {
      const d = this.decks[this.song.deck], tau = want === 'results' ? 0.12 : 0.35;
      d.out.to(0, tau); d.send.to(0, tau); this.song = null;
    }
    this.resultsAt = -1;
    if (want === 'title') this.begin('title', TITLE_FORM, now + (was === 'none' ? 0.1 : 0.9));
    else if (want === 'build') { this.urgency = 0; this.begin('build', BUILD_FORM, now + 0.9); }
    else if (want === 'survival') { this.one('swell', -1, now, 0.75); this.begin('survival', SURVIVAL_FORM, now + 1.75); }
    else if (want === 'results') this.resultsAt = now + 0.45;                // a beat of grace for resultsShown
  }

  private begin(style: Style, form: Part[], at: number) {
    const now = this.ctx.currentTime;
    this.deck ^= 1;
    for (const s of this.strips) if (s.deck === this.deck && s.src && s.end > now) { s.src.stop(now); s.end = now; }
    const d = this.decks[this.deck];
    const v = style === 'title' ? 1.4 : style === 'survival' ? 0.8 : 1;                                   // the calm arrangement has fewer players
    d.out.to(v, 0.02); d.send.to(v, 0.02);
    this.song = { style, form, deck: this.deck, part: 0, bar: -1, events: [], i: 0, barStart: at, spb: 0.5, barEnd: at };
  }

  private levels(): Levels {
    const { phase, progress, danger } = this.state, u = this.urgency, style = this.song?.style;
    if (this.want === 'results') return this.resultsStyle >= 2 ? L(0.9, 0.85, 0.9, 0.7, 1, 1, 0) : L(0.7, 0.35, 0.8, 0.8, 0.8, 0.6, 0);
    if (style === 'title') return phase === 'daySelect' ? L(0.9, 1, 1, 0.6, 0.45, 0.7, 0) : L(0.8, 0.75, 0.9, 0.9, 1, 0.9, 0);
    if (style === 'survival') return L(1, 1, 1, 0.8, 1, 0.9, clamp01(0.45 + 0.4 * Math.max(0, progress - 1) + 0.6 * danger));
    const awake = clamp01(progress * 6);                                      // the morning wakes up
    if (phase === 'intro') return L(0.45, 0.12, 1, 0.8, 0.75, 0.9, 0);
    if (phase === 'photo') return L(0, 0, 0.7, 0.9, 0, 0.8, 0);
    if (phase === 'decorate') return L(0.75, 0.5, 1.35, 0.85, 1.2, 1.5, 0.3 * u);
    return L(0.95, lerp(0.6, 1, Math.max(awake, u)), 1, lerp(0.55, 0.85, awake), 0.95, lerp(0.9, 0.7, u), u);
  }

  private fade() {
    if (!this.song) return;
    const lv = this.levels(), f = this.decks[this.song.deck].faders;
    for (const l of LAYERS) f[l].to(lv[l], this.state.phase === 'photo' ? 0.1 : 0.55);
  }

  private tempo(style: Style): number {
    if (this.want === 'results') return this.resultsStyle >= 2 ? 104 : 84;
    return style === 'title' ? 90 : style === 'survival' ? 132 + 8 * clamp01(this.state.progress - 1) : 104 + 20 * this.urgency;
  }

  // ───────────────── clock
  /** Safe to call at any time; schedules everything due within LOOKAHEAD seconds. */
  pump() {
    const now = this.ctx.currentTime;
    if (this.resultsAt > 0 && now >= this.resultsAt - 0.03) this.startResults();
    const s = this.song;
    if (!s) return;
    if (s.barEnd < now - 0.2) { s.barEnd = now + 0.1; s.i = s.events.length; }         // the page stalled: carry on from here
    for (;;) {
      for (; s.i < s.events.length; s.i++) {
        const e = s.events[s.i], t = this.timeOf(s, e.beat);
        if (t > now + LOOKAHEAD) return;
        if (t > now - 0.04) this.note(e, s, Math.max(now, t));
      }
      if (s.barEnd > now + LOOKAHEAD) return;
      this.nextBar(s);
    }
  }

  private nextBar(s: Song) {
    if (++s.bar > 7) { s.bar = 0; s.part = (s.part + 1) % s.form.length; }
    s.spb = 60 / this.tempo(s.style); s.barStart = s.barEnd; s.barEnd = s.barStart + 4 * s.spb;
    const sec = SONG[s.form[s.part].name], after = SONG[s.form[(s.part + 1) % s.form.length].name];
    this.chord = chordAt(sec, s.bar, 0);
    s.events = arrangeBar(s.style, s.form[s.part], s.bar, s.bar < 7 ? chordAt(sec, s.bar + 1, 0) : chordAt(after, 0, 0), this.state.phase === 'decorate', this.rnd);
    s.events.sort((a, b) => a.beat - b.beat);
    s.i = 0;
  }

  /** Swung eighths; survival is straight, and the swing tightens as the tempo rises. */
  private timeOf(s: Song, beat: number): number {
    const sw = s.style === 'survival' ? 0.5 : s.style === 'title' ? 0.62 : lerp(0.61, 0.54, this.urgency), b = Math.floor(beat), f = beat - b;
    return s.barStart + (b + (f < 0.5 ? f * 2 * sw : sw + (f - 0.5) * 2 * (1 - sw))) * s.spb;
  }

  private note(e: Ev, s: Song, t: number) {
    const loose = e.layer === 'bass' || e.layer === 'kit' || e.layer === 'urgent' ? 0.003 : 0.009;
    this.strike(e.inst, e.midi, t + this.rnd() * loose, e.vel * (0.93 + 0.14 * this.rnd()), e.len * s.spb, this.decks[s.deck].layers[e.layer], s.deck);
  }

  private strike(inst: InstName, midi: number, t: number, vel: number, len: number, to: AudioNode, deck: number) {
    const now = this.ctx.currentTime, strip = this.strips.find((x) => x.end < now);
    if (!strip) { this.dropped++; return; }
    let clip = INST[inst][0], rate = 0.98 + 0.04 * this.rnd();
    if (midi >= 0) ({ clip, rate } = pickNote(inst, midi));
    else {
      const all = INST[inst], k = ((this.lastHit.get(inst) ?? 0) + 1 + (all.length > 2 && this.rnd() < 0.3 ? 1 : 0)) % all.length;
      this.lastHit.set(inst, k); clip = all[k];
    }
    const src = this.ctx.createBufferSource(), g = strip.gain.gain, rel = inst === 'accordion' ? 0.09 : inst === 'bass' ? 0.035 : 0.05;
    src.buffer = this.bank.music; src.playbackRate.value = rate;
    g.cancelScheduledValues(0); g.setValueAtTime(vel * TRIM[inst], now);
    let end = t + clip.d / rate;
    if (len > 0 && t + len + rel * 7 < end) { g.setTargetAtTime(0, t + len, rel); end = t + len + rel * 7; }
    strip.gain.disconnect(); strip.gain.connect(to);
    src.connect(strip.gain); src.start(t, clip.t, clip.d); src.stop(end);
    strip.src = src; strip.end = end + 0.01; strip.deck = deck;
    src.onended = () => { src.disconnect(); if (strip.src === src) strip.src = null; };
  }

  private one(inst: InstName, midi: number, t: number, vel: number, len = 0) { this.strike(inst, midi, t, vel, len, this.direct, -1); }

  // ───────────────── punctuation
  /** May arrive a little before or after the phase change reaches us. */
  results(stars: number) { this.stars = stars; }

  private startResults() {
    const now = this.ctx.currentTime, t0 = Math.max(now + 0.02, this.resultsAt), stars = this.stars >= 0 ? this.stars : this.fellDown ? 1 : 2;
    this.resultsAt = -1; this.stars = -1; this.resultsStyle = stars;
    const b = 60 / (stars >= 2 ? 112 : 92), at = (x: number) => t0 + x * b;
    const chord = (inst: InstName, x: number, notes: number[], len: number, v: number) => notes.forEach((m) => this.one(inst, m, at(x), v, len * b));
    if (stars >= 2) {
      // The hook, squared off and shouted.
      chord('horn', 0, [60, 65, 69], 0.4, 0.75); chord('horn', 0.5, [62, 65, 70], 0.4, 0.75); chord('horn', 1, [65, 69, 72], 0.9, 0.9);
      chord('horn', 2, [65, 70, 74], 0.45, 0.85); chord('horn', 2.5, [67, 72, 76], 1.3, 0.95);
      chord('horn', 4, stars === 3 ? [69, 72, 77, 81] : [65, 69, 72, 77], 3, 1);
      for (const [x, m] of [[0, 41], [1, 38], [2, 34], [2.5, 36], [4, 29]]) { this.one('bass', m, at(x), 1); this.one('kick', -1, at(x), 1); this.one('clap', -1, at(x), 0.6); }
      [3.25, 3.5, 3.75].forEach((x, i) => this.one('tom', -1, at(x), 0.6 + 0.2 * i));
      this.one('swell', -1, Math.max(now, at(4) - 1.76), 0.8);
      [77, 81, 84, 89, 93, 96, 101].forEach((m, i) => this.one('glock', m, at(4 + i * 0.25), 0.75));
      for (let i = 0; i < 6; i++) this.one('sleigh', -1, at(4 + i * 0.5), 0.8 - 0.1 * i);
    } else {
      // Same hook, hat in hand: it dips through the minor and shrugs home on a plucked "oh well".
      for (const [x, l, m] of [[0, 0.5, 72], [0.5, 0.5, 74], [1, 1.4, 77], [2.5, 0.5, 76], [3, 1.3, 73], [4.5, 2.2, 72]]) this.one('clarinet', m, at(x), 1, l * b);
      chord('accordion', 0, [57, 60, 65], 2.4, 0.6); chord('accordion', 2.5, [58, 61, 65], 1.8, 0.6); chord('accordion', 4.5, [57, 60, 65], 2.2, 0.6);
      for (const [x, m] of [[0, 41], [2.5, 34], [4.5, 36], [6, 29]]) this.one('bass', m, at(x), 0.9);
      this.one('pizz', 60, at(5.5), 1); this.one('pizz', 53, at(6), 1);
      if (stars === 1) { this.one('glock', 84, at(6.5), 0.6); this.one('glock', 89, at(7), 0.6); }
    }
    this.begin('title', TITLE_FORM, at(stars >= 2 ? 8 : 8.5));
  }

  sting(k: Sting) {
    if (this.want === 'none' || !isLive(this.ctx)) return;
    const t = this.ctx.currentTime + 0.01, p = this.chord.pad.map((m) => m + 12);       // always in the key of the moment
    if (k === 'milestone') {
      this.mix.duck(0.35, 0.8);
      [p[0], p[1], p[2], p[0] + 12, p[1] + 12].forEach((m, i) => { this.one('kalimba', m, t + i * 0.07, 1); this.one('glock', m + 12, t + i * 0.07, 0.5); });
      this.one('sleigh', -1, t + 0.28, 0.9);
    } else if (k === 'photo') [77, 84, 89].forEach((m, i) => this.one('glock', m, t + 0.35 + i * 0.03, 0.6));
    else {
      const n = k === 'warn1' ? 1 : k === 'warn2' ? 2 : 3;
      this.mix.duck(0.3 + 0.1 * n, 0.5 + 0.3 * n);
      for (let i = 0; i < n; i++) {
        const x = t + i * 0.42;
        this.one('glock', p[2] + 12, x, 0.95); this.one('glock', p[0] + 12, x + 0.19, 0.95);
        this.one('stacc', p[0] - 12, x, 1); this.one('stacc', p[0] - 12, x + 0.19, 0.8);
        if (n > 1) this.one('tom', -1, x, 0.8);
        if (n > 2) this.one('horn', p[0] - 12, x, 0.7, 0.3);
      }
    }
  }
}
