/**
 * Painter: draws every widget as quads into one data texture, in painter's order.
 * Consecutive quads that share a program become one draw call. Nothing here allocates per frame.
 *
 * Quad = 8 RGBA32F texels
 *  0 centre.xy scale.xy | 1 sin cos half.xy | 2 colA alpha | 3 colB type | 4 p0..3 | 5 p4..7 | 6 clip | 7 colC pad
 */
import * as THREE from 'three';
import type { RGB } from './theme';
import { C } from './theme';
import type { Label } from './text';

export const enum Prog { Cloth = 0, Stitch = 1, Text = 2, Sprite = 3, Scene = 4, Photo = 5, Puffer = 6 }
export const enum Shape { Round = 0, Scallop = 1, Ribbon = 2, Drop = 3, Tag = 4 }
const MAXQ = 2048, F = 32, TEX_W = 256, MAX_GROUPS = 160;

export interface PufferStyle { col: RGB; pipe: RGB; stitch: RGB; r: number; pitch: number; quilt: 0 | 1 | 2; pipeW: number; puff: number; shadow: number; gloss: number }
export interface PatchStyle { col: RGB; edge: RGB; stitch: RGB; r: number; shape: Shape; edgeW: number; angle: number; shadow: number; sheen: number }
export interface FlatStyle { col: RGB; edge: RGB; stitch: RGB; r: number; shape: Shape; inset: number; shadow: number }
export interface TextStyle { col: RGB; mode: 0 | 1 | 2; out: RGB; outW: number; shadow: number }

export class Painter {
  readonly data = new Float32Array(MAXQ * F);
  readonly tex: THREE.DataTexture;
  readonly geo = new THREE.BufferGeometry();
  n = 0; groups = 0; stats = { quads: 0, draws: 0 };
  private kinds = new Int32Array(MAX_GROUPS); private starts = new Int32Array(MAX_GROUPS);
  private pool: { start: number; count: number; materialIndex: number }[] = [];
  // transform stack: x y sin cos sx sy alpha
  private st = new Float64Array(7 * 32); private sp = 0;
  private clip = [-1e5, -1e5, 1e5, 1e5];
  px = 1;

