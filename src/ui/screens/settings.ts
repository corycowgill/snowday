import type { Settings } from '../../core/contracts';
import type { Ctx } from '../ctx';
import { choice, slider } from './parts';
const Q = ['low', 'medium', 'high'] as const, QL = ['Low', 'Medium', 'High'], ONOFF = ['Off', 'On'];
let cur: Ctx; const send = (patch: Partial<Settings>) => cur.act({ type: 'settings', patch });
const setMusic = (music: number) => send({ music }), setSfx = (sfx: number) => send({ sfx }), setSens = (v: number) => send({ sensitivity: Math.round((0.2 + v * 1.8) * 100) / 100 });
const setQ = (i: number) => send({ quality: Q[i] }), setInv = (i: number) => send({ invertY: !!i }), setShake = (i: number) => send({ shake: !!i });
/** Six rows, `gap` apart, starting at y. */
export function settingsRows(c: Ctx, s: Settings, x: number, y: number, w: number, gap = 66, def = false) {
  cur = c;
  slider(c, 'set.music', 'Music', s.music, x, y, w, setMusic, def); slider(c, 'set.sfx', 'Sound', s.sfx, x, y + gap, w, setSfx);
  slider(c, 'set.sens', 'Look speed', Math.min(1, Math.max(0, (s.sensitivity - 0.2) / 1.8)), x, y + gap * 2, w, setSens);
  choice(c, 'set.quality', 'Picture', QL, Math.max(0, Q.indexOf(s.quality)), x, y + gap * 3, w, setQ);
  choice(c, 'set.invert', 'Flip up and down', ONOFF, s.invertY ? 1 : 0, x, y + gap * 4, w, setInv); choice(c, 'set.shake', 'Shake, rumble', ONOFF, s.shake ? 1 : 0, x, y + gap * 5, w, setShake);
}
