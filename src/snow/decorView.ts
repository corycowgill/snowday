/** Draws every sim decoration on the *rendered* snow surface: spring pop-in, sockets, and a tired droop as grip goes. */
import * as THREE from 'three';
import type { DecorInstance, RenderApi, SimApi, WorldView } from '@/core/contracts';
import { DECOR_META, decorScale } from '@/world/decor/meta';
import type { BallView } from './ballView';

/** hole radius, m; missing = no socket (hats, wraps) */
const SOCKET: Record<string, number> = { carrot: 0.031, coal: 0.031, button: 0.031, pebble: 0.022, stick: 0.019, broom: 0.019, pipe: 0.017, umbrella: 0.018, pinecone: 0.032, bowtie: 0.03 };
const INSTANCED = new Set(['coal', 'button', 'pebble', 'pinecone']), CAP = 16;

const HAND = new THREE.Vector3(...(DECOR_META.stick.anchors!.hand));   // where a mitten sits, model space

interface Item { inst: DecorInstance; obj: THREE.Object3D | null; age: number; seen: number; droop: number; s: number; fitR: number; fitD: number; gloved: boolean }
interface Batch { parts: { mesh: THREE.InstancedMesh; local: THREE.Matrix4 }[]; n: number }
const P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), M = new THREE.Matrix4(), MM = new THREE.Matrix4();
const N = new THREE.Vector3(), T = new THREE.Vector3(), R = new THREE.Quaternion(), D = new THREE.Vector3();

export class DecorView {
  private items = new Map<number, Item>(); private batches = new Map<string, Batch>(); private frame = 0;
  constructor(private r: RenderApi, private world: WorldView) {}
  private batch(def: string): Batch {
    let b = this.batches.get(def); if (b) return b;
    b = { parts: [], n: 0 };
    const src = this.world.decorModel(def); src.position.set(0, 0, 0); src.quaternion.identity(); src.updateMatrixWorld(true);
    src.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const im = new THREE.InstancedMesh(m.geometry, m.material, CAP);
      im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.count = 0; this.r.scene.add(im);
      b!.parts.push({ mesh: im, local: m.matrixWorld.clone() });
    });
    this.batches.set(def, b); return b;
  }
  /** call after balls are animated and before their uniforms are written (sockets) */
  update(dt: number, sim: SimApi, views: Map<number, BallView>) {
    this.frame++;
    for (const b of this.batches.values()) b.n = 0;
    for (const inst of sim.decor.values()) {
      let it = this.items.get(inst.id);
      if (it && it.inst !== inst) { if (it.obj) this.r.scene.remove(it.obj); this.items.delete(inst.id); it = undefined; } // sim.reset() reuses ids
      if (!it) {
        const obj = INSTANCED.has(inst.def) ? null : this.world.decorModel(inst.def);
        if (obj) { obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; }); this.r.scene.add(obj); }
        this.items.set(inst.id, it = { inst, obj, age: 0, seen: 0, droop: 0, s: 1, fitR: 0, fitD: 0, gloved: false });
      }
      it.inst = inst; it.seen = this.frame; it.age += dt;
      this.pose(it, dt, views.get(inst.ball));
      if (it.obj) this.hooks(it, dt, sim, views);
    }
    for (const [id, it] of this.items) if (it.seen !== this.frame) { if (it.obj) this.r.scene.remove(it.obj); this.items.delete(id); }
    for (const b of this.batches.values()) for (const p of b.parts) { p.mesh.count = b.n; p.mesh.visible = b.n > 0; p.mesh.instanceMatrix.needsUpdate = true; }
  }
  /** per-prop behaviour documented in docs/notes-decor.md */
  private hooks(it: Item, dt: number, sim: SimApi, views: Map<number, BallView>) {
    const o = it.obj!, u = o.userData;
    u.update?.(dt);
    if (u.fitChest) {
      const v = views.get(it.inst.ball), st = v && sim.stacks.get(v.ball.stack), lo = st && v.ball.index > 0 ? views.get(st.balls[v.ball.index - 1]) : undefined;
      if (v && lo) {
        const r = lo.radius, d = v.center.distanceTo(lo.center);
        if (Math.abs(r - it.fitR) + Math.abs(d - it.fitD) > 0.002) { it.fitR = r; it.fitD = d; u.fitChest(r, d); }
      }
    }
    if (u.setGloved) {
      P.copy(HAND).multiply(o.scale).applyQuaternion(o.quaternion).add(o.position); let on = false;
      for (const m of sim.decor.values()) if (m.def === 'mitten' && Math.hypot(m.pos.x - P.x, m.pos.y - P.y, m.pos.z - P.z) < 0.14) on = true;
      if (on !== it.gloved) u.setGloved(it.gloved = on);
    }
  }
  private pose(it: Item, dt: number, v: BallView | undefined) {
    const d = it.inst;
    P.set(d.pos.x, d.pos.y, d.pos.z); Q.set(d.quat.x, d.quat.y, d.quat.z, d.quat.w);
    // press-in: overshoots deep, then the snow pushes back
    const a = it.age, sp = a > 1.2 ? 1 : 1 - Math.exp(-a * 9) * Math.cos(a * 24);
    if (v) {
      it.s = decorScale(d.def, v.radius);
      N.set(0, 1, 0).applyQuaternion(Q);
      D.set(d.pos.x - v.ball.pos.x, d.pos.y - v.ball.pos.y, d.pos.z - v.ball.pos.z);
      const L = D.length();
      if (L > v.ball.radius * 0.4) {
        // sim radius -> rendered radius along this direction
        D.divideScalar(L);
        const now = v.reach(D.x, D.y, D.z), len = L + now - v.simReach(D.x, D.y, D.z);
        const rel = v.relief(D.x * now, D.y * now, D.z * now, N.y);
        P.copy(v.center).addScaledVector(D, len).addScaledVector(N, rel);
      } else P.set(d.pos.x, d.pos.y + v.shiftY, d.pos.z);
      const out = (1 - sp) * 0.05; P.addScaledVector(N, out);
      const sock = SOCKET[d.def];
      it.droop += (Math.pow(1 - Math.min(1, Math.max(0, d.grip)), 1.6) - it.droop) * (1 - Math.exp(-dt * 2.5));
      if (sock && it.droop > 0.01) {
        // the socket melts out: it nods toward the ground and creeps down the wet face
        T.set(0, -1, 0).addScaledVector(N, N.y); const steep = T.length();
        if (steep > 0.05) {
          T.divideScalar(steep); P.addScaledVector(T, it.droop * 0.035 * steep);
          R.setFromAxisAngle(D.crossVectors(N, T).normalize(), it.droop * 0.75 * steep); Q.premultiply(R);
        }
      }
      if (sock) {
        const press = Math.min(1, a * 7), k = 1 + it.droop * 0.55;
        v.addSocket(P.x - N.x * out, P.y - N.y * out, P.z - N.z * out, sock * k, sock * 0.17 * press * (1 - 0.6 * v.glaze), sock * 0.4 * press, press * (0.75 + 0.2 * it.droop));
      }
    }
    S.setScalar(it.s * Math.max(0.05, 0.35 + 0.65 * sp));
    if (it.obj) { it.obj.position.copy(P); it.obj.quaternion.copy(Q); it.obj.scale.copy(S); return; }
    const b = this.batch(d.def); if (b.n >= CAP) return;
    M.compose(P, Q, S);
    for (const p of b.parts) p.mesh.setMatrixAt(b.n, MM.multiplyMatrices(M, p.local));
    b.n++;
  }
}
