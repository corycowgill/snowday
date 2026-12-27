/** Tiling detail textures baked once on the CPU. Shared by every snow surface. */
import * as THREE from 'three';

const N = 512;

/** xorshift, so bakes are identical from run to run */
function rng(seed: number) {
  let s = seed | 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
}

/** Periodic value noise with quintic interpolation, added into `out`. fx/fy = lattice cells per tile. */
function addNoise(out: Float32Array, fx: number, fy: number, amp: number, r: () => number, ridge = false) {
  const lat = new Float32Array(fx * fy);
  for (let i = 0; i < lat.length; i++) lat[i] = r() * 2 - 1;
  const xi = new Int32Array(N), xj = new Int32Array(N), xt = new Float32Array(N);
  for (let x = 0; x < N; x++) {
    const f = (x / N) * fx, a = Math.floor(f), t = f - a;
    xi[x] = a % fx; xj[x] = (a + 1) % fx; xt[x] = t * t * t * (t * (t * 6 - 15) + 10);
  }
  for (let y = 0; y < N; y++) {
    const f = (y / N) * fy, a = Math.floor(f), t0 = f - a, t = t0 * t0 * t0 * (t0 * (t0 * 6 - 15) + 10);
    const ra = (a % fy) * fx, rb = ((a + 1) % fy) * fx;
    for (let x = 0; x < N; x++) {
      const p = lat[ra + xi[x]], q = lat[ra + xj[x]], u = lat[rb + xi[x]], v = lat[rb + xj[x]];
      const top = p + (q - p) * xt[x], bot = u + (v - u) * xt[x];
      let n = top + (bot - top) * t;
      if (ridge) n = 1 - Math.abs(n) * 2;
      out[y * N + x] += n * amp;
    }
  }
}

/** Clumped crystals: rounded bumps of random size scattered on a torus, max-blended. */
function addClumps(out: Float32Array, count: number, r0: number, r1: number, amp: number, r: () => number) {
  const h = new Float32Array(N * N);
  for (let i = 0; i < count; i++) {
    const cx = r() * N, cy = r() * N, rad = r0 + (r1 - r0) * r() ** 2, a = 0.5 + 0.5 * r(), e = 0.7 + 0.6 * r();
    const R = Math.ceil(rad * 1.4);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const x = Math.floor(cx) + dx, y = Math.floor(cy) + dy;
      const d = Math.hypot((x - cx) * e, (y - cy) / e) / rad;
      if (d >= 1) continue;
      const k = ((y % N + N) % N) * N + ((x % N + N) % N), v = a * Math.sqrt(1 - d * d);
      if (v > h[k]) h[k] = v;
    }
  }
  for (let i = 0; i < h.length; i++) out[i] += h[i] * amp;
}

function normals(h: Float32Array, strength: number, nx: Float32Array, ny: Float32Array) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const l = h[y * N + ((x + N - 1) & (N - 1))], rr = h[y * N + ((x + 1) & (N - 1))];
    const u = h[((y + N - 1) & (N - 1)) * N + x], d = h[((y + 1) & (N - 1)) * N + x];
    let a = (l - rr) * strength, b = (u - d) * strength;
    const s = 1 / Math.sqrt(1 + a * a + b * b); a *= s; b *= s;
    nx[y * N + x] = a; ny[y * N + x] = b;
  }
}
const u8 = (v: number) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));
function normalise(h: Float32Array) {
  let lo = 1e9, hi = -1e9;
  for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < h.length; i++) h[i] = ((h[i] - lo) / (hi - lo)) * 2 - 1;
}
function tex(data: Uint8Array): THREE.DataTexture {
  const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export interface DetailTextures {
  /** RG grain normal, B grain height, A soft-lump height */
  grain: THREE.DataTexture;
  /** RG soft-lump normal, B wind-ripple height, A fbm (cloud-like) */
  soft: THREE.DataTexture;
}
let cached: DetailTextures | null = null;

export function detailTextures(): DetailTextures {
  if (cached) return cached;
  const r = rng(90210), L = N * N;
  const grain = new Float32Array(L), soft = new Float32Array(L), wind = new Float32Array(L), fbm = new Float32Array(L);
  addNoise(grain, 11, 11, 0.5, r); addNoise(grain, 29, 29, 0.42, r); addNoise(grain, 71, 71, 0.34, r); addNoise(grain, 160, 160, 0.22, r);
  addClumps(grain, 5200, 2.5, 9, 0.55, r);
  addNoise(soft, 5, 5, 1, r); addNoise(soft, 11, 11, 0.55, r); addNoise(soft, 23, 23, 0.3, r); addNoise(soft, 47, 47, 0.13, r);
  addNoise(wind, 3, 9, 0.7, r); addNoise(wind, 5, 22, 0.6, r, true); addNoise(wind, 9, 41, 0.28, r, true); addNoise(wind, 21, 80, 0.12, r);
  for (let o = 0, a = 1; o < 7; o++, a *= 0.52) addNoise(fbm, 4 << o, 4 << o, a, r);
  normalise(grain); normalise(soft); normalise(wind); normalise(fbm);
  const ax = new Float32Array(L), ay = new Float32Array(L), bx = new Float32Array(L), by = new Float32Array(L);
  normals(grain, 5.5, ax, ay); normals(soft, 15, bx, by);
  const a = new Uint8Array(L * 4), b = new Uint8Array(L * 4);
  for (let i = 0; i < L; i++) {
    a[i * 4] = u8(ax[i]); a[i * 4 + 1] = u8(ay[i]); a[i * 4 + 2] = u8(grain[i]); a[i * 4 + 3] = u8(soft[i]);
    b[i * 4] = u8(bx[i]); b[i * 4 + 1] = u8(by[i]); b[i * 4 + 2] = u8(wind[i]); b[i * 4 + 3] = u8(fbm[i]);
  }
  cached = { grain: tex(a), soft: tex(b) };
  return cached;
}

/** Matted winter turf seen from above: RGB albedo (sRGB), A height. Drawn blade by blade, wrapping at the edges. */
export function turfTexture(): THREE.CanvasTexture {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true })!, r = rng(4242);
  g.fillStyle = '#3a2b20'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `hsla(${22 + r() * 16},${28 + r() * 18}%,${10 + r() * 14}%,.35)`;
    const x = r() * S, y = r() * S, R = 8 + r() * 46, sq = 0.5 + r() * 0.5, rot = r() * 3;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.beginPath(); g.ellipse(x + ox, y + oy, R, R * sq, rot, 0, 7); g.fill(); }
  }
  g.lineCap = 'round';
  const blades = 15000;
  for (let i = 0; i < blades; i++) {
    const k = i / blades, x = r() * S, y = r() * S, ang = r() * 6.283, len = 14 + r() * 34, bend = (r() - 0.5) * 26;
    const straw = r() < 0.4 + 0.15 * k;
    const light = 13 + k * 24 + r() * 9;
    g.strokeStyle = straw ? `hsl(${38 + r() * 12},${34 + r() * 20}%,${light + 9}%)` : `hsl(${68 + r() * 34},${24 + r() * 22}%,${light}%)`;
    g.lineWidth = 1.4 + r() * 2;
    const ex = Math.cos(ang) * len, ey = Math.sin(ang) * len, mx = ex / 2 - Math.sin(ang) * bend, my = ey / 2 + Math.cos(ang) * bend;
    for (const ox of x < 50 ? [0, S] : x > S - 50 ? [-S, 0] : [0]) for (const oy of y < 50 ? [0, S] : y > S - 50 ? [-S, 0] : [0]) {
      g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + mx, y + oy + my, x + ox + ex, y + oy + ey); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
