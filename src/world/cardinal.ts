/** A cardinal that treats the birdhouse as home: hops, looks about, fluffs, and flits to the pine when the kid gets close. */
import * as THREE from 'three';
import type { V3 } from '@/core/contracts';
import { assetGroup, type Asset } from './library';
import type { Materials } from './materials';

const ease = (t: number) => t * t * (3 - 2 * t);

export function createCardinal(asset: Asset, mats: Materials, home: THREE.Vector3) {
  const object = new THREE.Group(), bird = assetGroup(asset, mats); object.name = 'cardinal'; object.add(bird);
  // home ridge, its other end, the fence behind, a pine bough
  const spots = [home.clone(), home.clone().add(new THREE.Vector3(0.05, 0, 0.13)), home.clone().add(new THREE.Vector3(-0.02, 0, -0.12)), new THREE.Vector3(home.x - 0.9, home.y + 1.75, home.z + 3.6)];
  const from = spots[0].clone(), to = spots[0].clone();
  let t = 1, dur = 0.18, arc = 0.06, wait = 1, at = 0, yaw = 2.6, yawTo = 2.6, head = 0, time = 0, away = 0;
  const go = (i: number, d: number, a: number) => { from.copy(object.position); to.copy(spots[i]); at = i; t = 0; dur = d; arc = a; yawTo = Math.atan2(to.x - from.x, to.z - from.z); };
  object.position.copy(home);
  return {
    object,
    update(dt: number, player: V3) {
      time += dt; const dist = Math.hypot(player.x - home.x, player.z - home.z);
      if (t < 1) t = Math.min(1, t + dt / dur);
      else {
        wait -= dt;
        if (dist < 1.7 && at !== 3) { go(3, 1.3, 0.7); away = 7; }
        else if (at === 3) { away = dist < 3 ? Math.max(away, 3) : away - dt; if (away <= 0) { go(0, 1.4, 0.5); wait = 1.5; } }
        else if (wait <= 0) {
          wait = 0.35 + Math.random() * 2.6;
          if (Math.random() < 0.45) go((at + 1 + ((Math.random() * 2) | 0)) % 3, 0.2, 0.07); else yawTo += (Math.random() - 0.5) * 2.2;
          head = (Math.random() - 0.5) * 0.5;
        }
      }
      const fly = dur > 0.5 && t < 1, e = ease(t);
      object.position.lerpVectors(from, to, e); object.position.y += Math.sin(Math.PI * t) * arc;
      let dy = yawTo - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yaw += dy * Math.min(1, dt * 14);
      const flap = fly ? Math.sin(time * 62) : 0, land = t >= 1 ? 0 : Math.sin(Math.PI * t);
      object.rotation.set(0, yaw, 0); bird.rotation.x = fly ? 0.35 : land * -0.25 + Math.sin(time * 1.7) * 0.02; bird.rotation.z = head * 0.35 * (t >= 1 ? 1 : 0);
      const puff = 1 + Math.max(0, Math.sin(time * 0.6)) ** 8 * 0.1;
      bird.scale.set(puff * (1 + Math.abs(flap) * 0.9), 1 + land * 0.08 - Math.abs(flap) * 0.2, puff);
    },
  };
}
