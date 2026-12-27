/** Upsamples a ball's 96x48 heightmap to a smooth texture of tangent-space-free gradient (rgb) + height (a), pole-exact. */
import * as THREE from 'three';
import { SURF_H, SURF_N, SURF_W } from '@/core/ballSurface';

const W = SURF_W * 2, H = SURF_H * 2 + 1;
const cr = (t: number) => {
  const a = t * t, b = a * t;
  return [-0.5 * b + a - 0.5 * t, 1.5 * b - 2.5 * a + 1, -1.5 * b + 2 * a + 0.5 * t, 0.5 * b - 0.5 * a];
};
const WA = cr(0.75), WB = cr(0.25), WH = cr(0.5);
const cosA = new Float32Array(W), sinA = new Float32Array(W), cosT = new Float32Array(H), sinT = new Float32Array(H);
for (let i = 0; i < W; i++) { const a = ((i + 0.5) / W - 0.5) * 2 * Math.PI; cosA[i] = Math.cos(a); sinA[i] = Math.sin(a); }
for (let j = 0; j < H; j++) { const t = (j / (H - 1)) * Math.PI; cosT[j] = Math.cos(t); sinT[j] = Math.sin(t); }
const wide = new Float32Array(W * SURF_H), full = new Float32Array(W * H);

export class SurfaceTex {
  /** iPhones cannot filter 32-bit floats; set before the first ball exists */
  static half = false;
  private half = SurfaceTex.half ? new Uint16Array(W * H * 4) : null;
  readonly tex: THREE.DataTexture;
  /** what is on screen now; eases toward the sim's surface so dents and pats animate in */
  readonly shown = new Float32Array(SURF_N).fill(1);
  private data = new Float32Array(W * H * 4);
  private version = -1; private moving = true; private first = true;
  constructor() {
    this.tex = new THREE.DataTexture(this.half ?? this.data, W, H, THREE.RGBAFormat, this.half ? THREE.HalfFloatType : THREE.FloatType);
    this.tex.wrapS = THREE.RepeatWrapping; this.tex.wrapT = THREE.ClampToEdgeWrapping;
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
  }
  update(src: Float32Array, version: number, dt: number) {
    if (version !== this.version) { this.version = version; this.moving = true; }
    if (!this.moving) return;
    const k = this.first ? 1 : 1 - Math.exp(-dt * 16), s = this.shown;
    let mx = 0;
    for (let i = 0; i < SURF_N; i++) { const d = src[i] - s[i]; s[i] += d * k; const a = d < 0 ? -d : d; if (a > mx) mx = a; }
    if (mx * (1 - k) < 4e-4) { s.set(src); this.moving = false; }
    this.first = false;
    this.bake();
    if (this.half) for (let i = 0; i < this.half.length; i++) this.half[i] = THREE.DataUtils.toHalfFloat(this.data[i]);
    this.tex.needsUpdate = true;
  }
  private bake() {
    const s = this.shown, d = this.data, half = W / 2;
    for (let y = 0; y < SURF_H; y++) {
      const r = y * SURF_W, o = y * W;
      for (let x = 0; x < SURF_W; x++) {
        const m2 = s[r + (x + SURF_W - 2) % SURF_W], m1 = s[r + (x + SURF_W - 1) % SURF_W], c = s[r + x];
        const p1 = s[r + (x + 1) % SURF_W], p2 = s[r + (x + 2) % SURF_W];
        wide[o + x * 2] = m2 * WA[0] + m1 * WA[1] + c * WA[2] + p1 * WA[3];
        wide[o + x * 2 + 1] = m1 * WB[0] + c * WB[1] + p1 * WB[2] + p2 * WB[3];
      }
    }
    // rows across a pole continue on the opposite meridian
    const row = (y: number, x: number) => {
      if (y < 0) { y = -1 - y; x = (x + half) % W; } else if (y >= SURF_H) { y = 2 * SURF_H - 1 - y; x = (x + half) % W; }
      return wide[y * W + x];
    };
    for (let j = 0; j < H; j++) {
      const o = j * W, y0 = (j >> 1) - 1;
      if (j & 1) full.set(wide.subarray((j >> 1) * W, (j >> 1) * W + W), o);
      else for (let x = 0; x < W; x++) full[o + x] = row(y0 - 1, x) * WH[0] + row(y0, x) * WH[1] + row(y0 + 1, x) * WH[2] + row(y0 + 2, x) * WH[3];
    }
    for (const j of [0, H - 1]) { let a = 0; for (let x = 0; x < W; x++) a += full[j * W + x]; full.fill(a / W, j * W, j * W + W); }
    const iu = W / (4 * Math.PI), iv = (H - 1) / (2 * Math.PI);
    for (let j = 1; j < H - 1; j++) {
      const o = j * W, ct = cosT[j], st = sinT[j], ist = iu / st;
      for (let x = 0; x < W; x++) {
        const i = o + x, du = (full[o + (x + 1 === W ? 0 : x + 1)] - full[o + (x === 0 ? W - 1 : x - 1)]) * ist;
        const dv = (full[i + W] - full[i - W]) * iv, q = i * 4;
        d[q] = dv * ct * cosA[x] - du * sinA[x]; d[q + 1] = -dv * st; d[q + 2] = dv * ct * sinA[x] + du * cosA[x];
        d[q + 3] = full[i];
      }
    }
    for (let e = 0; e < 2; e++) {
      const src = e ? (H - 2) * W : W, dst = e ? (H - 1) * W : 0;
      let gx = 0, gz = 0;
      for (let x = 0; x < W; x++) { gx += d[(src + x) * 4]; gz += d[(src + x) * 4 + 2]; }
      for (let x = 0; x < W; x++) { const q = (dst + x) * 4; d[q] = gx / W; d[q + 1] = 0; d[q + 2] = gz / W; d[q + 3] = full[dst]; }
    }
  }
  dispose() { this.tex.dispose(); }
}
