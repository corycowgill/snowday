/** Heightmap maths shared by rolling, packing and melting. Invariant: solid-angle mean of s^3 = 1, so radius carries the volume. */
import { sampleSurface, SURF_H, SURF_N, SURF_W, texelDir } from '../core/ballSurface';
import type { V3 } from '../core/contracts';
import { clamp, dot, len, noise2, norm, unrot, v3 } from './math';
import type { SimBall } from './types';

export const DX = new Float32Array(SURF_N), DY = new Float32Array(SURF_N), DZ = new Float32Array(SURF_N), WT = new Float32Array(SURF_N);
/** fixed per-texel graininess, so melting and patting never look machined */
export const GRAIN = new Float32Array(SURF_N);
{
  const o = v3(); let s = 0;
  for (let y = 0; y < SURF_H; y++) for (let x = 0; x < SURF_W; x++) {
    const i = y * SURF_W + x; texelDir(x, y, o); DX[i] = o.x; DY[i] = o.y; DZ[i] = o.z; s += WT[i] = Math.sin(((y + 0.5) / SURF_H) * Math.PI);
    GRAIN[i] = 0.6 * noise2(o.x * 4 + 20, o.y * 4 + o.z * 3 + 20, 5) + 0.4 * noise2(o.z * 9 + 40, o.x * 9 - o.y * 7 + 40, 6);
  }
  for (let i = 0; i < SURF_N; i++) WT[i] /= s;
}
export const volume = (r: number) => 4.18879 * r * r * r;

const HOP = Array.from({ length: SURF_H }, (_, y) => Math.max(1, Math.min(SURF_W / 4, Math.round(1 / Math.sin(((y + 0.5) / SURF_H) * Math.PI)))));
const tmp = new Float32Array(SURF_N);
/** Water rounds things off: relax toward the neighbours, with even spacing over the poles so no star forms there. */
export function polish(b: SimBall, k: number) {
  const s = b.surface; tmp.set(s);
  for (let y = 0; y < SURF_H; y++) {
    const h = HOP[y], row = y * SURF_W;
    for (let x = 0; x < SURF_W; x++) {
      const far = (x + SURF_W / 2) % SURF_W, up = y > 0 ? tmp[row - SURF_W + x] : tmp[far], dn = y < SURF_H - 1 ? tmp[row + SURF_W + x] : tmp[row + far];
      s[row + x] += k * ((up + dn + tmp[row + ((x + h) % SURF_W)] + tmp[row + ((x - h + SURF_W) % SURF_W)]) / 4 - tmp[row + x]);
    }
  }
}

/** Restore the invariant after an edit; refreshes roundness, centre of mass and extents. mass is untouched. */
export function settle(b: SimBall) {
  const s = b.surface; let v = 0;
  for (let i = 0; i < SURF_N; i++) { let q = s[i]; if (!(q > 0.25)) q = s[i] = 0.25; v += WT[i] * q * q * q; }
  const k = Math.cbrt(v), ik = 1 / k; b.radius *= k;
  let m1 = 0, m2 = 0, cx = 0, cy = 0, cz = 0, mx = 0;
  for (let i = 0; i < SURF_N; i++) {
    const q = (s[i] *= ik), w = WT[i], q2 = q * q, q4 = w * q2 * q2;
    m1 += w * q; m2 += w * q2; cx += q4 * DX[i]; cy += q4 * DY[i]; cz += q4 * DZ[i]; if (q > mx) mx = q;
  }
  const sd = Math.sqrt(Math.max(0, m2 - m1 * m1)), R = 0.75 * b.radius;
  b.roundness = clamp(1 - Math.max(0, sd - 0.015) * 4.2);
  b.com.x = cx * R; b.com.y = cy * R; b.com.z = cz * R; b.sMax = mx;
  b.density = b.mass / volume(b.radius); b.surfaceVersion++;
}

/** Add snow around a local direction. focus 0 = even coat, 1 = all on the patch. */
export function addSnow(b: SimBall, d: V3, kg: number, wet: number, rho: number, focus: number, cosEdge = 0.55) {
  const s = b.surface, dV = kg / rho, iw = 1 / (1 - cosEdge); let g = 0;
  for (let i = 0; i < SURF_N; i++) { const c = (DX[i] * d.x + DY[i] * d.y + DZ[i] * d.z - cosEdge) * iw; if (c > 0) g += WT[i] * c * lim(s[i]); }
  const base = dV / (12.566 * b.radius ** 3), a = base * (1 - focus), p = (base * focus) / Math.max(g, 1e-4);
  for (let i = 0; i < SURF_N; i++) {
    const c = (DX[i] * d.x + DY[i] * d.y + DZ[i] * d.z - cosEdge) * iw, q = s[i];
    s[i] = q + (a * (0.7 + 0.6 * GRAIN[i]) + (c > 0 ? p * c * lim(q) * (0.75 + 0.5 * GRAIN[i]) : 0)) / (q * q);
  }
  b.wetness = (b.wetness * b.mass + wet * kg) / (b.mass + kg); b.mass += kg;
  settle(b);
}
/** ridges stop growing once they stand proud: the ball's own weight presses them flat */
const lim = (q: number) => clamp((1.3 - q) / 0.3, 0.04, 1);

