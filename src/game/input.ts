import type { Device, UIInput, Verb } from '../core/contracts';
import { touchFirst } from '../core/canvas';
import { clamp } from './util';

export type InputContext = 'build' | 'decorate' | 'menu';
const BUILD_KEYS: Record<string, Verb> = {
  Mouse0: 'primary', Space: 'primary', Mouse2: 'pat', KeyE: 'lift', KeyF: 'scoop', KeyQ: 'flatten', KeyC: 'shave',
  KeyR: 'ramp', Tab: 'bag', KeyP: 'photo', Escape: 'pause', ShiftLeft: 'run', ShiftRight: 'run', Backspace: 'back',
};
const DECOR_KEYS: Record<string, Verb> = {
  Mouse0: 'primary', Space: 'primary', Mouse2: 'look', KeyQ: 'prev', KeyE: 'next', KeyX: 'remove', Delete: 'remove',
  KeyR: 'rotate', Tab: 'bag', Escape: 'back', Backspace: 'back', KeyP: 'photo',
};
// standard mapping: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 10 L3, 11 R3, 12-15 d-pad
const BUILD_PAD: Record<number, Verb> = {
  0: 'primary', 1: 'back', 2: 'lift', 3: 'scoop', 4: 'flatten', 5: 'ramp', 6: 'run', 7: 'pat', 8: 'photo', 9: 'pause', 10: 'run', 12: 'bag', 13: 'shave',
};
const DECOR_PAD: Record<number, Verb> = {
  0: 'primary', 1: 'back', 2: 'remove', 4: 'prev', 5: 'next', 7: 'rotate', 8: 'photo', 9: 'pause', 12: 'bag',
};
const BUFFER = 0.18;
/** touch, in CSS px: stick radius, look gain over the mouse, how far the thing you place floats above the finger, how still a tap is */
const STICK = 52, SWIPE = 2.5, ABOVE = 54, TAP = 12;
interface Finger { role: 'ui' | 'stick' | 'look' | 'verb' | 'aim'; verb: Verb | null; x0: number; y0: number; x: number; y: number; t: number; moved: boolean }
const SWALLOW = new Set(['Tab', 'Space', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** Merges keyboard, mouse and gamepad into verbs. Taps between frames are never lost, and presses are buffered briefly. */
export class Input {
  device: Device = touchFirst() ? 'touch' : 'keyboard';
  context: InputContext = 'menu';
  move = { x: 0, y: 0 };            // y + = forward, length <= 1
  look = { x: 0, y: 0 };            // radians this frame, x + = right, y + = down
  rightStick = { x: 0, y: 0 };
  px = 0; py = 0; wheel = 0;
  sensitivity = 1; invertY = false;
  wantLock = false;
  onLost: () => void = () => {};
  onGesture: () => void = () => {};
  /** what the UI has drawn under a finger */
  touchAt: (x: number, y: number) => Verb | 'ui' | null = () => null;
  private fingers = new Map<number, Finger>(); private tapped = new Set<Verb>(); private stick = { on: false, x: 0, y: 0, dx: 0, dy: 0 }; private verbs = new Set<Verb>();
  private rest = { x: 0, y: 0 }; private restore = false; private was: InputContext = 'menu'; private asked = false; private pad: Gamepad | null = null; private padSeen = false;
  readonly ui: UIInput = { x: 0, y: 0, down: false, pressed: false, released: false, wheel: 0, nav: { x: 0, y: 0 }, ok: false, back: false, device: 'keyboard', touch: { stick: this.stick, verbs: this.verbs, unit: 1 } };

  private codes = new Set<string>(); private fresh = new Set<string>();
  private mdx = 0; private mdy = 0; private wheelAcc = 0;
  private padNow: boolean[] = []; private padPrev: boolean[] = [];
  private held = new Map<Verb, number>(); private buf = new Map<Verb, number>(); private ups = new Set<Verb>();
  private muted = new Set<Verb>();
  private navHeld = { x: 0, y: 0, t: 0 };
  private wasLocked = false; private lockLostAt = -1e9; private uiDown = false; private expectUnlock = false;
  private off: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    const on = <T extends Event>(t: EventTarget, n: string, f: (e: T) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(n, f as EventListener, o); this.off.push(() => t.removeEventListener(n, f as EventListener, o));
    };
    on<KeyboardEvent>(window, 'keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (SWALLOW.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Escape' && performance.now() - this.lockLostAt < 300) return; // the same Esc that released the pointer
      this.press(e.code); this.gesture();
    });
    on<KeyboardEvent>(window, 'keyup', (e) => this.codes.delete(e.code));
    on<TouchEvent>(canvas, 'touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false }); // no ghost mouse, no zoom, no callout
    on(canvas, 'touchend', () => this.gesture());
    on<PointerEvent>(window, 'pointercancel', (e) => { if (e.pointerType === 'touch') this.lift(e, true); });
    on<PointerEvent>(canvas, 'pointerdown', (e) => {
      if (e.pointerType === 'touch') { e.preventDefault(); this.touch(e); return; }
      canvas.focus(); this.track(e); this.press('Mouse' + e.button); this.gesture();
    });
    on<PointerEvent>(window, 'pointerup', (e) => { if (e.pointerType === 'touch') { this.lift(e, false); return; } this.track(e); this.codes.delete('Mouse' + e.button); });
    // a second mouse button does not raise pointerdown, only mousedown does
    on<MouseEvent>(canvas, 'mousedown', (e) => { if (!this.codes.has('Mouse' + e.button)) this.press('Mouse' + e.button); });
    on<MouseEvent>(window, 'mouseup', (e) => this.codes.delete('Mouse' + e.button));
    on<PointerEvent>(window, 'pointermove', (e) => {
      if (e.pointerType === 'touch') { this.drag(e); return; }
      this.track(e);
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; // Chrome warp spikes
      this.mdx += e.movementX; this.mdy += e.movementY;
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.device = 'keyboard';
    });
    on<WheelEvent>(canvas, 'wheel', (e) => {
      e.preventDefault();
      this.wheelAcc += e.deltaMode === 1 ? e.deltaY / 3 : e.deltaY / 100;
    }, { passive: false });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(window, 'blur', () => { this.clear(); this.onLost(); });
    on(document, 'visibilitychange', () => { if (document.hidden) { this.clear(); this.onLost(); } });
    on(document, 'pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      if (this.wasLocked && !locked) {
        if (this.expectUnlock) this.expectUnlock = false;
        else if (this.wantLock) { this.lockLostAt = performance.now(); this.onLost(); }
      }
      this.wasLocked = locked;
      if (locked && !this.wantLock) this.unlock();
    });
  }
  get locked() { return document.pointerLockElement === this.canvas; }
  lock() {
    this.wantLock = true;
    if (this.locked || this.device === 'touch') return;
    // refused without a gesture or right after Esc: the next press tries again, and unlocked mouse look works meanwhile
    try { (this.canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* same */ }
  }
  unlock() {
    this.wantLock = false;
    if (this.locked) { this.expectUnlock = true; document.exitPointerLock(); }
  }
  cursor(c: string) { if (this.canvas.style.cursor !== c) this.canvas.style.cursor = c; }
  // ── fingers
  private touch(e: PointerEvent) {
    const x = e.clientX, y = e.clientY, hit = this.touchAt(x, y), has = (r: Finger['role']) => [...this.fingers.values()].some((f) => f.role === r);
    this.device = 'touch'; this.canvas.focus();
    const role: Finger['role'] = hit === 'ui' || this.context === 'menu' ? 'ui' : hit ? 'verb' : x < innerWidth * (this.context === 'decorate' ? 0.3 : 0.46) && !has('stick') ? 'stick' : this.context === 'decorate' ? 'aim' : 'look';
    if (role === 'ui' && has('ui')) return;
    this.fingers.set(e.pointerId, { role, verb: hit === 'ui' ? null : hit, x0: x, y0: y, x, y, t: performance.now(), moved: false });
    if (role === 'ui') { this.px = x; this.py = y; this.codes.add('Mouse0'); this.fresh.add('Mouse0'); }
    else if (role === 'verb') { this.tapped.add(hit as Verb); this.verbs.add(hit as Verb); }
    else if (role === 'stick') Object.assign(this.stick, { on: true, x, y, dx: 0, dy: 0 });
  }
  private drag(e: PointerEvent) {
    const f = this.fingers.get(e.pointerId); if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (!f.moved && Math.hypot(f.x - f.x0, f.y - f.y0) > TAP) f.moved = true;
    if (f.role === 'ui') { this.px = f.x; this.py = f.y; }
    else if (f.role === 'aim') { if (f.moved) { this.px = this.rest.x = f.x; this.py = this.rest.y = f.y - ABOVE; } }
    else if (f.role === 'stick') {
      const s = this.stick; s.dx = (f.x - s.x) / STICK; s.dy = (f.y - s.y) / STICK;
      const l = Math.hypot(s.dx, s.dy); if (l > 1.7) { const k = (1 - 1.7 / l) * STICK; s.x += s.dx * k; s.y += s.dy * k; s.dx *= 1.7 / l; s.dy *= 1.7 / l; } // the stick comes along
    } else if (f.moved) { this.mdx += dx * SWIPE; this.mdy += dy * SWIPE; } // a held button looks around too: one thumb pushes and steers the view
  }
  private lift(e: PointerEvent, lost: boolean) {
    const f = this.fingers.get(e.pointerId); if (!f) return; this.fingers.delete(e.pointerId);
    if (f.role === 'ui') { this.codes.delete('Mouse0'); this.restore = true; if (lost) this.px = this.py = -1e4; }
    else if (f.role === 'stick') { this.stick.on = false; this.stick.dx = this.stick.dy = 0; }
    else if (f.role === 'aim' && !lost && !f.moved && performance.now() - f.t < 350) { this.px = this.rest.x = f.x; this.py = this.rest.y = f.y; this.tapped.add('primary'); }
    this.verbs.clear(); for (const o of this.fingers.values()) if (o.role === 'verb') this.verbs.add(o.verb!);
    if (!lost) this.gesture(); // browsers count a touch as a click when it ends
  }
  /** Android can fill the screen and stay sideways. iPhones cannot, there it takes "Add to Home Screen". */
  private fill() {
    if (this.asked || this.device !== 'touch' || !/Android/.test(navigator.userAgent) || !document.fullscreenEnabled) return; this.asked = true;
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => {});
  }
  private track(e: PointerEvent) { if (!this.locked) { this.px = e.clientX; this.py = e.clientY; } }
  private gesture() { this.onGesture(); this.fill(); if (this.wantLock && !this.locked) this.lock(); }
  private press(code: string) { this.codes.add(code); this.fresh.add(code); this.device = 'keyboard'; }
  clear() { this.fingers.clear(); this.tapped.clear(); this.verbs.clear(); this.stick.on = false; this.stick.dx = this.stick.dy = 0; this.codes.clear(); this.fresh.clear(); this.buf.clear(); this.held.clear(); this.mdx = this.mdy = this.wheelAcc = 0; }

  down(v: Verb) { return !this.muted.has(v) && this.held.has(v); }
  holdTime(v: Verb) { return this.muted.has(v) ? 0 : this.held.get(v) ?? 0; }
  released(v: Verb) { return this.ups.has(v); }
  peek(v: Verb) { return (this.buf.get(v) ?? 0) > 0; }
  /** True once per press, also if the press came a moment too early. */
  take(v: Verb) { if (!this.peek(v)) return false; this.buf.delete(v); return true; }
  /** Ignore a verb until it is physically let go: a click on UI, or a hold that has done its job. */
  mute(v: Verb) { this.buf.delete(v); if (this.held.has(v)) this.muted.add(v); }
  flush() { this.buf.clear(); for (const v of this.held.keys()) this.muted.add(v); }

  poll(dt: number, w: number, h: number) {
    const keys = this.context === 'decorate' ? DECOR_KEYS : BUILD_KEYS, pads = this.context === 'decorate' ? DECOR_PAD : BUILD_PAD;
    const k = (c: string) => this.codes.has(c) || this.fresh.has(c);
    let lx = 0, ly = 0, rx = 0, ry = 0;
    if (this.context !== this.was) { this.was = this.context; if (this.device === 'touch') { this.px = this.rest.x = w / 2; this.py = this.rest.y = h * 0.42; } }
    const pad = this.readPad();
    if (!pad && this.padSeen) { this.padSeen = false; if (this.device === 'gamepad') { this.device = touchFirst() ? 'touch' : 'keyboard'; this.onLost(); } } // unplugged or out of battery
    if (pad) this.padSeen = true;
    if (pad) {
      const dz = (x: number, y: number) => { const m = Math.hypot(x, y), g = m < 0.16 ? 0 : Math.min(1, (m - 0.16) / 0.78) / m; return [x * g, y * g]; };
      [lx, ly] = dz(pad.axes[0] ?? 0, pad.axes[1] ?? 0); [rx, ry] = dz(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
      if (lx || ly || rx || ry || this.padNow.some((b, i) => b && !this.padPrev[i])) { this.device = 'gamepad'; }
    }
    for (const [v, t] of this.buf) { if (t - dt <= 0) this.buf.delete(v); else this.buf.set(v, t - dt); }
    const active = new Set<Verb>();
    for (const c in keys) if (k(c)) { active.add(keys[c]); if (this.fresh.has(c)) this.buf.set(keys[c], BUFFER); }
    for (const i in pads) if (this.padNow[i]) { active.add(pads[i]); if (!this.padPrev[i]) { this.buf.set(pads[i], BUFFER); this.gesture(); } }
    for (const f of this.fingers.values()) if (f.verb) active.add(f.verb);
    for (const v of this.tapped) { active.add(v); this.buf.set(v, BUFFER); } this.tapped.clear();
    const sl = Math.hypot(this.stick.dx, this.stick.dy); if (sl > 1.3 && this.context === 'build') active.add('run');
    this.ups.clear();
    for (const v of [...this.held.keys()]) if (!active.has(v)) { this.held.delete(v); this.ups.add(v); this.muted.delete(v); }
    for (const v of this.muted) if (!active.has(v)) this.muted.delete(v);
    for (const v of active) this.held.set(v, (this.held.get(v) ?? 0) + dt);

    let mx = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0) + lx, my = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0) - ly;
    if (sl > 0.14) { const g = Math.min(1, (sl - 0.14) / 0.76) / sl; mx += this.stick.dx * g; my -= this.stick.dy * g; }
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    this.move.x = mx; this.move.y = my;
    const s = 0.0023 * this.sensitivity, iy = this.invertY ? -1 : 1, curve = (v: number) => v * Math.abs(v) * 0.6 + v * 0.4;
    const ax = (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0), ay = (k('ArrowDown') ? 1 : 0) - (k('ArrowUp') ? 1 : 0);
    this.look.x = this.mdx * s + (curve(rx) * 3 + ax * 1.8) * this.sensitivity * dt;
    this.look.y = (this.mdy * s + (curve(ry) * 2 + ay * 1.2) * this.sensitivity * dt) * iy;
    this.rightStick.x = rx; this.rightStick.y = ry;
    this.wheel = this.wheelAcc;

    const u = this.ui, locked = this.locked;
    if (locked) { this.px = w / 2; this.py = h / 2; }
    const md = k('Mouse0');
    u.x = this.px; u.y = this.py; u.pressed = this.fresh.has('Mouse0'); u.released = this.uiDown && !md; u.down = md; this.uiDown = md;
    if (this.restore && u.released) { this.restore = false; if (this.context !== 'menu') { this.px = this.rest.x; this.py = this.rest.y; } } // the finger is gone, so is the pointer
    u.wheel = this.wheelAcc; u.device = this.device;
    u.ok = this.fresh.has('Enter') || this.fresh.has('Space') || this.edge(0);
    u.back = this.fresh.has('Escape') || this.fresh.has('Backspace') || this.edge(1);
    const nx = clamp((k('KeyD') || k('ArrowRight') || this.padNow[15] || lx > 0.55 ? 1 : 0) - (k('KeyA') || k('ArrowLeft') || this.padNow[14] || lx < -0.55 ? 1 : 0), -1, 1);
    const ny = clamp((k('KeyS') || k('ArrowDown') || this.padNow[13] || ly > 0.55 ? 1 : 0) - (k('KeyW') || k('ArrowUp') || this.padNow[12] || ly < -0.55 ? 1 : 0), -1, 1);
    const n = this.navHeld; u.nav.x = u.nav.y = 0;
    if (nx !== n.x || ny !== n.y) { n.x = nx; n.y = ny; n.t = 0.35; u.nav.x = nx; u.nav.y = ny; }
    else if (nx || ny) { n.t -= dt; if (n.t <= 0) { n.t = 0.12; u.nav.x = nx; u.nav.y = ny; } }

    this.fresh.clear(); this.mdx = this.mdy = this.wheelAcc = 0;
  }
  private edge(i: number) { return !!this.padNow[i] && !this.padPrev[i]; }
  /** Menu button works even in contexts where the verb map does not have it. */
  padMenu() { return this.edge(9); }
  private readPad(): Gamepad | null {
    let best: Gamepad | null = null;
    try { for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && (!best || p.timestamp > best.timestamp)) best = p; } catch { /* blocked by policy */ }
    [this.padPrev, this.padNow] = [this.padNow, this.padPrev];
    this.padNow.length = 0;
    this.pad = best;
    if (best) for (let i = 0; i < best.buttons.length; i++) this.padNow[i] = best.buttons[i].pressed || best.buttons[i].value > 0.4;
    return best;
  }
  /** steady: background hum, never cuts a harder kick short */
  rumble(strong: number, weak: number, ms: number, steady = false) {
    const now = performance.now(); if (this.device !== 'gamepad' || (steady && now < this.busyUntil)) return; if (!steady) this.busyUntil = now + ms;
    try { void this.pad?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, startDelay: 0, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) })?.catch(() => {}); } catch { /* no motors, or not this kind */ }
  }
  private busyUntil = 0;
  dispose() { this.unlock(); this.off.forEach((f) => f()); }
}
