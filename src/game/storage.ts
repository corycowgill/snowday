import type { Settings } from '../core/contracts';
import { touchFirst } from '../core/canvas';
const KEY = 'snow-big-deal.v1';
export interface Save {
  settings: Settings;
  best: Record<string, { score: number; stars: number }>;
  tutorialDone: boolean;
  lastDay: number;
}
const fresh = (): Save => ({
  settings: { music: 0.6, sfx: 0.8, quality: touchFirst() ? 'medium' : 'high', invertY: false, sensitivity: 1, shake: true },
  best: {}, tutorialDone: false, lastDay: 0,
});
export function loadSave(): Save {
  const s = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Save> | null;
    if (raw && typeof raw === 'object') {
      Object.assign(s.settings, raw.settings);
      if (raw.best && typeof raw.best === 'object') s.best = raw.best;
      s.tutorialDone = !!raw.tutorialDone;
      s.lastDay = Number(raw.lastDay) || 0;
    }
  } catch { /* private mode or corrupt data: play on with defaults */ }
  return s;
}
export function writeSave(s: Save) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ }
}