/** Surface radius (m) in a WORLD direction. */
const _l = v3();
export function radiusAt(b: SimBall, d: V3): number { unrot(b.quat, d, _l); return b.radius * sampleSurface(b.surface, _l.x, _l.y, _l.z); }

/** Local-frame outward normal of the heightmap. */
export function surfaceNormal(b: SimBall, d: V3): V3 {
  const a = Math.abs(d.y) < 0.9 ? v3(-d.z, 0, d.x) : v3(0, d.z, -d.y); norm(a);
  const c = v3(d.y * a.z - d.z * a.y, d.z * a.x - d.x * a.z, d.x * a.y - d.y * a.x), e = 0.07;
  const at = (t: V3, k: number) => { const p = norm(v3(d.x + t.x * k, d.y + t.y * k, d.z + t.z * k)); return sampleSurface(b.surface, p.x, p.y, p.z); };
  const s = at(d, 0), ga = (at(a, e) - at(a, -e)) / (2 * e * s), gc = (at(c, e) - at(c, -e)) / (2 * e * s);
  return norm(v3(d.x - a.x * ga - c.x * gc, d.y - a.y * ga - c.y * gc, d.z - a.z * ga - c.z * gc));
}

/** Mean surface scale near a local direction and how flat it is there (0 sphere .. 1 plane). lean = which side is lower (local). */
export function patch(b: SimBall, d: V3, out: { s: number; flat: number; low: V3 }) {
  const a = Math.abs(d.y) < 0.9 ? v3(-d.z, 0, d.x) : v3(0, d.z, -d.y); norm(a);
  const cx = d.y * a.z - d.z * a.y, cy = d.z * a.x - d.x * a.z, cz = d.x * a.y - d.y * a.x;
  let c = sampleSurface(b.surface, d.x, d.y, d.z), ring = 0; out.low.x = out.low.y = out.low.z = 0;
  for (const [th, inner] of RINGS) for (let k = 0; k < 6; k++) {
    const p = k * 1.0472, u = Math.cos(p) * th, v = Math.sin(p) * th, l = 1 / Math.hypot(1, th);
    const tx = a.x * u + cx * v, ty = a.y * u + cy * v, tz = a.z * u + cz * v;
    const q = sampleSurface(b.surface, (d.x + tx) * l, (d.y + ty) * l, (d.z + tz) * l);
    if (inner) c += q; else { ring += q; out.low.x -= tx * q; out.low.y -= ty * q; out.low.z -= tz * q; }
  }
  c /= 7; ring /= 6; out.s = c;
  out.low.x /= 3 * 0.5; out.low.y /= 3 * 0.5; out.low.z /= 3 * 0.5;
  out.flat = clamp((ring / c - 1 - 0.005) / 0.085); // a plane gives 1/cos(atan .5) = 1.118 at the outer ring
}
const RINGS: [number, boolean][] = [[0.18, true], [0.5, false]];

/** Cut everything above a world-up plane at height h (m) over the ball centre. */
export function clipTop(b: SimBall, up: V3, h: number) {
  const s = b.surface, k = h / b.radius;
  for (let i = 0; i < SURF_N; i++) { const c = DX[i] * up.x + DY[i] * up.y + DZ[i] * up.z; if (c > 0.2 && s[i] * c > k) s[i] = k / c; }
}
/** Push a dent in: used by pats and impacts. amount is relative to radius. */
export function dent(b: SimBall, d: V3, amount: number, cosEdge: number, level: number) {
  const s = b.surface, iw = 1 / (1 - cosEdge);
  for (let i = 0; i < SURF_N; i++) {
    let c = (DX[i] * d.x + DY[i] * d.y + DZ[i] * d.z - cosEdge) * iw;
    if (c > 0) { c = c * (2 - c); s[i] += c * (level * (0.985 + 0.02 * GRAIN[i] - s[i]) - amount); }
  }
}
export const localDir = (b: SimBall, world: V3) => { const d = v3(world.x - b.pos.x, world.y - b.pos.y, world.z - b.pos.z); if (len(d) < 1e-5 || !Number.isFinite(dot(d, d))) d.y = 1, d.x = d.z = 0; return norm(unrot(b.quat, d, d)); };
