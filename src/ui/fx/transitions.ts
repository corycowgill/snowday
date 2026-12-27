import * as THREE from 'three';
import type { TransitionKind } from '../../core/contracts';
import { quadMaterial } from '../kit/materials';
import { rng } from '../kit/noise';
import { FROST, FS_VERT, IRIS, SNOWBALL, ZIPPER } from './shaders';

export type Wipe = TransitionKind;
type Job = { kind: Wipe; cb: () => void | Promise<void>; ok: () => void; no: (e: unknown) => void };
const IN = 0.72, OUT = 0.72;

/** Fern frost: brightness = how close to the rim a crystal starts, so growth is just a threshold. */
function fernTexture(): THREE.CanvasTexture {
  const w = 1280, h = 720, cv = new OffscreenCanvas(w, h), g = cv.getContext('2d', { willReadFrequently: true })!, r = rng(9);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.lineCap = 'round'; g.globalCompositeOperation = 'lighten';
  const maxT = 640; let budget = 0;
  const grow = (x: number, y: number, a: number, len: number, t: number, wd: number, depth: number) => {
    const n = Math.max(2, Math.round(len / 7)), curl = (r() - 0.5) * 0.05;
    for (let i = 0; i < n && budget-- > 0; i++) {
      const v = Math.max(8, Math.round(255 * (1 - t / maxT))), nx = x + Math.cos(a) * 7, ny = y + Math.sin(a) * 7;
      g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = wd * (1 - (i / n) * 0.7); g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      if (depth < 3 && i > 0) for (const s of [-1, 1]) if (r() < 0.86) grow(nx, ny, a + s * (0.92 + r() * 0.16), len * (1 - i / n) * (0.3 + r() * 0.12), t + 3, wd * 0.62, depth + 1);
      x = nx; y = ny; a += curl; t += 7; if (x < -40 || y < -40 || x > w + 40 || y > h + 40) return;
    }
  };
  for (let i = 0; i < 64; i++) {
    budget = 950;
    const e = r() * (w + h) * 2; let x = 0, y = 0;
    if (e < w) x = e; else if (e < w + h) { x = w; y = e - w; } else if (e < 2 * w + h) { x = e - w - h; y = h; } else y = e - 2 * w - h;
    grow(x, y, Math.atan2(h / 2 - y, w / 2 - x) + (r() - 0.5) * 0.9, 200 + r() * 340, r() * 60, 4.6, 1);
  }
  const t = new THREE.CanvasTexture(cv as unknown as HTMLCanvasElement); t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t;
}

/** Owns the wipe state machine. Animates from update(); a timer finishes the job if frames stop coming. */
export class Transitions {
  readonly scene = new THREE.Scene(); readonly mats: Record<Wipe, THREE.ShaderMaterial>;
  private mesh: THREE.Mesh; private uP = { value: 0 }; private uDir = { value: 1 };
  private q: Job[] = []; private cur: Job | null = null; private phase: 'in' | 'cover' | 'run' | 'out' = 'in';
  private t = 0; private last = 0; private painted = false; private timer = 0; private err: unknown = undefined;
  onStage: (kind: Wipe, stage: 'cover' | 'reveal') => void = () => {};
  constructor() {
    const extra = { uP: this.uP, uDir: this.uDir, uFern: { value: fernTexture() } }, mk = (f: string) => quadMaterial(FS_VERT, f, extra);
    this.mats = { zipper: mk(ZIPPER), snowball: mk(SNOWBALL), iris: mk(IRIS), frost: mk(FROST) };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(g, this.mats.zipper); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  get active() { return !!this.cur; }
  run(kind: Wipe, cb: () => void | Promise<void>): Promise<void> {
    return new Promise((ok, no) => { this.q.push({ kind: this.mats[kind] ? kind : 'zipper', cb, ok, no }); if (!this.cur) this.next(); });
  }
  private next() {
    const j = this.q.shift(); if (!j) { this.cur = null; clearInterval(this.timer); this.timer = 0; return; }
    this.cur = j; this.phase = 'in'; this.t = 0; this.uP.value = 0; this.uDir.value = 1; this.err = undefined; this.mesh.material = this.mats[j.kind]; this.last = performance.now(); this.onStage(j.kind, 'cover');
    // Background tabs get no frames: keep promises moving on a coarse timer.
    if (!this.timer) this.timer = window.setInterval(() => {
      const now = performance.now(); if (now - this.last > 350) { this.painted = true; this.step((now - this.last) / 1000); this.last = now; }
    }, 200);
  }
  update(dt: number) { if (!this.cur) return; this.last = performance.now(); this.step(Math.min(dt, 1 / 20)); }
  private step(dt: number) {
    const j = this.cur; if (!j) return;
    const ease = (t: number) => (j.kind === 'zipper' ? t * t * (3 - 2 * t) * 0.6 + t * 0.4 : t);
    if (this.phase === 'in') {
      this.t += dt / IN; this.uP.value = ease(Math.min(1, this.t));
      if (this.t >= 1) { this.phase = 'cover'; this.painted = false; }
    } else if (this.phase === 'cover') {
      // the callback may block for a while, so the covered frame has to be on screen first
      if (this.painted) { this.phase = 'run'; this.call(j); }
    } else if (this.phase === 'out') {
      this.t += dt / OUT; this.uP.value = 1 - ease(Math.min(1, this.t));
      if (this.t >= 1) { this.settle(j); this.next(); }
    }
  }
  private call(j: Job) {
    const fin = () => {
      if (this.cur !== j) return;
      // a wipe asked for meanwhile reuses this cover instead of opening and closing again
      const n = this.q.shift();
      if (n) { this.settle(j); this.cur = n; this.err = undefined; this.mesh.material = this.mats[n.kind]; this.phase = 'cover'; this.painted = false; return; }
      this.phase = 'out'; this.t = 0; this.uDir.value = -1; this.onStage(j.kind, 'reveal');
    };
    const bad = (e: unknown) => { this.err = e ?? new Error('transition callback failed'); fin(); };
    try { Promise.resolve(j.cb()).then(fin, bad); } catch (e) { bad(e); }
  }
  private settle(j: Job) { if (this.err !== undefined) j.no(this.err); else j.ok(); }
  /** Warm every wipe up without disturbing one that is already running. */
  async compile(r: THREE.WebGLRenderer, cam: THREE.Camera) {
    const s = new THREE.Scene(); for (const k in this.mats) { const m = new THREE.Mesh(this.mesh.geometry, this.mats[k as Wipe]); m.frustumCulled = false; s.add(m); }
    await r.compileAsync(s, cam);
  }
  /** dev: freeze on a frame */
  pose(kind: Wipe, p: number, dir: number) { this.mesh.material = this.mats[kind]; this.uP.value = p; this.uDir.value = dir; }
  render(r: THREE.WebGLRenderer, cam: THREE.Camera, force = false) { if (!this.cur && !force) return; r.render(this.scene, cam); this.painted = true; }
}
