/** Sun, temperature and the difficulty presets. Pure functions; nobody else invents a sun direction. */
export interface DayConfig {
  id: string; name: string; tagline: string;
  startHour: number; endHour: number;        // clock hours of the build phase
  durationSec: number;                       // real seconds from startHour to endHour
  tempStart: number; tempPeak: number;       // air temp C, peak near 14:00
  snowDepth: number;                         // m, average
  snowWetness: number;                       // initial liquid water fraction 0..0.2
  cloud: number;                             // 0 clear .. 1 overcast
  snowfall: number;                          // 0..1 visual + slight refill
  difficulty: 1 | 2 | 3;
  goals: [number, number, number];           // score for 1/2/3 stars
}
export const DAYS: DayConfig[] = [
  { id: 'packing', name: 'Packing Day', tagline: 'Sticky, squeaky, perfect.', startHour: 8, endHour: 16, durationSec: 480, tempStart: -1.5, tempPeak: 4, snowDepth: 0.26, snowWetness: 0.03, cloud: 0.25, snowfall: 0, difficulty: 1, goals: [2500, 5000, 8000] },
  { id: 'powder', name: 'Powder Morning', tagline: 'Pretty snow. Terrible glue.', startHour: 7.5, endHour: 16, durationSec: 480, tempStart: -8, tempPeak: 2.5, snowDepth: 0.36, snowWetness: 0.004, cloud: 0.1, snowfall: 0.35, difficulty: 2, goals: [2500, 5000, 8000] },
  { id: 'thaw', name: 'The Big Thaw', tagline: 'It is already dripping. Hurry.', startHour: 9, endHour: 15, durationSec: 330, tempStart: 1.5, tempPeak: 10, snowDepth: 0.2, snowWetness: 0.07, cloud: 0, snowfall: 0, difficulty: 3, goals: [2000, 4000, 6500] },
];
export interface DayState {
  config: DayConfig; hour: number;
  progress: number;                          // 0..1 through build phase, may exceed 1 in the survival timelapse
  airTemp: number;                           // C
  sunDir: { x: number; y: number; z: number };// normalised, toward the sun
  sunPower: number;                          // 0..1 melt-relevant intensity (elevation * cloud)
  thaw: number;                              // 0 = cold and safe, 1 = full melt weather
}
export function dayStateAt(config: DayConfig, hour: number, out?: DayState): DayState {
  const d = out ?? ({ sunDir: { x: 0, y: 1, z: 0 } } as DayState);
  d.config = config; d.hour = hour;
  d.progress = (hour - config.startHour) / (config.endHour - config.startHour);
  const a = ((hour - 6.5) / 11.5) * Math.PI;               // 6:30 rise, 18:00 set
  const x = Math.cos(a), y = Math.max(Math.sin(a) * 0.72, -0.2), z = 0.62 * Math.max(0, Math.sin(a)) + 0.12;
  const l = 1 / Math.hypot(x, y, z);
  d.sunDir.x = x * l; d.sunDir.y = y * l; d.sunDir.z = z * l;
  const w = Math.exp(-(((hour - 14) / 4) ** 2)), w0 = Math.exp(-(((config.startHour - 14) / 4) ** 2));
  d.airTemp = config.tempStart + (config.tempPeak - config.tempStart) * Math.max(-0.4, (w - w0) / (1 - w0));
  d.sunPower = Math.max(0, Math.sin(a)) * (1 - 0.75 * config.cloud);
  d.thaw = Math.min(1, Math.max(0, ((d.airTemp + 0.5) / 5) * 0.6 + d.sunPower * 0.4 * (d.airTemp > -2 ? 1 : 0.2)));
  return d;
}
export const clockLabel = (h: number) => {
  const m = Math.floor((h % 24) * 60), hh = Math.floor(m / 60), mm = m % 60;
  return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
};
/** Liquid water fraction bands (field snow science). */
export type SnowKind = 'powder' | 'packing' | 'wet' | 'slush';
export const snowKind = (w: number): SnowKind => (w < 0.012 ? 'powder' : w < 0.065 ? 'packing' : w < 0.14 ? 'wet' : 'slush');
/** How well snow sticks to itself, 0..1. Peaks at 3-5 % water. */
export function stickiness(w: number): number {
  const up = Math.min(1, Math.max(0, (w - 0.002) / 0.026)), down = Math.min(1, Math.max(0, (w - 0.06) / 0.12));
  return Math.max(0.04, up * up * (3 - 2 * up) * (1 - 0.8 * down));
}
