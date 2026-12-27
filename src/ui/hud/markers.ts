import type { HudModel } from '../../core/contracts';
import type { Ctx } from '../ctx';
import { BADGE, BODY, BODY_OUT, TAPE } from '../ctx';
import { Shape } from '../kit/painter';
import { I } from '../kit/icons';
import { Label, NumLabel } from '../kit/text';
import { C, clamp01, mixInto, type RGB } from '../kit/theme';
const ICON = { decor: I.Crate, stack: I.Snowman, ball: I.Snowball, joint: I.Stack } as const;
const EDGE: Record<string, RGB> = { decor: C.marigold, stack: C.tomato, ball: C.ice, joint: C.good };
const DROP = { ...TAPE, shape: Shape.Drop, shadow: 0.45, inset: 0 };
/** Pointers to things in the yard: beads round the edge when off screen, small tags when in view. */
export class Markers {
  private lab = Array.from({ length: 16 }, () => ({ l: new Label('body'), d: new NumLabel('bold', (v) => `${v} m`) })); private col = [0, 0, 0];
  draw(c: Ctx, list: HudModel['markers'] | null, scale: number, show: number) {
    if (!list || show < 0.05) return; const { p, W, H, t } = c;
    for (let i = 0; i < list.length && i < 16; i++) {
      const m = list[i], L = this.lab[i]; let x = m.x / scale, y = m.y / scale;
      if (m.onScreen) {
        const bob = Math.sin(t * 2.6 + i) * 4; if (m.kind === 'joint') { const v = clamp01(m.value); p.ring(x, y, 34, 9, v, mixInto(this.col, C.tomato, C.good, v) as RGB, C.plumDeep); p.sprite(I.Mitten, x, y, 38); if (m.label) p.text(L.l.set(m.label), x, y + 54, 23, BODY_OUT, 0.5); continue; }
        p.push(x, y + bob, 0, 1, 1, show * clamp01(1.4 - m.dist / 30)); p.soft(0, 34, 16, 6, 3, 5, C.plumDeep, 0.35);
        if (m.label && m.dist < 7) { L.l.set(m.label); const w = L.l.width * 23 + 62; p.tape(0, 0, w, 40, TAPE, i, 1, C.plumLit, EDGE[m.kind]); p.sprite(ICON[m.kind], -w / 2 + 22, 0, 44); p.text(L.l, -w / 2 + 46, 1, 23, BODY); } else { p.patch(0, 0, 40, 40, SMALL, i, C.plum, EDGE[m.kind]); p.sprite(ICON[m.kind], 0, 0, 34); }
        p.pop(); continue;
      }
      // walk the direction out to an inset ellipse so beads never collide with corner widgets
      const dx = x - W / 2, dy = y - H / 2, l = Math.hypot(dx / (W / 2 - 86), dy / (H / 2 - 236)) || 1; x = W / 2 + dx / l; y = H / 2 + dy / l; const a = Math.atan2(dy, dx), pu = 1 + 0.04 * Math.sin(t * 3.2 + i);
      // corner cards win: slide the bead along the edge until it is clear of them
      const deco = c.m.phase === 'decorate', floor = deco ? H - 516 : 1e4;
      if (x < c.x0 + 340) y = deco ? c.y0 + 476 :  Math.min(Math.max(y, c.m.stack ? c.y0 + 510 : 0), c.y1 - 330, floor); else if (x > c.x1 - 530) y = Math.min(Math.max(y, c.y0 + (c.m.tutorial ? 440 : 190)), c.y1 - 370, floor); else if (Math.abs(x - W / 2) < 330) y = Math.min(Math.max(y, c.y0 + 224), c.y1 - 272, floor); else y = Math.min(y, floor);
      p.push(x, y, 0, pu, pu, show); p.push(0, 0, a); p.felt(6, 0, 104, 72, DROP, i, 1, EDGE[m.kind]); p.pop(); p.patch(0, 0, 60, 60, SMALL, i, C.plum, EDGE[m.kind]); p.sprite(ICON[m.kind], 0, 0, 50); if (m.dist > 0) p.text(L.d.num(m.dist), 0, 49, 24, BODY_OUT, 0.5); p.pop();
    }
  }
}
const SMALL = { ...BADGE, edgeW: 6, shadow: 0.3 };
