/** Pointer, keyboard and gamepad focus for immediate-mode widgets. Rects from the last frame drive navigation. */
import type { UIInput } from '../../core/contracts';
import type { Painter } from './painter';
import { Spring } from './spring';

export class Item {
  hot = new Spring(0, 260, 20); press = new Spring(0, 500, 26);
  x = 0; y = 0; hw = 0; hh = 0; seen = -1; focused = false; over = false; clicked = false; held = false; def = false; nav = true;
  constructor(readonly id: string) {}
}
const pt = { x: 0, y: 0 };
export class Focus {
  items = new Map<string, Item>(); private list: Item[] = [];
  current: Item | null = null; frame = 0; over = false; enabled = true;
  x = -1e4; y = -1e4; down = false; pressed = false; released = false; wheel = 0; navX = 0; navY = 0; ok = false; back = false;
  /** a widget that wants left/right (sliders, carousel) sets this while drawing; applies to the next frame */
  eatX: Item | null = null;
  onMove = () => {}; onSelect = () => {}; onBack = () => {};
  private pOk = false; private pBack = false; private hx = 0; private hy = 0; private rep = 0; private grab: Item | null = null; private lx = 0; private ly = 0; private pointer = true;

  begin(i: UIInput, scale: number, dt: number) {
    this.frame++; this.over = false;
    this.x = i.x / scale; this.y = i.y / scale; this.down = i.down; this.pressed = i.pressed; this.released = i.released; this.wheel = i.wheel;
    const moved = Math.abs(this.x - this.lx) + Math.abs(this.y - this.ly) > 1.5; this.lx = this.x; this.ly = this.y; if (moved || i.pressed) this.pointer = true;
    this.ok = i.ok && !this.pOk; this.back = i.back && !this.pBack; this.pOk = i.ok; this.pBack = i.back;
    const nx = Math.abs(i.nav.x) > 0.5 ? Math.sign(i.nav.x) : 0, ny = Math.abs(i.nav.y) > 0.5 ? Math.sign(i.nav.y) : 0;
    this.navX = this.navY = 0;
    if (nx !== this.hx || ny !== this.hy) { this.navX = nx; this.navY = ny; this.rep = 0.38; } else if (nx || ny) { this.rep -= dt; if (this.rep <= 0) { this.rep = 0.11; this.navX = nx; this.navY = ny; } }
    this.hx = nx; this.hy = ny;
    if (!this.enabled) { this.pressed = this.released = this.ok = this.back = false; this.navX = this.navY = 0; }
    if (this.back) this.onBack();
    // drop focus on things that were not drawn last frame
    const live = this.frame - 1; if (this.current && this.current.seen !== live) this.current = null;
    let hover: Item | null = null;
    for (const it of this.list) { it.over = this.enabled && it.seen === live && Math.abs(this.x - it.x) <= it.hw && Math.abs(this.y - it.y) <= it.hh; if (it.over) hover = it; }
    if (hover && moved && !this.grab && hover !== this.current && hover.nav) { this.current = hover; this.onMove(); }
    if (!this.current) for (const it of this.list) if (it.seen === live && it.nav && (!this.current || it.def)) { this.current = it; if (it.def) break; }
    if ((this.navX || this.navY) && this.current) { this.pointer = false; if (!(this.navX && this.eatX === this.current)) this.go(this.navX, this.navY, live); }
    if (this.pressed) this.grab = hover;
    for (const it of this.list) {
      it.focused = it === this.current; it.held = this.grab === it && this.down; it.clicked = false;
      if (this.released && this.grab === it && it.over) it.clicked = true;
      if (this.ok && it.focused && it.seen === live) { it.clicked = true; it.press.kick(16); }
      if (it.clicked) this.onSelect();
    }
    this.over = !!hover || !!(this.grab && this.down);
    if (this.released || !this.down) this.grab = null;
    this.eatX = null;
  }
  private go(dx: number, dy: number, live: number) {
    const c = this.current!; let best: Item | null = null, bs = 1e9;
    for (const it of this.list) {
      if (it === c || it.seen !== live || !it.nav) continue;
      const ex = it.x - c.x, ey = it.y - c.y, along = ex * dx + ey * dy, side = Math.abs(ex * dy) + Math.abs(ey * dx); if (along < 4) continue;
      const s = along + side * 2.2; if (s < bs) { bs = s; best = it; }
    }
    if (best) { this.current = best; this.onMove(); }
  }
  /** Register a widget at the painter's current transform. w,h full size in local units. */
  item(p: Painter, id: string, x: number, y: number, w: number, h: number, dt: number, def = false, nav = true): Item {
    let it = this.items.get(id); if (!it) { it = new Item(id); this.items.set(id, it); this.list.push(it); }
    p.toScreen(x, y, pt); it.x = pt.x; it.y = pt.y; it.hw = (w / 2) * p.scale; it.hh = (h / 2) * p.scale; it.seen = this.frame; it.def = def; it.nav = nav;
    it.hot.step(dt, it.focused || (it.over && this.pointer) ? 1 : 0); it.press.step(dt, it.held ? 1 : 0); return it;
  }
}
