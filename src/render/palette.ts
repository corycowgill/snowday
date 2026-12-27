/** Light tells time: one keyed table drives sun, sky, ambient, fog and grade so they can never disagree. */
import * as THREE from 'three';
import type { DayState } from '@/core/day';

interface Key {
  h: number;
  sun: number; sunI: number;
  zenith: number; mid: number; horizon: number; glow: number; glowI: number;
  sky: number; skyI: number; bounce: number;
  haze: number;                 // fog density scale
  exposure: number;
  shadowTint: number; highTint: number; tint: number; sat: number; contrast: number;
  white: number;                // display gain with a soft knee: AgX alone parks sunlit snow at mid grey
}
const K: Key[] = [
  { h: 6.0, sun: 0xff9d86, sunI: 0.3, zenith: 0x3a3d7c, mid: 0x8b7bb8, horizon: 0xe9a7b4, glow: 0xff9a7a, glowI: 0.8, sky: 0x9a98e4, skyI: 1.0, bounce: 0xc9a8d0, haze: 1.3, exposure: 1.5, shadowTint: 0x3b2f78, highTint: 0xffd2c4, tint: 0.4, sat: 1.05, contrast: 1.0, white: 1.0 },
  { h: 8.0, sun: 0xffc9a4, sunI: 5.0, zenith: 0x4a74c8, mid: 0xaeb0ea, horizon: 0xf8cdd0, glow: 0xffb79a, glowI: 0.7, sky: 0xa6aaf4, skyI: 1.05, bounce: 0xe0bcdc, haze: 1.1, exposure: 1.30, shadowTint: 0x4a3f96, highTint: 0xffe0d0, tint: 0.4, sat: 1.06, contrast: 1.03, white: 1.12 },
  { h: 11.0, sun: 0xfff0dc, sunI: 6.4, zenith: 0x2a6cc8, mid: 0x78b0ea, horizon: 0xd4e8f8, glow: 0xfff1d8, glowI: 0.35, sky: 0x9aa6fa, skyI: 0.58, bounce: 0xcfcbee, haze: 0.6, exposure: 0.98, shadowTint: 0x4648a0, highTint: 0xfff5e6, tint: 0.45, sat: 1.10, contrast: 1.26, white: 1.5 },
  { h: 14.0, sun: 0xfff0d0, sunI: 6.6, zenith: 0x4582cc, mid: 0x98c0e6, horizon: 0xf4e6d6, glow: 0xffdfae, glowI: 0.6, sky: 0x9ea4f8, skyI: 0.58, bounce: 0xdccada, haze: 1.0, exposure: 0.95, shadowTint: 0x57509c, highTint: 0xfff7de, tint: 0.4, sat: 1.10, contrast: 1.26, white: 1.5 },
  { h: 15.5, sun: 0xffd088, sunI: 7.6, zenith: 0x4a70bc, mid: 0xb4b2d8, horizon: 0xffd2b2, glow: 0xffb880, glowI: 0.9, sky: 0x9c98ee, skyI: 0.62, bounce: 0xe4b8bc, haze: 1.1, exposure: 1.0, shadowTint: 0x553a8e, highTint: 0xffe3a8, tint: 0.6, sat: 1.12, contrast: 1.16, white: 1.45 },
  { h: 16.6, sun: 0xffc05a, sunI: 9.5, zenith: 0x4450a8, mid: 0xb68cc0, horizon: 0xffbc8c, glow: 0xff965c, glowI: 1.15, sky: 0x8492ec, skyI: 0.66, bounce: 0xd89a90, haze: 1.2, exposure: 1.32, shadowTint: 0x502a80, highTint: 0xffdc80, tint: 0.68, sat: 1.14, contrast: 1.12, white: 1.26 },
  { h: 17.6, sun: 0xff7a44, sunI: 2.0, zenith: 0x34327c, mid: 0x84589c, horizon: 0xf6886c, glow: 0xff6c44, glowI: 1.1, sky: 0x7c6ecc, skyI: 0.85, bounce: 0x9d6ca0, haze: 1.3, exposure: 1.5, shadowTint: 0x40206c, highTint: 0xffb890, tint: 0.5, sat: 1.06, contrast: 1.03, white: 1.0 },
  { h: 18.6, sun: 0xff5a48, sunI: 0.0, zenith: 0x1a1c4c, mid: 0x3a3070, horizon: 0x7a4a7e, glow: 0xb04a5a, glowI: 0.5, sky: 0x5454a8, skyI: 0.8, bounce: 0x504a80, haze: 1.3, exposure: 1.8, shadowTint: 0x2b1b4a, highTint: 0xd8b8d0, tint: 0.5, sat: 1.05, contrast: 1.0, white: 1.0 },
];

