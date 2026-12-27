import type { ResultsModel, V3 } from '../core/contracts';
import { groundHeight } from '../core/terrain';
import type { Game } from './game';
import { facing, lookAt, nameFor, scoreStack, starsFor, survivalFactor, type Score } from './score';
import { clamp, distXZ, hyp, lerp, set3, smooth, v3, wrapPi } from './util';

const NIGHT = 20;

/** The parts of the show where the player is not driving: title drift, intro sweep, photo, the melt, the verdict. */
export class Sequences {
  t = 0;
  // photo and survival
  stack = -1; private ids: number[] = []; score: Score | null = null; name = ''; photoHour = 0; private mass0 = 1; private height0 = 1;
  private yaw = 0; private dist = 4; private centre = v3(); private size = { h: 1, w: 0.6, y0: 0 };
  hour = 0; health = 1; fellAt = -1; private after = 0; private snapped = false; private flat = false;
  results: ResultsModel | null = null;
  constructor(private g: Game) {}

  // ── title
  titleCam(dt: number) {
    const g = this.g, s = g.rig.shot, b = g.titleSpot; this.t += dt;
    const a = Math.sin(this.t * 0.075) * 0.5;
    s.yaw = Math.PI - 0.15 + a; s.pitch = 0.09 + 0.05 * Math.sin(this.t * 0.11 + 1); s.fov = 38; s.collide = true; s.rate = 3;
    s.dist = g.phase === 'daySelect' ? 5.1 : 4.5 + 0.35 * Math.sin(this.t * 0.09);
    // leave the left of the frame to the menu
    const rx = -Math.cos(s.yaw), rz = Math.sin(s.yaw), off = g.phase === 'daySelect' ? 0 : -0.7;
    set3(s.target, b.x + rx * off, b.y + 0.82, b.z + rz * off);
    const p = g.sim.player.pos, f = g.player.frame, c = g.rig.cam.position;
    set3(f.pos, p.x, p.y, p.z); f.speed = 0; f.ball = null; f.effort = 0; f.stamina = 1; f.snowDepth = g.sim.player.snowDepth; f.lookAt = null;
    f.yaw = Math.atan2(c.x - p.x, c.z - p.z); f.anim = this.t % 9 < 3.4 ? 'wave' : 'idle';
  }

  // ── intro: down from the sky to behind the kid
  introCam(dt: number): boolean {
    const g = this.g, s = g.rig.shot, p = g.sim.player.pos; this.t += dt;
    const k = smooth(0, 1, this.t / 2.8);
    set3(s.target, p.x, p.y + lerp(1.6, 1.05, k), p.z);
    s.yaw = g.rig.yaw + (1 - k) * 1.5; s.pitch = lerp(0.62, g.rig.pitch, k); s.dist = lerp(13, 3.5, k); s.fov = lerp(44, 52, k); s.collide = true; s.rate = 20;
    return this.t > 2.8;
  }