  constructor() {
    this.tex = new THREE.DataTexture(this.data, TEX_W, (MAXQ * 8) / TEX_W, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    const id = new Float32Array(MAXQ * 4), ix = new Uint16Array(MAXQ * 6);
    for (let i = 0; i < MAXQ * 4; i++) id[i] = i;
    for (let q = 0; q < MAXQ; q++) ix.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3], q * 6);
    this.geo.setAttribute('aId', new THREE.BufferAttribute(id, 1)); this.geo.setIndex(new THREE.BufferAttribute(ix, 1));
    for (let i = 0; i < MAX_GROUPS; i++) this.pool.push({ start: 0, count: 0, materialIndex: 0 });
  }
  begin() { this.n = 0; this.groups = 0; this.sp = 0; this.st.set([0, 0, 0, 1, 1, 1, 1]); this.noClip(); }
  end() {
    const g = this.geo.groups; g.length = 0;
    for (let i = 0; i < this.groups; i++) {
      const p = this.pool[i], e = i + 1 < this.groups ? this.starts[i + 1] : this.n;
      p.start = this.starts[i] * 6; p.count = (e - this.starts[i]) * 6; p.materialIndex = this.kinds[i]; g.push(p);
    }
    this.stats.quads = this.n; this.stats.draws = this.groups; this.tex.needsUpdate = this.n > 0;
  }

  push(x: number, y: number, rot = 0, sx = 1, sy = sx, alpha = 1) {
    const s = this.st, a = this.sp * 7, b = a + 7; if (this.sp >= 30) return; this.sp++;
    const lx = x * s[a + 4], ly = y * s[a + 5], sn = Math.sin(rot), cs = Math.cos(rot);
    s[b] = s[a] + s[a + 3] * lx - s[a + 2] * ly; s[b + 1] = s[a + 1] + s[a + 2] * lx + s[a + 3] * ly;
    s[b + 2] = s[a + 2] * cs + s[a + 3] * sn; s[b + 3] = s[a + 3] * cs - s[a + 2] * sn;
    s[b + 4] = s[a + 4] * sx; s[b + 5] = s[a + 5] * sy; s[b + 6] = s[a + 6] * alpha;
  }
  pop() { if (this.sp > 0) this.sp--; }
  /** screen position of a local point */
  toScreen(x: number, y: number, o: { x: number; y: number }) {
    const s = this.st, a = this.sp * 7, lx = x * s[a + 4], ly = y * s[a + 5];
    o.x = s[a] + s[a + 3] * lx - s[a + 2] * ly; o.y = s[a + 1] + s[a + 2] * lx + s[a + 3] * ly; return o;
  }
  get scale() { return this.st[this.sp * 7 + 4]; }
  get alpha() { return this.st[this.sp * 7 + 6]; }
  /** clip rect in local coordinates (rotation ignored) */
  setClip(x0: number, y0: number, x1: number, y1: number) {
    const s = this.st, a = this.sp * 7, c = this.clip;
    c[0] = s[a] + x0 * s[a + 4]; c[1] = s[a + 1] + y0 * s[a + 5]; c[2] = s[a] + x1 * s[a + 4]; c[3] = s[a + 1] + y1 * s[a + 5];
  }
  noClip() { this.clip[0] = this.clip[1] = -1e5; this.clip[2] = this.clip[3] = 1e5; }

  /** Raw quad; returns the float offset so callers can fill p0..p7 (o+16 .. o+23). */
  quad(prog: Prog, type: number, x: number, y: number, hw: number, hh: number, a: RGB, b: RGB, c: RGB, pad: number, alpha = 1): number {
    if (this.n >= MAXQ) return 0;
    if (this.groups === 0 || this.kinds[this.groups - 1] !== prog) {
      if (this.groups >= MAX_GROUPS) return 0;
      this.kinds[this.groups] = prog; this.starts[this.groups++] = this.n;
    }
    const d = this.data, o = this.n++ * F, s = this.st, t = this.sp * 7, lx = x * s[t + 4], ly = y * s[t + 5], k = this.clip;
    d[o] = s[t] + s[t + 3] * lx - s[t + 2] * ly; d[o + 1] = s[t + 1] + s[t + 2] * lx + s[t + 3] * ly; d[o + 2] = s[t + 4]; d[o + 3] = s[t + 5];
    d[o + 4] = s[t + 2]; d[o + 5] = s[t + 3]; d[o + 6] = hw; d[o + 7] = hh;
    d[o + 8] = a[0]; d[o + 9] = a[1]; d[o + 10] = a[2]; d[o + 11] = s[t + 6] * alpha;
    d[o + 12] = b[0]; d[o + 13] = b[1]; d[o + 14] = b[2]; d[o + 15] = type;
    d[o + 24] = k[0]; d[o + 25] = k[1]; d[o + 26] = k[2]; d[o + 27] = k[3];
    d[o + 28] = c[0]; d[o + 29] = c[1]; d[o + 30] = c[2]; d[o + 31] = pad;
    return o;
  }
  private p8(o: number, a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) {
    const q = this.data; q[o + 16] = a; q[o + 17] = b; q[o + 18] = c; q[o + 19] = d; q[o + 20] = e; q[o + 21] = f; q[o + 22] = g; q[o + 23] = h;
  }

  // ── cloth
  puffer(x: number, y: number, w: number, h: number, s: PufferStyle, seed = 0, alpha = 1, r = s.r) {
    this.p8(this.quad(Prog.Puffer, 0, x, y, w / 2, h / 2, s.col, s.pipe, s.stitch, 34, alpha), r, s.pitch, s.quilt, s.pipeW, s.puff, s.shadow, seed, s.gloss);
  }
  patch(x: number, y: number, w: number, h: number, s: PatchStyle, seed = 0, col = s.col, edge = s.edge, wet = 0) {
    this.p8(this.quad(Prog.Stitch, 0, x, y, w / 2, h / 2, col, edge, s.stitch, 30), s.r, s.shape, s.edgeW, s.angle, s.sheen, s.shadow, seed, wet);
  }
  felt(x: number, y: number, w: number, h: number, s: FlatStyle, seed = 0, alpha = 1, col = s.col) {
    this.p8(this.quad(Prog.Cloth, 1, x, y, w / 2, h / 2, col, s.edge, s.stitch, 26, alpha), s.r, s.shape, s.inset, 0, 0, s.shadow, seed, 0);
  }
  /** woven ribbon; shape Ribbon gives swallowtail ends */
  tape(x: number, y: number, w: number, h: number, s: FlatStyle, seed = 0, alpha = 1, col = s.col, edge = s.edge) {
    this.p8(this.quad(Prog.Cloth, 2, x, y, w / 2, h / 2, col, edge, s.stitch, 26, alpha), s.r, s.shape, s.inset, 0, 0, s.shadow, seed, 0);
  }
  /** enamel / moulded key cap. press 0..1, prog 0..1 runs a thread round the rim */
  cap(x: number, y: number, w: number, h: number, r: number, top: RGB, skirt: RGB, press: number, prog: number, glow: RGB = C.marigold) {
    this.p8(this.quad(Prog.Stitch, 1, x, y, w / 2, h / 2, top, skirt, glow, 22), r, press, prog, 0, 0, 0.42, 0, 0);
  }
  /** wool ring gauge */
  ring(x: number, y: number, rad: number, thick: number, prog: number, col: RGB, track: RGB, shadow = 0.4) {
    this.p8(this.quad(Prog.Stitch, 2, x, y, rad, rad, col, track, col, 20), rad, thick, prog, 0, 0, shadow, 0, 0);
  }
  /** soft blob, used for shadows, glows and scrims */
  soft(x: number, y: number, w: number, h: number, r: number, blur: number, col: RGB, alpha: number) {
    this.p8(this.quad(Prog.Cloth, 3, x, y, w / 2, h / 2, col, col, col, blur, alpha), r, blur, 0, 0, 0, 0, 0, 0);
  }
  /** thread bar: satin-stitched progress strip */
  bar(x: number, y: number, w: number, h: number, prog: number, col: RGB, track: RGB) {
    this.p8(this.quad(Prog.Stitch, 3, x, y, w / 2, h / 2, col, track, col, 8), h / 2, prog, 0, 0, 0, 0.3, 0, 0);
  }
  knit(x: number, y: number, w: number, h: number, stitch: number, col: RGB, motif: RGB, motif2: RGB, pattern: number, prog: number, r = 0, shade = 1) {
    this.p8(this.quad(Prog.Cloth, 4, x, y, w / 2, h / 2, col, motif, motif2, 30), r, stitch, pattern, prog, shade, r > 0 ? 0.4 : 0, 0, 0);
  }
  /** single running-stitch line between two points */
  stitchLine(x0: number, y0: number, x1: number, y1: number, col: RGB, width = 3.2, dash = 12, alpha = 1) {
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy);
    this.push((x0 + x1) / 2, (y0 + y1) / 2, Math.atan2(dy, dx));
    this.p8(this.quad(Prog.Stitch, 4, 0, 0, l / 2, width, col, col, col, 6, alpha), dash, width, 0, 0, 0, 0, 0, 0);
    this.pop();
  }
  /** zip pull: metal bail with an enamel tab hanging from (x,y) */
  pull(x: number, y: number, len: number, col: RGB, swing: number, metal: RGB = C.steel) {
    this.push(x, y, swing);
    this.p8(this.quad(Prog.Stitch, 5, 0, len / 2, len * 0.24, len / 2, col, metal, col, 16), len, 0, 0, 0, 0, 0.4, 0, 0);
    this.pop();
  }
  // ── free-form illustrated quads
  scene(type: number, x: number, y: number, w: number, h: number, a: RGB, b: RGB, c: RGB, p0 = 0, p1 = 0, p2 = 0, p3 = 0, p4 = 0, p5 = 0, p6 = 0, p7 = 0, pad = 24, alpha = 1) {
    this.p8(this.quad(Prog.Scene, type, x, y, w / 2, h / 2, a, b, c, pad, alpha), p0, p1, p2, p3, p4, p5, p6, p7);
  }
  /** atlas cell (0 = embroidered icons, 1 = decor renders). tint white = as drawn */
  sprite(cell: number, x: number, y: number, size: number, sheet = 0, tint: RGB = C.white, shadow = 0.35, alpha = 1, grey = 0) {
    this.p8(this.quad(Prog.Sprite, sheet, x, y, size / 2, size / 2, tint, C.plumDeep, C.white, 0, alpha), cell % 8, Math.floor(cell / 8), shadow, grey, 1, 1, 0, 0);
  }
  /** sprite spanning cw x ch cells */
  spriteWide(col: number, row: number, cw: number, ch: number, x: number, y: number, w: number, h: number, sheet = 0, alpha = 1, shadow = 0, radius = 0, grey = 0) {
    this.p8(this.quad(Prog.Sprite, sheet, x, y, w / 2, h / 2, C.white, C.plumDeep, C.white, 0, alpha), col, row, shadow, grey, cw, ch, radius, 0);
  }

  /** framed picture; aspect = texture w/h, glint -1..2 sweeps a reflection */
  photo(x: number, y: number, w: number, h: number, aspect: number, glint: number, alpha = 1) {
    this.p8(this.quad(Prog.Photo, 0, x, y, w / 2, h / 2, C.white, C.white, C.white, 0, alpha), 6, aspect, glint, 0, 0, 0, 0, 0);
  }
  // ── text. y = centre of the capitals of the first line
  text(l: Label, x: number, y: number, size: number, s: TextStyle, align: 0 | 0.5 | 1 = 0, alpha = 1, col = s.col, lineH = 1.18) {
    if (!l.font) l.set(l.text); if (!l.font) return;
    const f = l.font, base = y + (f.cap * size) / 2, sh = s.shadow;
    if (sh > 0) this.glyphs(l, x, base + size * 0.045 + 1, size, align, C.plumDeep, 0, s.outW, alpha * sh, lineH, size * 0.05);
    if (s.outW > 0) this.glyphs(l, x, base, size, align, s.out, 0, s.outW, alpha, lineH, 0);
    this.glyphs(l, x, base, size, align, col, s.mode, 0, alpha, lineH, 0);
  }
  private glyphs(l: Label, x: number, base: number, size: number, align: number, col: RGB, mode: number, grow: number, alpha: number, lineH: number, soft: number) {
    const f = l.font, pad = grow + soft;
    for (let i = 0; i < l.n; i++) {
      const g = l.g[i], ln = l.line[i], ox = x + (l.x[i] - l.lineW[ln] * align) * size, oy = base + ln * lineH * size;
      const hw = ((g.x1 - g.x0) * size) / 2, hh = ((g.y1 - g.y0) * size) / 2;
      const cx = ox + ((g.x0 + g.x1) / 2) * size, cy = oy - ((g.y0 + g.y1) / 2) * size;
      this.p8(this.quad(Prog.Text, mode, cx, cy, hw, hh, col, col, col, pad, alpha), g.atlas, f.big, grow, soft, cx, cy - base, size, 0);
    }
  }
  /** width of a label in units */
  static w(l: Label, size: number) { return l.width * size; }
}
