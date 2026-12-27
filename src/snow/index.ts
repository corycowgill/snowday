/** Everything made of snow, everything stuck in it, and everything that comes off it. Reads the sim, never writes it. */
import * as THREE from 'three';
import type { Ball, CreateSnowView, PlacementPreview, SimApi } from '@/core/contracts';
import { SURF_N } from '@/core/ballSurface';
import type { DayState } from '@/core/day';
import { groundHeight, groundNormal } from '@/core/terrain';
import { BallView, clamp01 } from './ballView';
import { shared } from './ballMaterial';
import { DecorView } from './decorView';
import { Effects } from './effects';
import { Ghost } from './ghost';
import { Lumps, Splats } from './lumps';
import { depthSeen } from './noise3d';
import { Particles } from './particles';
import { SurfaceTex } from './surfaceTex';
import { PlankView } from './plank';
import { Drops, Puddle, reflSphere, reflUniforms, setReflections } from './water';

const follow = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const DUMMY: Ball = {
  id: 0, state: 'stacked', radius: 0.01, mass: 1, density: 300, wetness: 0.03, packing: 0, roundness: 1, integrity: 1, crack: 0, dirt: 0,
  pos: { x: 0, y: -50, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, surface: new Float32Array(SURF_N).fill(1), surfaceVersion: 0, stack: -1, index: 0, meltRate: 0, puddle: 0,
};

export const createSnowView: CreateSnowView = async (render, world, bus) => {
  const views = new Map<number, BallView>(), glow = new Map<number, number>();
  let field: SimApi['field'] | null = null, refDepth = 0.26;
  const floor = (x: number, z: number) => groundHeight(x, z) + (field ? depthSeen(field.sample(x, z).depth, refDepth) : 0);
  SurfaceTex.half = !render.renderer.extensions.has('OES_texture_float_linear');
  const particles = new Particles(render), splats = new Splats(render);
  const lumps = new Lumps(render, (c) => { if (c.radius > 0.03) fx.splat(c.pos.x, c.pos.z, c.radius * 1.9); });
  const drops = new Drops(render, (x, y, z, s, v) => fx.land(x, y, z, s, v));
  const fx = new Effects(bus, particles, splats, drops, views); fx.floor = floor;
  const puddles = Array.from({ length: 3 }, () => new Puddle(render));
  fx.inPuddle = (x, z) => puddles.some((p) => p.radius > 0.06 && Math.hypot(x - p.x, z - p.z) < p.radius * 1.15);
  const decor = new DecorView(render, world), ghost = new Ghost(render), plank = new PlankView(render, world);
  let ghostP: PlacementPreview | null = null, ghostR = 0.2, hiBall: number | null = null, hour = -1, dayId = '';
  const crown = new THREE.Vector3(), gn = { x: 0, y: 1, z: 0 };

  {
    // compile everything up front so the first ball, crumb or drip never hitches
    const dummy = new BallView(render, DUMMY); dummy.animate(0.016, 0); dummy.finish(null, 0, null, 0, 0);
    const hidden: THREE.Object3D[] = [];
    render.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    // the program key depends on the bound target, and the scene is drawn into a linear one (render/post.ts)
    const r = render.renderer, rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    try {
      r.setRenderTarget(rt); const ready = r.compileAsync(render.scene, render.camera); r.setRenderTarget(null);
      await ready;
    } catch { /* compiles lazily instead */ } finally { r.setRenderTarget(null); rt.dispose(); }
    for (const o of hidden) o.visible = false;
    dummy.dispose(render.scene);
  }

  /** where the snow meets a ball's foot. The shader adds the field's own depth to this, so only the plane is kept here */
  const footing = (v: BallView) => {
    const { x, z } = v.center, R = v.radius, bottom = v.center.y - v.reach(0, -1, 0); let s = 0;
    for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.4; s += floor(x + Math.cos(a) * R * 0.95, z + Math.sin(a) * R * 0.95) / 4; }
    const lift = Math.min(0, bottom + R * 0.4 - s);
    groundNormal(x, z, gn); v.slopeX = -gn.x / gn.y; v.slopeZ = -gn.z / gn.y;
    v.groundY = groundHeight(x, z) + lift - 0.008;
    return s + lift;
  };

  /** snow depth the meltwater settles at: a low percentile round the foot, so it never sits on top of a heap */
  const ring = new Float32Array(8);
  const poolDepth = (x: number, z: number, r: number) => {
    for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.2, k = r * (i % 2 ? 0.75 : 1.1), X = x + Math.cos(a) * k, Z = z + Math.sin(a) * k; ring[i] = floor(X, Z) - groundHeight(X, Z); }
    ring.sort(); return (ring[2] + ring[3]) / 2;
  };

  const syncBalls = (sim: SimApi, dt: number) => {
    for (const b of sim.balls.values()) {
      let v = views.get(b.id);
      if (v && v.ball !== b) { v.dispose(render.scene); views.delete(b.id); v = undefined; } // sim.reset() reuses ids
      if (!v) { views.set(b.id, v = new BallView(render, b)); fx.wet = b.wetness; }
      v.ball = b; v.seen = 1;
    }
    for (const [id, v] of views) { if (!v.seen) { v.dispose(render.scene); views.delete(id); } v.seen = 0; }
    for (const v of views.values()) if (v.ball.state !== 'stacked' || !sim.stacks.has(v.ball.stack)) v.animate(dt, 0);
    // bottom-up, so sag and squash travel to the balls above
    for (const s of sim.stacks.values()) {
      // the yard melts away under the base faster than the sim lowers it: keep it resting on what is drawn
      const b0 = views.get(s.balls[0]);
      if (b0) { const c = b0.center, gap = floor(c.x, c.z) - 0.01 - (b0.ball.pos.y - b0.simReach(0, -1, 0)); b0.settle = follow(b0.settle, Math.min(0, gap), 3, dt); }
      let drop = b0?.settle ?? 0;
      for (let i = 0; i < s.balls.length; i++) {
        const v = views.get(s.balls[i]); if (!v || v.ball.state !== 'stacked') continue;
        drop = v.animate(dt, drop);
        const j = i > 0 ? s.joints[i - 1] : null; if (!j) continue;
        const m = Math.min(v.radius, views.get(s.balls[i - 1])?.radius ?? v.radius);
        v.jointK = follow(v.jointK, m * (0.07 + 0.2 * j.collar + 0.12 * Math.max(v.sag, v.glaze * 0.4)), 7, dt);
      }
    }
    for (const v of views.values()) {
      const b = v.ball, on = b.state === 'pushed' || b.state === 'free' || (b.state === 'stacked' && b.index === 0);
      v.groundK = follow(v.groundK, on ? v.radius * (b.state === 'stacked' ? 0.14 + 0.8 * v.sag : 0.03 + 0.1 * clamp01(sim.field.sample(b.pos.x, b.pos.z).depth / 0.1)) : 0, on ? 5 : 25, dt);
      if (v.groundK < 0.004) v.groundK = on ? 0.004 : 0;
      if (on) v.floorY = footing(v);
      if (on && b.puddle > 0.02) v.pool = poolDepth(v.center.x, v.center.z, b.puddle);
    }
  };
  const writeBalls = (sim: SimApi, dt: number) => {
    let nr = 0;
    for (const v of views.values()) {
      const b = v.ball, h = follow(glow.get(b.id) ?? 0, hiBall === b.id ? 1 : 0, 9, dt);
      if (h > 0.003) glow.set(b.id, h); else glow.delete(b.id);
      const st = b.state === 'stacked' ? sim.stacks.get(b.stack) : undefined;
      const lo = st && b.index > 0 ? views.get(st.balls[b.index - 1]) : undefined, up = st ? views.get(st.balls[b.index + 1]) : undefined;
      v.finish(lo ?? null, v.jointK, up ?? null, up?.jointK ?? 0, h);
      if (st) reflSphere(nr++, v.center.x, v.center.y, v.center.z, v.radius);
      // the slumped skirt needs its own mirror image, or a strip of sky shows between rim and reflection
      if (st && b.index === 0 && v.sag > 0.05) reflSphere(nr++, v.center.x, v.floorY - 0.02, v.center.z, v.radius * (0.92 + 0.12 * v.sag) + v.groundK * 0.36);
    }
    setReflections(nr);
  };

  return {
    update(dt: number, sim: SimApi, day: DayState) {
      dt = Math.min(dt, 0.1); field = sim.field; refDepth = day.config.snowDepth; fx.day = day;
      if (day.config.id !== dayId || day.hour < hour - 0.5) { dayId = day.config.id; splats.clear(); hour = day.hour; }
      const dh = Math.max(0, day.hour - hour), pace = (day.config.endHour - day.config.startHour) / day.config.durationSec; hour = day.hour;
      if (dt > 0) fx.rush = follow(fx.rush, Math.min(30, Math.max(1, dh / dt / pace)), 2, dt);
      shared.uFlow.value += dt * Math.min(4, Math.sqrt(fx.rush)); reflUniforms.uWT.value += dt;

      syncBalls(sim, dt);
      decor.update(dt, sim, views);
      writeBalls(sim, dt);

      let i = 0;
      for (const v of views.values()) {
        if (v.ball.index !== 0 || v.ball.puddle < 0.02 || i >= puddles.length || v.ball.state !== 'stacked') continue;
        puddles[i++].update(dt, v.center.x, v.center.z, v.ball.puddle, v.seed, v.pool);
      }
      for (; i < puddles.length; i++) puddles[i].update(dt, puddles[i].x, puddles[i].z, 0, 0, 0);

      fx.wet = follow(fx.wet, clamp01(sim.field.sample(sim.player.pos.x, sim.player.pos.z).wetness), 2, dt);
      lumps.begin(); lumps.addDebris(sim.debris); fx.update(dt, sim, lumps); lumps.end();
      drops.update(dt); splats.update(particles.time); particles.update(dt);

      const st = ghostP && ghostP.stack >= 0 ? sim.stacks.get(ghostP.stack) : undefined, top = st && views.get(st.balls[st.balls.length - 1]);
      ghost.update(dt, ghostP, ghostR, top ? crown.set(top.center.x, top.center.y + top.reach(0, 1, 0), top.center.z) : null);
      plank.update(sim, views);
    },
    setGhost(p, radius) { ghostP = p; ghostR = radius; },
    highlight(ball) { hiBall = ball; },
  };
};