  // ── photo
  private measure() {
    const { sim } = this.g, look = lookAt(sim, this.stack);
    if (!look) return false;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    const grow = (p: V3, r: number, up = r) => { x0 = Math.min(x0, p.x - r); x1 = Math.max(x1, p.x + r); z0 = Math.min(z0, p.z - r); z1 = Math.max(z1, p.z + r); y0 = Math.min(y0, p.y - r); y1 = Math.max(y1, p.y + up); };
    for (const b of look.balls) grow(b.pos, b.radius);
    for (const i of look.items) grow(i.pos, 0.1, 0.3);
    set3(this.centre, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.size.h = y1 - y0; this.size.w = hyp(x1 - x0, z1 - z0) * 0.8; this.size.y0 = y0;
    return true;
  }
  beginPhoto(stack: number): boolean {
    const g = this.g, { sim } = g; this.stack = stack;
    if (!this.measure()) return false;
    const st = sim.stacks.get(stack)!, look = lookAt(sim, stack)!;
    this.t = 0; this.snapped = false; this.ids = [...st.balls]; this.score = scoreStack(sim, stack); this.name = nameFor(sim, stack);
    this.photoHour = g.day.hour; this.mass0 = st.mass; this.height0 = st.height; this.results = null; this.flat = g.day.hour >= g.day.config.endHour - 0.01;
    const f = facing(sim, look), cam = g.rig.cam.position, c = this.centre;
    // camera looks back at the face; without a face, stay on the side the player is on
    const prefer = f !== null ? wrapPi(f + Math.PI) : Math.atan2(c.x - cam.x, c.z - cam.z);
    const kid = 0.62, wide = this.size.w + kid * 2 + 0.5;
    this.dist = g.rig.fit(Math.max(this.size.h, 1.35) + 0.25, wide, 34, 0.74);
    this.yaw = g.rig.bestYaw(sim, c, this.dist, 0.05, prefer, (id) => this.ids.includes(id));
    // the kid poses next to it, on the camera's right, turned to us
    const base = sim.balls.get(st.balls[0])!, side = this.size.w / 2 + 0.42, rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
    const kx = base.pos.x + rx * Math.max(side, base.radius + 0.42) - Math.sin(this.yaw) * 0.15, kz = base.pos.z + rz * Math.max(side, base.radius + 0.42) - Math.cos(this.yaw) * 0.15;
    sim.movePlayer(0, 0); sim.teleportPlayer(kx, kz, wrapPi(this.yaw + Math.PI));
    g.rig.cut(1.1);
    return true;
  }
  /** True when the picture is taken and admired. */
  photo(dt: number): boolean {
    const g = this.g, s = g.rig.shot, f = g.player.frame, p = g.sim.player.pos; this.t += dt; this.measure();
    const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw), kid = Math.max(this.size.h, 1.35);
    set3(s.target, this.centre.x + rx * 0.3, this.size.y0 + kid * 0.5, this.centre.z + rz * 0.3);
    s.yaw = this.yaw; s.pitch = 0.04; s.fov = 34; s.dist = this.dist * (1 - 0.03 * clamp(this.t / 3)); s.collide = true; s.rate = 8;
    set3(f.pos, p.x, p.y, p.z); f.speed = 0; f.ball = null; f.effort = 0; f.lookAt = null; f.yaw = wrapPi(this.yaw + Math.PI); f.anim = 'photo';
    g.render.setFocus(this.dist, 0.55 * clamp(this.t));
    if (this.t > 1.9 && !this.snapped) {
      this.snapped = true;
      g.photoTex?.dispose(); g.photoTex = g.render.capture(1024, 768);
      g.render.flash(1); g.bus.emit('photo', {}); g.narrator.show(['Click!', this.flat ? 'Out of daylight. Now it stands alone.' : 'Now see how long it stands.', 'good']);
    }
    return this.t > 3.5;
  }

  // ── survival: the afternoon in under half a minute
  beginSurvival() {
    const g = this.g; this.t = 0; this.after = 0; this.fellAt = -1; this.health = 1; this.hour = g.day.hour;
    g.rig.cut(1.4);
  }
  survival(dt: number): boolean {
    const g = this.g, { sim } = g, s = g.rig.shot, f = g.player.frame, p = sim.player.pos; this.t += dt;
    const standing = this.fellAt < 0, left = NIGHT - this.photoHour, rate = clamp(left / 24, 0.12, 0.45);
    // ease in; after the fall, linger while time almost stops
    this.hour = Math.min(NIGHT, this.hour + dt * rate * (standing ? smooth(0, 1.5, this.t) : 0.08));
    const st = this.current();
    if (st) this.track(st.balls, dt);
    this.health = st ? clamp((st.height / this.height0) * 0.6 + (st.mass / this.mass0) * 0.4) * clamp(0.35 + st.stability * 1.3, 0.35, 1) : 0;
    if (standing && this.isDown(st)) { this.fellAt = this.hour; g.rig.shake(0.7); g.narrator.quip(); g.player.go('sad'); }
    const k = smooth(0, 1, this.t / 26);
    s.yaw = this.yaw + (standing ? 1 : 0.98) * (k * 2.5 - 0.0); s.pitch = 0.1 + 0.12 * Math.sin(k * Math.PI); s.fov = 36; s.collide = true; s.rate = 3;
    s.dist = this.dist * lerp(1.08, 1.28, Math.sin(k * Math.PI));
    s.target.x = this.centre.x; s.target.z = this.centre.z; s.target.y = groundHeight(this.centre.x, this.centre.z) + Math.max(0.5, this.height0 * 0.52) + 0.075 * s.dist; // the clock takes the top
    set3(f.pos, p.x, p.y, p.z); f.speed = 0; f.ball = null; f.effort = 0;
    f.yaw = Math.atan2(this.centre.x - p.x, this.centre.z - p.z); f.lookAt = this.centre; f.anim = standing ? (this.t % 8 > 6.2 ? 'cheer' : 'idle') : 'sad';
    g.render.setFocus(s.dist, 0.3);
    if (this.fellAt >= 0 || this.hour >= NIGHT) this.after += dt;
    return this.after > (this.fellAt >= 0 ? 2.8 : 1.4);
  }
  private track(balls: number[], dt: number) {
    const b = this.g.sim.balls.get(balls[0]); if (!b) return;
    const k = 1 - Math.exp(-2 * dt); this.centre.x += (b.pos.x - this.centre.x) * k; this.centre.z += (b.pos.z - this.centre.z) * k;
  }
  /** What still stands on the base ball, whatever id the stack has now. */
  private current() { for (const s of this.g.sim.stacks.values()) if (s.balls[0] === this.ids[0]) return s; return null; }
  private isDown(st: ReturnType<Sequences['current']>) {
    if (!st) return true;
    if (!st.balls.includes(this.ids[this.ids.length - 1])) return true; // the head is the snowman
    return st.mass < this.mass0 * 0.42 || st.height < this.height0 * 0.5;
  }