export interface LightState {
  sunColor: THREE.Color; sunIntensity: number;
  zenith: THREE.Color; mid: THREE.Color; horizon: THREE.Color; glow: THREE.Color; glowI: number;
  sky: THREE.Color; bounce: THREE.Color; fog: THREE.Color; fogDensity: number; exposure: number;
  shadowTint: THREE.Color; highTint: THREE.Color; tint: number; sat: number; contrast: number; white: number; lowSun: number;
}
const COLS = ['sun', 'zenith', 'mid', 'horizon', 'glow', 'sky', 'bounce', 'shadowTint', 'highTint'] as const;
type ColKey = typeof COLS[number];
const linear = K.map((k) => Object.fromEntries(COLS.map((c) => [c, new THREE.Color(k[c])])) as Record<ColKey, THREE.Color>);

export function createLightState(): LightState {
  const c = () => new THREE.Color();
  return { sunColor: c(), sunIntensity: 0, zenith: c(), mid: c(), horizon: c(), glow: c(), glowI: 0, sky: c(), bounce: c(), fog: c(), fogDensity: 0, exposure: 1, shadowTint: c(), highTint: c(), tint: 0, sat: 1, contrast: 1, white: 1, lowSun: 0 };
}
const grey = new THREE.Color(), OVERCAST = new THREE.Color(0xc9d0e6);

export function lightAt(day: DayState, o: LightState): LightState {
  const h = Math.min(K[K.length - 1].h, Math.max(K[0].h, day.hour));
  let i = 0; while (i < K.length - 2 && h > K[i + 1].h) i++;
  const a = K[i], b = K[i + 1], t = (h - a.h) / (b.h - a.h), s = t * t * (3 - 2 * t);
  const n = (k: 'sunI' | 'glowI' | 'skyI' | 'haze' | 'exposure' | 'tint' | 'sat' | 'contrast' | 'white') => a[k] + (b[k] - a[k]) * s;
  const c = (k: ColKey, out: THREE.Color) => out.copy(linear[i][k]).lerp(linear[i + 1][k], s);
  const cloud = day.config.cloud, snowing = day.config.snowfall, dull = Math.min(1, cloud * 0.55 + snowing * 0.35);
  c('sun', o.sunColor); c('zenith', o.zenith); c('mid', o.mid); c('horizon', o.horizon); c('glow', o.glow);
  c('sky', o.sky).multiplyScalar(n('skyI')); c('bounce', o.bounce); c('shadowTint', o.shadowTint); c('highTint', o.highTint);
  const elev = Math.asin(Math.max(-1, Math.min(1, day.sunDir.y)));
  o.lowSun = 1 - THREE.MathUtils.smoothstep(elev, 0.1, 0.55);
  o.sunIntensity = n('sunI') * (1 - 0.55 * dull) * THREE.MathUtils.smoothstep(elev, -0.01, 0.07);
  for (const [k, w] of [[o.zenith, 0.55], [o.mid, 0.5], [o.horizon, 0.3]] as const) {
    const l = 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b;
    k.lerp(grey.copy(OVERCAST).multiplyScalar(l / 0.63 * 0.95 + 0.04), dull * w);
  }
  o.sky.multiplyScalar(1 + dull * 0.22);
  o.glowI = n('glowI') * (1 - 0.5 * dull);
  o.fog.copy(o.horizon).lerp(o.mid, 0.42);
  o.fogDensity = 0.0030 * n('haze') * (1 + 1.2 * snowing + 0.3 * cloud);
  o.exposure = n('exposure'); o.tint = n('tint'); o.sat = n('sat'); o.contrast = n('contrast'); o.white = n('white');
  return o;
}
