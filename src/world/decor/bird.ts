/** Small-bird idle: quick head saccades, tail flicks, weight shifts and the odd hop. Bird time is staccato, never sine-smooth. */
import * as THREE from 'three';

export function animateBird(bird: THREE.Object3D, seed: number): (dt: number) => void {
  const head = bird.getObjectByName('birdie_head'), tail = bird.getObjectByName('birdie_tail');
  let s = Math.floor(seed * 9301 + 49297) % 233280;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const from = new THREE.Vector3(), to = new THREE.Vector3(), cur = new THREE.Vector3();
  const y0 = bird.position.y;
  let t = rnd() * 5, headT = 1, nextLook = 0.4, flick = 9, nextFlick = 1.5 + rnd() * 2, hop = 9, nextHop = 4 + rnd() * 5, turn = 0, turnTo = 0;
  return (dt) => {
    t += dt;
    if ((nextLook -= dt) < 0) {
      nextLook = 0.35 + rnd() * rnd() * 2.6; headT = 0; from.copy(cur);
      to.set((rnd() - 0.5) * 0.5, (rnd() - 0.5) * 1.9, (rnd() - 0.5) * 0.7);
    }
    headT = Math.min(1, headT + dt / 0.085);
    cur.lerpVectors(from, to, headT * headT * (3 - 2 * headT));
    head?.rotation.set(cur.x, cur.y, cur.z);
    if ((nextFlick -= dt) < 0) { nextFlick = 1.2 + rnd() * 3.5; flick = 0; }
    flick += dt;
    if (tail) tail.rotation.x = -0.06 * Math.sin(t * 1.7) + (flick < 0.5 ? 0.38 * Math.sin(flick * 25) * Math.exp(-flick * 7) : 0);
    if ((nextHop -= dt) < 0) { nextHop = 5 + rnd() * 7; hop = 0; turnTo = (rnd() - 0.5) * 0.9; }
    hop += dt;
    const k = Math.min(1, hop / 0.24), air = 4 * k * (1 - k);
    if (hop < 0.24) turn += (turnTo - turn) * Math.min(1, dt * 14);
    const breath = 1 + 0.012 * Math.sin(t * 5.2), land = hop > 0.24 && hop < 0.5 ? Math.exp(-(hop - 0.24) * 16) * 0.12 : 0;
    bird.position.y = y0 + air * 0.022;
    bird.rotation.set(0.05 * Math.sin(t * 0.9), turn, 0.03 * Math.sin(t * 0.63));
    bird.scale.set(breath + land * 0.6, 1 - land + air * 0.05, breath + land * 0.6);
  };
}
