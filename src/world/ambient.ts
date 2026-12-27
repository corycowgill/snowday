/** Small life: chimney smoke, meltwater dripping off icicles, boughs letting go of their snow. Three draws, no allocation. */
import * as THREE from 'three';
import type { RenderApi, V3 } from '@/core/contracts';
import type { DayState } from '@/core/day';
import { groundHeight } from '@/core/terrain';
import type { Materials } from './materials';

const PUFFS = 13, DROPS = 96, CLODS = 150;

function smoke(render: RenderApi, mats: Materials, at: THREE.Vector3[]) {
  const n = Math.max(1, at.length) * PUFFS, g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const o = new Float32Array(n * 3), s = new Float32Array(n * 3);
  at.forEach((p, i) => { for (let k = 0; k < PUFFS; k++) { const j = i * PUFFS + k; o.set([p.x, p.y, p.z], j * 3); s.set([k / PUFFS, (Math.sin(j * 91.7) * 43758.5) % 1, Math.hypot(p.x, p.z) > 27 ? 1.5 : 1], j * 3); } });
  g.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 3)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 3)); g.instanceCount = at.length * PUFFS;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: mats.textures.smoke }, uTime: render.uniforms.uTime, uSunColor: render.uniforms.uSunColor, uSkyColor: render.uniforms.uSkyColor, uSunDir: render.uniforms.uSunDir },
    vertexShader: /* glsl */`attribute vec3 aO, aS; uniform float uTime; varying vec2 vUv; varying float vA; varying vec2 vR;
      void main(){
        float t = fract(aS.x + uTime * .062), r = abs(aS.y), e = 1. - (1. - t) * (1. - t);
        vec3 c = aO + vec3(.25 * sin(uTime * .3 + t * 5.) * t + t * t * 2.6, e * 3.4 + .1, t * t * .9 + .2 * sin(uTime * .23 + t * 7. + r * 3.) * t) * aS.z;
        float size = (.13 + 1.05 * pow(t, .8)) * aS.z, a = r * 6.28 + t * 1.1 * (r > .5 ? 1. : -1.);
        vec4 mv = viewMatrix * vec4(c, 1.); vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy; mv.xy += q * size;
        vR = position.xy; float k = floor(r * 3.99);
        vUv = (position.xy * .48 + .5 + vec2(mod(k, 2.), floor(k * .5))) * .5;
        vA = smoothstep(0., .07, t) * pow(1. - t, 1.5) * .42; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`uniform sampler2D map; uniform vec3 uSunColor, uSkyColor, uSunDir; varying vec2 vUv, vR; varying float vA;
      void main(){ vec4 t = texture2D(map, vUv); vec3 sv = (viewMatrix * vec4(uSunDir, 0.)).xyz;
        float l = .5 + .5 * dot(normalize(vec3(vR, .6)), sv);
        gl_FragColor = vec4((uSunColor * l * .24 + uSkyColor * .55) * (t.r * .6 + .3), t.a * vA); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.name = 'env:smoke'; mesh.visible = at.length > 0;
  return mesh;
}