  // ── results
  finish(): ResultsModel {
    const g = this.g, s = this.score!, hour = this.fellAt >= 0 ? this.fellAt : NIGHT, m = survivalFactor(hour), total = Math.round((s.total * m) / 10) * 10;
    const day = g.day.config, stars = starsFor(total, day.goals), old = g.save.best[day.id], newBest = !old || total > old.score;
    if (newBest) { g.save.best[day.id] = { score: total, stars: Math.max(stars, old?.stars ?? 0) }; g.persist(); }
    const clock = `${((Math.floor(hour) + 11) % 12) + 1}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;
    // the card has room for six rows, two of them for bonuses, and the rows should add up to the total
    const bonus = [...s.bonuses].sort((a, b) => b.points - a.points), rest = bonus.length > 2 ? bonus.splice(1) : [];
    if (rest.length) bonus.push({ ...rest[0], label: `${rest.length} more nice touches`, points: rest.reduce((a, b) => a + b.points, 0) });
    const lines: ResultsModel['lines'] = [
      { label: 'Size', value: `${s.height.toFixed(2)} m, ${Math.round(s.mass)} kg`, points: s.size },
      { label: 'Build', value: buildWord(s), points: s.build },
      { label: 'Style', value: s.placed ? `${s.placed} thing${s.placed > 1 ? 's' : ''} on it` : 'Au naturel', points: Math.max(0, s.style - s.bonuses.reduce((a, b) => a + b.points, 0)) },
      ...bonus.map((b) => ({ label: b.label, value: 'Bonus', points: b.points })),
      { label: this.fellAt >= 0 ? `Stood until ${clock}` : 'Still standing at 8', value: `x${m.toFixed(2)}`, points: total - s.total },
    ];
    this.results = { name: this.name, stars, total, newBest, height: s.height, mass: s.mass, survivedUntil: hour, lines, photo: g.photoTex };
    return this.results;
  }
  resultsCam(dt: number) {
    const g = this.g, s = g.rig.shot, p = g.sim.player.pos, f = g.player.frame; this.t += dt;
    s.yaw = wrapPi(s.yaw + dt * 0.05); s.pitch = 0.14; s.rate = 2; s.fov = 38; s.collide = true; s.dist = this.dist * 1.1;
    set3(f.pos, p.x, p.y, p.z); f.speed = 0; f.lookAt = null; f.ball = null;
    f.anim = (this.results?.stars ?? 0) > 0 ? (this.t % 5 < 1.6 ? 'cheer' : 'idle') : this.t < 2 ? 'sad' : 'idle';
    if (distXZ(p, g.rig.cam.position) > 0.1) f.yaw = Math.atan2(g.rig.cam.position.x - p.x, g.rig.cam.position.z - p.z);
  }
}
function buildWord(s: Score) {
  const q = s.build / 1500;
  return q > 0.85 ? 'Engineer-grade' : q > 0.65 ? 'Solid work' : q > 0.45 ? 'Holds together' : q > 0.25 ? 'A bit wonky' : 'Structurally brave';
}
