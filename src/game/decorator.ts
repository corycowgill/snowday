import * as THREE from 'three';
import type { V3 } from '../core/contracts';
import { DECOR, decorById, type DecorDef } from '../core/decor';
import { decorScale, decorTransform } from '../world/decor/meta';
import type { Game } from './game';
import { facing, lookAt, placement } from './score';
import { clamp, damp, hyp, lerp, set3, v3, wrapPi } from './util';

/** Dressing up: orbit the snowman, a cursor on its snow, the item sitting where it will go. */
export class Decorator {
  stack = -1; index = 0; roll = 0;
  hit: { ball: number; point: V3; normal: V3 } | null = null; hovered: number | null = null;
  private ghost: THREE.Object3D | null = null; private ghostDef = ''; private ndc = new THREE.Vector2(); private ray = new THREE.Raycaster();
  private yaw = 0; private pitch = 0.1; private pad = { x: 0, y: 0 }; private pop = 0; private wasPad = false; private look = v3(); private q = new THREE.Quaternion(); private tq = new THREE.Quaternion();
  private tp = new THREE.Vector3(); private fwd = v3(); private side = 1; private height = 1;
  constructor(private g: Game) {}

  get def(): DecorDef | null { const e = this.g.bagList[this.index]; return e ? decorById(e.id) : null; }
  private middle(out: V3) {
    const { sim } = this.g, s = sim.stacks.get(this.stack);
    const base = s && sim.balls.get(s.balls[0]), top = s && sim.balls.get(s.balls[s.balls.length - 1]);
    if (!base || !top) return false;
    const y0 = base.pos.y - base.radius, y1 = top.pos.y + top.radius;
    this.height = y1 - y0; set3(out, base.pos.x, lerp(y0, y1, 0.55), base.pos.z);
    return true;
  }
  enter(stack: number): boolean {
    const g = this.g; this.stack = stack;
    const c = v3(); if (!this.middle(c)) return false;
    const p = g.sim.player.pos;
    // stay on the side the kid came from: turning the whole view round would be rude
    const prefer = Math.atan2(c.x - p.x, c.z - p.z);
    this.pitch = 0.12; this.yaw = g.rig.bestYaw(g.sim, c, 2.6, this.pitch, prefer, (id) => this.mine(id));
    this.side = wrapPi(prefer - this.yaw) < 0 ? 1 : -1;
    this.roll = 0; this.hit = null; this.hovered = null; this.pad.x = this.pad.y = 0; this.index = Math.min(this.index, Math.max(0, g.bagList.length - 1));
    g.rig.cut(0.7); g.player.go('decorate');
    return true;
  }
  private mine(id: number) { return this.g.sim.stacks.get(this.stack)?.balls.includes(id) ?? false; }
  leave() {
    if (this.ghost) { this.g.render.scene.remove(this.ghost); this.ghost = null; this.ghostDef = ''; }
    this.hit = null; this.hovered = null; this.stack = -1; this.g.sim.movePlayer(0, 0);
  }
  /** False when there is nothing left to decorate. */
  update(dt: number, overUI: boolean): boolean {
    const g = this.g, { sim, input, rig } = g, c = rig.shot.target;
    if (!this.middle(c)) return false;
    const n = g.bagList.length, pad = input.device === 'gamepad';
    if (input.take('next') && n) { this.index = (this.index + 1) % n; this.roll = 0; g.bus.emit('uiMove', {}); }
    if (input.take('prev') && n) { this.index = (this.index + n - 1) % n; this.roll = 0; g.bus.emit('uiMove', {}); }
    this.index = clamp(this.index, 0, Math.max(0, n - 1));
    // orbit: sideways keys, right mouse drag, right stick
    let ox = 0, oy = 0;
    if (pad) { ox = input.rightStick.x * 2.2 * dt; oy = input.rightStick.y * 1.4 * dt; }
    else {
      ox = -input.move.x * 1.9 * dt; oy = input.move.y * 1.2 * dt;
      if (input.down('look')) { ox += input.look.x * 1.6; oy += input.look.y * 1.6; }
    }
    this.yaw = wrapPi(this.yaw - ox); this.pitch = clamp(this.pitch + oy, -0.3, 1.1);
    if (!overUI) this.roll += input.wheel * 0.26;
    if (input.down('rotate')) this.roll += dt * 2.6;
    const s = rig.shot; s.fov = 40; s.yaw = this.yaw; s.pitch = this.pitch; s.collide = true; s.rate = 7;
    s.dist = Math.max(2, rig.fit(this.height + 0.45, 1.4, s.fov, 0.57)); s.target.y += 0.015 * s.dist; // under the clock, above the bag
    rig.yaw = rig.view = this.yaw; rig.pitch = 0.2;

    // cursor
    if (pad) {
      if (!this.wasPad) { this.pad.x = 0; this.pad.y = 0; }
      this.pad.x = clamp(this.pad.x + input.move.x * dt * 0.95, -0.9, 0.9); this.pad.y = clamp(this.pad.y + input.move.y * dt * 1.4, -0.85, 0.92);
      this.ndc.set(this.pad.x, this.pad.y); g.input.px = ((this.pad.x + 1) / 2) * g.width; g.input.py = ((1 - this.pad.y) / 2) * g.height;
    } else this.ndc.set((input.px / g.width) * 2 - 1, 1 - (input.py / g.height) * 2);
    this.wasPad = pad;
    this.ray.setFromCamera(this.ndc, rig.cam);
    const o = this.ray.ray.origin, d = this.ray.ray.direction, def = this.def;
    let hit = overUI ? null : sim.raycastSnow(o, d, 14);
    if (hit && !this.mine(hit.ball)) hit = null;
    this.hovered = hit && hit.decor >= 0 ? hit.decor : null;
    if (!hit && !overUI && def) hit = this.nearMiss(o, d);
    if (hit && def?.slot === 'hat') hit = this.snapHat(hit) ?? hit;
    this.hit = hit;
    this.showGhost(dt, def);
    if (hit) { set3(this.look, hit.point.x, hit.point.y, hit.point.z); g.player.frame.lookAt = this.look; } else g.player.frame.lookAt = null;

    if (input.take('primary') && !overUI && def) this.stick(def);
    if (input.take('remove') && this.hovered !== null) {
      const it = sim.decor.get(this.hovered);
      if (it) { g.bag.set(it.def, (g.bag.get(it.def) ?? 0) + 1); sim.detachDecor(it.id); g.bus.emit('uiBack', {}); g.refreshBag(); this.index = Math.max(0, g.bagList.findIndex((b) => b.id === it.def)); }
    }
    this.walkKid(c);
    return true;
  }
  /** Cursor just off the edge still counts: take the closest ball to the ray and pull the ray onto it. */
  private nearMiss(o: THREE.Vector3, d: THREE.Vector3) {
    const { sim } = this.g, s = sim.stacks.get(this.stack)!;
    let best: ReturnType<typeof sim.raycastSnow> = null, bd = 0.14;
    for (const id of s.balls) {
      const b = sim.balls.get(id); if (!b) continue;
      const t = (b.pos.x - o.x) * d.x + (b.pos.y - o.y) * d.y + (b.pos.z - o.z) * d.z;
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, off = hyp(x - b.pos.x, y - b.pos.y, z - b.pos.z), e = off - b.radius;
      if (e >= bd || off < 1e-4) continue;
      const k = (b.radius * 0.93) / off, nx = b.pos.x + (x - b.pos.x) * k - o.x, ny = b.pos.y + (y - b.pos.y) * k - o.y, nz = b.pos.z + (z - b.pos.z) * k - o.z, l = hyp(nx, ny, nz);
      const h = sim.raycastSnow(o, { x: nx / l, y: ny / l, z: nz / l }, 14);
      if (h && this.mine(h.ball)) { best = h; bd = e; }
    }
    return best;
  }
  /** Hats want the crown; near enough is good enough. */
  private snapHat(hit: { ball: number; point: V3; normal: V3 }) {
    const { sim } = this.g, s = sim.stacks.get(this.stack)!, b = sim.balls.get(hit.ball)!;
    if (hit.ball !== s.balls[s.balls.length - 1] || (hit.point.y - b.pos.y) / b.radius < 0.6) return null;
    const h = sim.raycastSnow({ x: b.pos.x, y: b.pos.y + b.radius * 2 + 0.5, z: b.pos.z }, { x: 0, y: -1, z: 0 }, 3);
    return h && h.ball === b.id ? h : null;
  }
  private showGhost(dt: number, def: DecorDef | null) {
    const g = this.g;
    if ((def?.id ?? '') !== this.ghostDef) {
      if (this.ghost) g.render.scene.remove(this.ghost);
      this.ghostDef = def?.id ?? ''; this.ghost = def ? g.world.decorModel(def.id) : null; this.pop = 0;
      if (this.ghost) g.render.scene.add(this.ghost);
    }
    const o = this.ghost; if (!o) return;
    o.visible = !!this.hit; if (!this.hit) return;
    const { point: p, normal: n } = this.hit, wearer = this.wearer(def!), lift = 0.03 + 0.012 * Math.sin(performance.now() * 0.006);
    decorTransform(def!.id, wearer, p, n, this.roll, this.front(), this.tp, this.tq);
    if (def!.slot === 'neck' && def!.id !== 'scarf') this.tp.y = wearer.pos.y - wearer.radius * 0.85;
    this.tp.x += n.x * lift; this.tp.y += n.y * lift; this.tp.z += n.z * lift;
    const st = this.g.sim.stacks.get(this.stack), below = st && this.g.sim.balls.get(st.balls[st.balls.indexOf(wearer.id) - 1]);
    if (below) (o.userData.fitChest as ((r: number, d: number) => void) | undefined)?.(below.radius, wearer.pos.y - below.pos.y);
    this.pop = Math.min(1, this.pop + dt * 5);
    const k = this.pop < 0.25 ? 1 : damp(26, dt);
    this.q.slerp(this.tq, k); o.quaternion.copy(this.q); o.position.lerp(this.tp, k);
    o.scale.setScalar(decorScale(def!.id, wearer.radius) * (0.6 + 0.4 * (1 - (1 - this.pop) ** 3) + 0.1 * Math.sin(this.pop * Math.PI)));
  }
  /** Scarves and ties belong to the ball above the nearest joint, whatever ball the cursor is on. */
  private wearer(def: DecorDef) {
    const { sim } = this.g, h = this.hit!, s = sim.stacks.get(this.stack)!;
    let id = h.ball, d = 1e9;
    if (def.slot === 'neck') for (const j of s.joints) { const e = Math.abs(j.pos.y - h.point.y); if (e < d) { d = e; id = j.ball; } }
    return sim.balls.get(id)!;
  }
  /** The snowman's front: its face if it has one, else toward the camera. */
  private front(): V3 {
    const look = lookAt(this.g.sim, this.stack), f = look && facing(this.g.sim, look), a = f ?? wrapPi(this.yaw + Math.PI);
    return set3(this.fwd, Math.sin(a), 0, Math.cos(a));
  }
  private stick(def: DecorDef) {
    const g = this.g, { sim } = g, h = this.hit;
    if (!h || (g.bag.get(def.id) ?? 0) <= 0) return;
    // on a crown the sim turns things toward the kid, who is standing off to one side: aim them at the front instead
    let roll = this.roll; const cb = sim.balls.get(h.ball);
    if (cb && (def.slot === 'hat' || h.normal.y > 0.92)) { const f = this.front(), p = sim.player.pos; roll += wrapPi(Math.atan2(f.x, f.z) - Math.atan2(p.x - cb.pos.x, p.z - cb.pos.z)); }
    sim.attachDecor(def.id, h.ball, h.point, h.normal, roll);
    g.bag.set(def.id, g.bag.get(def.id)! - 1);
    const look = lookAt(sim, this.stack), b = sim.balls.get(h.ball);
    let points = def.points;
    if (look && b) {
      const dx = h.point.x - b.pos.x, dy = h.point.y - b.pos.y, dz = h.point.z - b.pos.z, l = hyp(dx, dy, dz) || 1, f = facing(sim, look);
      points = Math.round(def.points * placement(def.slot, look.balls.findIndex((q) => q.id === b.id), look.balls.length, { x: dx / l, y: dy / l, z: dz / l }, f === null ? null : wrapPi(Math.atan2(dx, dz) - f)));
      if (look.items.length >= 5) g.narrator.milestone('dressed');
    }
    g.bus.emit('decorPlaced', { id: def.id, pos: { ...h.point }, normal: { ...h.normal }, points });
    g.rig.punch(1.2); g.stats.placed++; this.pop = 0; this.roll = 0;
    g.refreshBag();
    // stay on the same item while there are more of it, else on to the next in the row
    const at = g.bagList.findIndex((e) => e.id === def.id); this.index = at >= 0 ? at : Math.min(this.index, Math.max(0, g.bagList.length - 1));
  }
  /** The kid shuffles out of the shot but stays beside it. */
  private walkKid(c: V3) {
    const g = this.g, { sim } = g, p = sim.player.pos, s = sim.stacks.get(this.stack)!, r = sim.balls.get(s.balls[0])!.radius + 0.62;
    const a = this.yaw + Math.PI + this.side * 1.25, cur = Math.atan2(p.x - c.x, p.z - c.z);
    const step = clamp(wrapPi(a - cur), -0.5, 0.5), tx = c.x + Math.sin(cur + step) * r, tz = c.z + Math.cos(cur + step) * r;
    const dx = tx - p.x, dz = tz - p.z, l = hyp(dx, dz), v = l < 0.1 ? 0 : Math.min(1.9, l * 4);
    sim.movePlayer(l ? (dx / l) * v : 0, l ? (dz / l) * v : 0);
    if (v === 0) g.player.frame.yaw = wrapPi(g.player.frame.yaw + wrapPi(Math.atan2(c.x - p.x, c.z - p.z) - g.player.frame.yaw) * 0.12);
  }
}
/** Stable catalogue order for the bag. */
export const bagOrder = (bag: Map<string, number>) => DECOR.filter((d) => (bag.get(d.id) ?? 0) > 0).map((d) => ({ id: d.id, count: bag.get(d.id)! }));