export function createAmbient(render: RenderApi, mats: Materials, anchors: Record<string, THREE.Vector3[]>) {
  const object = new THREE.Group(); object.name = 'ambient';
  object.add(smoke(render, mats, anchors.smoke ?? []));
  const tips = anchors.drip ?? [], boughs = anchors.bough ?? [];
  const M = new THREE.Matrix4(), hide = new THREE.Matrix4().makeScale(0, 0, 0);

  const dropMat = new THREE.MeshStandardMaterial({ color: 0xbfe0f2, roughness: 0.05, transparent: true, opacity: 0.85, envMapIntensity: 2.5, emissive: 0x9cc4e6, emissiveIntensity: 0.25 });
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 5, 4), dropMat, DROPS);
  const cg = new THREE.IcosahedronGeometry(1, 0), cap = new Uint8Array(cg.attributes.position.count * 4);
  for (let i = 0; i < cap.length; i += 4) { cap[i] = 255; cap[i + 1] = 60; }
  cg.setAttribute('normal', cg.attributes.position.clone());
  cg.setAttribute('aCap', new THREE.BufferAttribute(cap, 4, true));
  const clods = new THREE.InstancedMesh(cg, mats.get('snowcap'), CLODS);
  for (const [m, n] of [[drops, DROPS], [clods, CLODS]] as const) { m.frustumCulled = false; for (let i = 0; i < n; i++) m.setMatrixAt(i, hide); object.add(m); }
  drops.name = 'env:drips'; clods.name = 'env:boughfall'; clods.castShadow = true;

  // state: x y z vy phase(grow) tip
  const D = new Float32Array(DROPS * 6), C = new Float32Array(CLODS * 8);   // clod: x y z vx vy vz size life
  for (let i = 0; i < DROPS; i++) D[i * 6 + 5] = -1;
  let nextFall = 6, clodHead = 0;
  const near = { x: 0, z: 0 };

  function shed(p: THREE.Vector3) {
    for (let k = 0; k < 26; k++) {
      const i = clodHead++ % CLODS, o = i * 8, a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 0.32, big = k < 7;
      C[o] = p.x + Math.cos(a) * r; C[o + 1] = p.y + Math.random() * 0.12; C[o + 2] = p.z + Math.sin(a) * r;
      C[o + 3] = Math.cos(a) * 0.35 * Math.random(); C[o + 4] = -Math.random() * 0.6; C[o + 5] = Math.sin(a) * 0.35 * Math.random();
      C[o + 6] = big ? 0.045 + Math.random() * 0.06 : 0.01 + Math.random() * 0.022; C[o + 7] = 2.6;
    }
  }
  return {
    object, shed,
    update(dt: number, day: DayState, player: V3) {
      near.x = player.x; near.z = player.z;
      const active = tips.length ? Math.min(DROPS, Math.round(Math.max(0, day.thaw - 0.12) * 1.25 * DROPS)) : 0;
      for (let i = 0; i < DROPS; i++) {
        const o = i * 6;
        if (D[o + 5] < 0) {
          if (i >= active) continue;
          const t = (Math.random() * tips.length) | 0, p = tips[t]; D[o] = p.x; D[o + 1] = p.y; D[o + 2] = p.z; D[o + 3] = 0; D[o + 4] = -Math.random() * 3; D[o + 5] = t;
        }
        const g = (D[o + 4] += dt * (0.5 + day.thaw)); let s = 0;
        if (g < 0) { drops.setMatrixAt(i, hide); continue; }
        if (g < 1) s = 0.011 * Math.sqrt(g);
        else {
          s = 0.011; D[o + 3] -= 9.8 * dt; D[o + 1] += D[o + 3] * dt;
          if (D[o + 1] < groundHeight(D[o], D[o + 2]) + 0.12) { D[o + 5] = -1; drops.setMatrixAt(i, hide); continue; }
        }
        M.makeScale(s, s * (1 + Math.min(1.6, -D[o + 3] * 0.3)), s).setPosition(D[o], D[o + 1] - s, D[o + 2]); drops.setMatrixAt(i, M);
      }
      drops.instanceMatrix.needsUpdate = true;

      nextFall -= dt;
      if (nextFall < 0 && boughs.length) {
        nextFall = (day.thaw > 0.3 ? 2.2 : 11) * (0.5 + Math.random());
        // pick the best of a few so most falls happen where the player might see them
        let best = boughs[0], bd = 1e9;
        for (let k = 0; k < 4; k++) { const b = boughs[(Math.random() * boughs.length) | 0], d = Math.abs(Math.hypot(b.x - near.x, b.z - near.z) - 7); if (d < bd) { bd = d; best = b; } }
        shed(best);
      }
      for (let i = 0; i < CLODS; i++) {
        const o = i * 8; if (C[o + 7] <= 0) continue;
        C[o + 7] -= dt; const s = C[o + 6], drag = s < 0.035 ? 2.6 : 0.25;
        C[o + 4] += (-9.8 - C[o + 4] * drag) * dt; C[o + 3] *= 1 - drag * dt * 0.4; C[o + 5] *= 1 - drag * dt * 0.4;
        C[o] += C[o + 3] * dt; C[o + 1] += C[o + 4] * dt; C[o + 2] += C[o + 5] * dt;
        const floor = groundHeight(C[o], C[o + 2]) + 0.2;
        if (C[o + 1] < floor) { C[o + 1] = floor; C[o + 3] = C[o + 4] = C[o + 5] = 0; C[o + 7] = Math.min(C[o + 7], 0.5); }
        const k = C[o + 7] <= 0 ? 0 : s * Math.min(1, C[o + 7] * 2);
        M.makeScale(k * 1.15, k * 0.85, k).setPosition(C[o], C[o + 1], C[o + 2]); clods.setMatrixAt(i, M);
      }
      clods.instanceMatrix.needsUpdate = true;
    },
  };
}
