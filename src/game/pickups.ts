import * as THREE from 'three';
import type { V3 } from '../core/contracts';
import { DECOR, decorById } from '../core/decor';
import { LAYOUT } from '../core/layout';
import { groundHeight } from '../core/terrain';
import type { Game } from './game';
import { clamp, distXZ, v3 } from './util';

interface Item { def: string; count: number; pos: V3; obj: THREE.Object3D; glint: THREE.Sprite; phase: number; gone: number }
interface Flyer { obj: THREE.Object3D; from: V3; t: number; spin: number }
const CRATE = LAYOUT.find((p) => p.model === 'decor_crate')!;

function glintTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  const spot = (sx: number, sy: number, r: number, a: number) => {
    x.save(); x.translate(32, 32); x.scale(sx, sy);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, `rgba(255,246,220,${a})`); g.addColorStop(1, 'rgba(255,220,160,0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); x.restore();
  };
  spot(1, 0.07, 31, 1); spot(0.07, 1, 31, 1); spot(1, 1, 12, 0.7);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Decorations lying about the yard, and the crate. */
export class Pickups {
  readonly items: Item[] = [];
  crateOpen = false; reveal = 0;
  private flyers: Flyer[] = []; private root = new THREE.Group(); private time = 0;
  private mat = new THREE.SpriteMaterial({ map: glintTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  constructor(private g: Game) { g.render.scene.add(this.root); }

  /** full: everything to find; otherwise an empty yard for the title. */
  reset(full: boolean) {
    this.root.clear(); this.items.length = 0; this.flyers.length = 0; this.crateOpen = !full; this.reveal = 0;
    if (!full) return;
    for (const d of DECOR) {
      if (d.found === 'crate') continue;
      const each = Math.max(1, Math.ceil(d.maxUse / d.found.length));
      for (const [x, z] of d.found) {
        const obj = this.g.world.decorModel(d.id), glint = new THREE.Sprite(this.mat);
        const phase = (Math.abs(x * 3.7 + z * 1.9) % 6.28);
        obj.rotation.set(0.35 * Math.sin(phase), phase, 0.35 * Math.cos(phase));
        this.root.add(obj, glint);
        this.items.push({ def: d.id, count: each, pos: v3(x, 0, z), obj, glint, phase, gone: 0 });
      }
    }
  }
  private take(def: string, count: number, pos: V3) {
    const g = this.g, d = decorById(def), free = d.maxUse - g.owned(def), n = Math.min(count, free);
    if (n > 0) g.bag.set(def, (g.bag.get(def) ?? 0) + n);
    g.bus.emit('decorPicked', { id: def, pos: { ...pos } });
    g.narrator.show([n > 1 ? `${n} x ${d.name}` : d.name, d.blurb, 'good']); g.stats.picked++;
  }
  /** Primary button. True when it did something. */
  interact(p: V3): boolean {
    const g = this.g;
    if (!this.crateOpen && distXZ(p, CRATE as unknown as V3) < 1.6) {
      this.crateOpen = true;
      const y = groundHeight(CRATE.x, CRATE.z) + 0.6;
      DECOR.filter((d) => d.found === 'crate').forEach((d, i) => {
        g.bag.set(d.id, d.maxUse);
        const obj = g.world.decorModel(d.id); obj.visible = false; this.root.add(obj);
        this.flyers.push({ obj, from: v3(CRATE.x, y, CRATE.z), t: -i * 0.09, spin: i });
      });
      g.bus.emit('decorPicked', { id: 'carrot', pos: v3(CRATE.x, y, CRATE.z) });
      g.narrator.say('crate', 0); g.stats.picked++; g.stats.crate = true; g.rig.punch(2);
      return true;
    }
    for (const d of g.sim.decor.values()) {
      if (d.ball >= 0 || distXZ(d.pos, p) > 1.1) continue;
      const def = d.def, pos = { ...d.pos };
      g.sim.detachDecor(d.id); this.take(def, 1, pos); return true;
    }
    const it = this.items.find((i) => !i.gone && distXZ(i.pos, p) < 1.2);
    if (!it) return false;
    it.gone = 0.001; this.take(it.def, it.count, it.pos); return true;
  }
  nearLabel(p: V3): string | null {
    if (!this.crateOpen && distXZ(p, CRATE as unknown as V3) < 1.6) return 'Open the crate';
    for (const d of this.g.sim.decor.values()) if (d.ball < 0 && distXZ(d.pos, p) < 1.1) return `Get ${decorById(d.def).name}`;
    const it = this.items.find((i) => !i.gone && distXZ(i.pos, p) < 1.2);
    return it ? `Get ${decorById(it.def).name}` : null;
  }
  update(dt: number, kid: V3) {
    this.time += dt; this.reveal = Math.max(0, this.reveal - dt);
    const field = this.g.sim.field;
    for (const i of this.items) {
      if (i.gone >= 1) continue;
      const y = groundHeight(i.pos.x, i.pos.z) + field.sample(i.pos.x, i.pos.z).depth, d = distXZ(i.pos, kid), near = clamp(1.6 - d / 3);
      const b = Math.sin(this.time * 1.8 + i.phase);
      i.pos.y = y;
      i.obj.position.set(i.pos.x, y - 0.02 + near * (0.1 + 0.03 * b), i.pos.z);
      const tw = Math.max(0, Math.sin(this.time * 1.3 + i.phase * 2)) ** 6 * (0.35 + 0.65 * near) + (this.reveal > 0 ? 0.5 : 0);
      i.glint.position.set(i.pos.x, y + 0.2 + near * 0.1, i.pos.z); i.glint.scale.setScalar(0.05 + 0.5 * tw); i.glint.visible = tw > 0.02;
      if (i.gone > 0) {
        i.gone = Math.min(1, i.gone + dt / 0.35);
        const k = i.gone;
        i.obj.position.lerp(new THREE.Vector3(kid.x, kid.y + 0.8, kid.z), k * k); i.obj.scale.setScalar(1 - k * 0.85); i.obj.rotation.y += dt * 12;
        if (k >= 1) { this.root.remove(i.obj, i.glint); }
      } else if (d < 0.62 && this.g.phase === 'build') { i.gone = 0.001; this.take(i.def, i.count, i.pos); }
    }
    for (let n = this.flyers.length - 1; n >= 0; n--) {
      const f = this.flyers[n]; f.t += dt / 0.75;
      if (f.t < 0) continue;
      const k = Math.min(1, f.t); f.obj.visible = true;
      f.obj.position.set(f.from.x + (kid.x - f.from.x) * k + Math.sin(f.spin * 2.4) * 0.5 * Math.sin(k * Math.PI), f.from.y + (kid.y + 0.7 - f.from.y) * k + Math.sin(k * Math.PI) * 1.1, f.from.z + (kid.z - f.from.z) * k);
      f.obj.rotation.set(k * 5, f.spin + k * 7, 0); f.obj.scale.setScalar(k > 0.8 ? (1 - k) * 5 + 0.01 : 1);
      if (k >= 1) { this.root.remove(f.obj); this.flyers.splice(n, 1); }
    }
  }
  /** Things worth pointing at: close ones always, all of them when asked. */
  forEachMarked(kid: V3, f: (label: string, pos: V3, dist: number, lift: number) => void) {
    const range = this.reveal > 0 ? 99 : 6.5;
    if (!this.crateOpen) { const d = distXZ(kid, CRATE as unknown as V3); if (d < (this.reveal > 0 ? 99 : 14)) f('Decoration crate', v3(CRATE.x, groundHeight(CRATE.x, CRATE.z), CRATE.z), d, 1.1); }
    for (const i of this.items) { if (i.gone) continue; const d = distXZ(kid, i.pos); if (d < range) f(decorById(i.def).name, i.pos, d, 0.45); }
    for (const l of this.g.sim.decor.values()) { if (l.ball >= 0) continue; const d = distXZ(kid, l.pos); if (d < range) f(decorById(l.def).name, l.pos, d, 0.35); }
  }
}
