import type { InstName } from './bank';
import { chordAt, SONG, type Chord, type Lead, type Part, type Section } from './score';

export type Layer = 'bass' | 'kit' | 'comp' | 'pad' | 'lead' | 'spark' | 'urgent';
export const LAYERS: Layer[] = ['bass', 'kit', 'comp', 'pad', 'lead', 'spark', 'urgent'];
export type Style = 'title' | 'build' | 'survival';
/** beat is within the bar. midi -1 = unpitched. len in beats (0 = let it ring). */
export interface Ev { beat: number; layer: Layer; inst: InstName; midi: number; len: number; vel: number }

const tones = (ch: Chord) => { const p = ch.pad.map((m) => m + 12); return [p[0], p[1], p[2], p[0] + 12, p[1] + 12]; };
const COMP = [[0, 2, 1, 3, -1, 2, 1, 3], [0, -1, 2, 3, 1, -1, 3, 2], [0, 2, -1, 3, 1, 2, -1, 4], [3, -1, 1, 2, 0, 3, -1, 2]];

/** All notes of one bar. Called once per bar, so allocation here is harmless. */
export function arrangeBar(style: Style, part: Part, bar: number, next: Chord, light: boolean, rnd: () => number): Ev[] {
  const s: Section = SONG[part.name], out: Ev[] = [], last = bar === 7, inB = part.name === 'B', inC = part.name === 'C';
  const add = (beat: number, layer: Layer, inst: InstName, midi: number, len: number, vel: number) => { out.push({ beat, layer, inst, midi, len, vel }); };
  const hit = (beat: number, inst: InstName, vel: number, layer: Layer = 'kit') => add(beat, layer, inst, -1, 0, vel);
  const at = (beat: number) => chordAt(s, bar, beat);
  const split = s.chords[bar].includes(' ');

  // ── tune
  const sing = (lead: Lead, vel: number, layer: Layer) => {
    if (lead === 'none') return;
    const shift = lead === 'glock' ? 12 : lead === 'horn' || lead === 'accordion' ? -12 : 0;
    for (const [b, l, m] of s.melody) if (b >= bar * 4 && b < bar * 4 + 4) {
      const beat = b - bar * 4, accent = beat === 1 || beat === 2.5 ? 1 : 0.86;
      add(beat, layer, lead, m + shift, lead === 'glock' || lead === 'kalimba' ? 0 : l, vel * accent);
    }
  };
  // In the decorating bag the soloists step back and a music box takes the tune.
  const lead: Lead = light && part.lead !== 'none' ? 'kalimba' : part.lead;
  sing(lead, lead === 'glock' ? 0.7 : lead === 'kalimba' ? 1.05 : lead === 'horn' ? 0.8 : lead === 'accordion' ? 1.5 : 0.9, 'lead');
  if (part.double) sing(part.double, part.double === 'glock' ? 0.32 : 0.5, part.double === 'glock' ? 'spark' : 'lead');
  // Glock answers in the gaps the tune leaves at the end of every second bar.
  if (bar % 2 === 1 && part.double !== 'glock' && style !== 'survival') {
    const q = tones(at(3)).map((m) => m + 12), up = rnd() < 0.5;
    [2, 2.5, 3, 3.5].forEach((b, i) => { if (bar !== 3 || i > 0) add(b, 'spark', 'glock', q[up ? i : 3 - i], 0, 0.3 + 0.05 * i); });
  }

  if (style === 'survival') {
    const ch = at(0), hi = at(2);
    for (let i = 0; i < 8; i++) {
      const k = i < 4 ? ch : hi, b = i / 2;
      add(b, 'bass', 'bass', k.bass + (i % 4 === 3 ? 12 : 0), 0.45, i % 2 ? 0.7 : 1);
      add(b, 'comp', 'pizz', k.pad[[0, 2, 1, 2, 0, 2, 1, 2][i]] + (i === 3 || i === 7 ? 12 : 0), 0, i % 2 ? 0.7 : 0.95);
      hit(b, 'shaker', i % 2 ? 0.8 : 0.5, 'urgent'); hit(b + 0.25, 'shaker', 0.35, 'urgent');
      if (i % 2) hit(b, 'tap', 0.4);
    }
    for (const b of [0, 1.5, 3]) for (const m of at(b).pad) add(b, 'comp', 'stacc', m, 0, b === 0 ? 0.6 : 0.46);
    for (const b of [0, 0.75, 1.5, 2, 2.75, 3.5]) add(b, 'urgent', 'stacc', at(b).bass + 12, 0, 0.75);
    for (const m of ch.pad) add(0, 'pad', 'accordion', m, 3.8, 0.42);
    for (let b = 0; b < 4; b++) hit(b, 'kick', b % 2 ? 0.75 : 1);
    for (const b of [1, 3]) { hit(b, 'clap', 0.78); hit(b, 'snap', 0.5); }
    if (last) [2, 2.5, 3, 3.5].forEach((b, i) => hit(b, 'tom', 0.6 + 0.12 * i));
    return out;
  }

  // ── title and build share everything below; the layer faders do most of the differentiating
  const calm = style === 'title';
  for (const b of split ? [0, 2] : [0]) for (const m of at(b).pad) add(b, 'pad', 'accordion', m, split ? 1.9 : 3.85, 0.42);
  if (!calm && !inC && bar % 2 === 0) for (const m of at(2.5).pad.slice(0, 3)) add(2.5, 'pad', 'pizz', m, 0, 0.4);
  COMP[(bar + (inB ? 2 : 0)) % 4].forEach((k, i) => {
    if (k >= 0 && !(calm && i % 2 && bar % 2 === 0)) add(i / 2, 'comp', 'kalimba', tones(at(i / 2))[k], 0, (i % 2 ? 0.5 : 0.68) * (lead === 'kalimba' ? 0.7 : 1));
  });

  const a = at(0), h = at(2), mid = split ? h.bass : a.bass + a.fifth, step = next.bass + (next.bass > h.bass ? -1 : 1);
  const low = (b: number, m: number, l: number, v: number) => add(b, 'bass', 'bass', m, l, v);
  if (calm || inC) {
    low(0, a.bass, 1.8, 0.9); low(2, mid, 1.4, 0.75);
    if (!calm) low(3.5, step, 0.45, 0.6);
  } else if (inB) {
    low(0, a.bass, 0.95, 1); low(1, a.bass + a.third, 0.9, 0.8); low(2, mid, 0.95, 0.9); low(3, step, 0.9, 0.8);
  } else {
    low(0, a.bass, 1.3, 1); low(1.5, a.bass + 12, 0.35, 0.62); low(2, mid, 0.95, 0.9);
    low(3, split ? h.bass + h.fifth : a.bass, 0.4, 0.7); low(3.5, step, 0.45, 0.75);
  }

  hit(1, 'snap', calm ? 0.55 : 0.85); hit(3, 'snap', calm ? 0.55 : 0.9);
  hit(0, 'swirl', 0.5); hit(2, 'swirl', 0.45);
  if (!calm) {
    if (inC) { hit(0.5, 'tick_lo', 0.3); hit(1.5, 'tick_hi', 0.3); hit(2.5, 'tick_lo', 0.3); hit(2.75, 'tick_hi', 0.22); }
    else {
      hit(0, 'kick', 0.9); hit(2, 'kick', 0.7); hit(1, 'tap', 0.5); hit(3, 'tap', 0.55);
      if (bar % 2) hit(3.5, 'kick', 0.5);
    }
    for (const b of inB ? [0.5, 1.5, 2.5, 3.5] : [1.5, 3.5]) hit(b, 'tap', 0.25);
    if (last) { hit(2.5, 'tap', 0.4); hit(2.75, 'tap', 0.4); hit(3.25, 'tap', 0.5); hit(3.5, 'tom', 0.5); }
  }
  if (inB || calm) for (let b = 0; b < 4; b++) hit(b, 'sleigh', b % 2 ? 0.34 : 0.22);

  // Thaw: a clock, a shaker and nervous strings on top of the same tune.
  if (!calm) for (let i = 0; i < 8; i++) {
    const b = i / 2, k = at(b);
    hit(b, 'shaker', i % 2 ? 0.7 : 0.45, 'urgent'); hit(b + 0.25, 'shaker', 0.3, 'urgent');
    hit(b, i % 2 ? 'tick_lo' : 'tick_hi', i % 2 ? 0.3 : 0.42, 'urgent');
    add(b, 'urgent', 'stacc', k.pad[i % 4 === 3 ? 1 : i % 2 ? 2 : 0], 0, i % 4 === 0 ? 0.75 : 0.5);
  }
  return out;
}
