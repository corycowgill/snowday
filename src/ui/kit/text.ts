/**
 * Troika parses the fonts, builds the SDF atlases and hands over metrics once.
 * After that, layout is synchronous here, so every string can share one batched draw.
 */
import * as THREE from 'three';
import { configureTextBuilder, getTextRenderInfo } from 'troika-three-text';

export type FontId = 'num' | 'body' | 'bold';
const BASE = import.meta.env.BASE_URL;
const FILES: Record<FontId, { url: string; size: number }> = {
  num: { url: `${BASE}fonts/Chango-Regular.woff`, size: 128 },
  body: { url: `${BASE}fonts/Grandstander-Bold.woff`, size: 64 },
  bold: { url: `${BASE}fonts/Grandstander-ExtraBold.woff`, size: 64 },
};
const ASCII = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join('');
const EXTRA = '°×·–—’‘“”…•−½éñ';
const CHARS = ASCII + EXTRA;
const KERNED = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz.,’!?';

export interface Glyph { atlas: number; x0: number; y0: number; x1: number; y1: number; adv: number }
export interface Font { id: FontId; glyphs: Map<number, Glyph>; kern: Map<number, number>; space: number; cap: number; big: number }
interface Info { sdfTexture: THREE.Texture; glyphBounds: Float32Array; glyphAtlasIndices: Float32Array; caretPositions: Float32Array; topBaseline: number }

export const fonts = {} as Record<FontId, Font>;
export const atlas: { small: THREE.Texture | null; big: THREE.Texture | null } = { small: null, big: null };

const ask = (font: string, text: string, sdfGlyphSize: number) => new Promise<Info>((ok, no) => {
  // letterSpacing etc. stay at defaults; fontSize 1 keeps everything in em
  getTextRenderInfo({ font, text, sdfGlyphSize, fontSize: 1, includeCaretPositions: true, lineHeight: 1.2, anchorX: 0, anchorY: 0 },
    (i, e) => (i ? ok(i as Info) : no(e ?? new Error(`font failed: ${font}`))));
});

async function loadFont(id: FontId): Promise<Font> {
  const { url, size } = FILES[id], lines = [...CHARS, 'n n'];
  const info = await ask(url, lines.join('\n'), size), c = info.caretPositions;
  const f: Font = { id, glyphs: new Map(), kern: new Map(), space: 0, cap: 0, big: size === 128 ? 1 : 0 };
  const base = await ask(url, 'H', size), h = base.glyphBounds;
  // Baseline of line i: recover it from 'H', whose foot sits on the baseline.
  const hi = CHARS.indexOf('H'), y0 = info.glyphBounds[hi * 4 + 1] - (h[1] - baselineOf(base)), lineH = 1.2;
  const first = y0 + hi * lineH;
  for (let i = 0, ch = 0; i < CHARS.length; i++, ch += 2) {
    const left = c[ch * 4], by = first - i * lineH, b = info.glyphBounds;
    f.glyphs.set(CHARS.charCodeAt(i), {
      atlas: info.glyphAtlasIndices[i], x0: b[i * 4] - left, x1: b[i * 4 + 2] - left, y0: b[i * 4 + 1] - by, y1: b[i * 4 + 3] - by,
      adv: c[ch * 4 + 1] - left,
    });
  }
  // 'H' stands on the baseline and its SDF margin is even all round, so top + bottom = cap height
  const H = f.glyphs.get(72)!; f.cap = H.y1 + H.y0;
  const s = CHARS.length * 2 + 1;
  f.space = c[s * 4 + 1] - c[s * 4];
  if (id !== 'num') {
    let t = '';
    for (const a of KERNED) for (const b of KERNED) t += a + b + '\n';
    const k = (await ask(url, t, size)).caretPositions;
    for (let i = 0; i < t.length; i += 3) {
      const a = t.charCodeAt(i), d = k[(i + 1) * 4] - k[i * 4] - f.glyphs.get(a)!.adv;
      if (Math.abs(d) > 0.004) f.kern.set(a * 65536 + t.charCodeAt(i + 1), d);
    }
  }
  if (size === 128) atlas.big = info.sdfTexture; else atlas.small = info.sdfTexture;
  return f;
}
/** topBaseline is the baseline of the first line in the block. */
const baselineOf = (i: Info) => i.topBaseline;

export async function loadFonts() {
  // Every glyph we use is in the files; an empty local base stops troika from ever asking a CDN.
  configureTextBuilder({ unicodeFontsURL: new URL(`${BASE}fonts/none`, location.href).href, sdfExponent: 9 });
  await Promise.all((Object.keys(FILES) as FontId[]).map(async (id) => { fonts[id] = await loadFont(id); }));
}

/** A laid-out string. set() only does work when the text changes. */
export class Label {
  text = '\u0000'; n = 0; width = 0; lines = 1;
  g: Glyph[] = []; x: number[] = []; line: number[] = []; lineW: number[] = [];
  font!: Font;
  constructor(public fontId: FontId, text = '', public wrap = 0, public tracking = 0, public maxLines = 9) { this.set(text); }
  /** wrap is in em, 0 = single line */
  set(text: string, wrap = this.wrap): this {
    if (text === this.text && wrap === this.wrap && this.font === fonts[this.fontId]) return this;
    this.text = text; this.wrap = wrap; this.font = fonts[this.fontId];
    const f = this.font; if (!f) return this;
    let n = 0, x = 0, line = 0, prev = 0, wordStart = 0, wordX = 0, lastEnd = 0;
    this.lineW.length = 0;
    for (let i = 0; i < text.length; i++) {
      let c = text.charCodeAt(i);
      if (c === 39) c = 0x2019;
      if (c === 10) { this.lineW[line++] = lastEnd; x = 0; prev = 0; wordStart = n; wordX = 0; lastEnd = 0; continue; }
      if (c === 32) { x += f.space + this.tracking; prev = 0; wordStart = n; wordX = x; continue; }
      const g = f.glyphs.get(c) ?? f.glyphs.get(63)!;
      x += f.kern.get(prev * 65536 + c) ?? 0;
      this.g[n] = g; this.x[n] = x; this.line[n] = line; n++;
      x += g.adv + this.tracking; prev = c;
      if (wrap && x > wrap && wordX > 0 && line < this.maxLines - 1) {
        // move the current word down
        let w = 0;
        for (let j = 0; j < wordStart; j++) if (this.line[j] === line) w = Math.max(w, this.x[j] + this.g[j].adv);
        this.lineW[line++] = w;
        for (let j = wordStart; j < n; j++) { this.x[j] -= wordX; this.line[j] = line; }
        x -= wordX; wordX = 0;
      }
      lastEnd = x - this.tracking;
    }
    this.lineW[line] = lastEnd; this.lines = line + 1; this.n = n;
    this.width = 0; for (let i = 0; i <= line; i++) this.width = Math.max(this.width, this.lineW[i]);
    return this;
  }
}
/** Label for a number: formats only when the rounded value moves. */
export class NumLabel extends Label {
  private last = NaN;
  constructor(font: FontId, private fmt: (v: number) => string, private step = 1) { super(font, ''); }
  num(v: number) { const r = Math.round(v / this.step); if (r !== this.last) { this.last = r; this.set(this.fmt(r * this.step)); } return this; }
}
