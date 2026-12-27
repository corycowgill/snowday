/** Decor harness. Left/right step through props on a turntable, 0 = shelf of all, 9 = dressed snowman (cycles outfits). window.dev drives it from tools/shot.mjs. */
import * as THREE from 'three';
import { DECOR } from '../src/core/decor';
import type { RenderApi } from '../src/core/contracts';
import { loadDecor, DECOR_META, decorScale, decorTransform } from '../src/world/decor';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, 0.01, 50);

/** Procedural winter-sky studio: lilac dome with a dark treeline, warm sun card, cool side card. */
function makeEnv() {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;void main(){vec3 n=normalize(d);float h=n.y,a=atan(n.x,n.z);
      vec3 c=mix(vec3(.95,.72,.62),vec3(.42,.50,.95),smoothstep(0.,.75,h));c=mix(c,vec3(.70,.66,.86),smoothstep(.02,-.06,h));
      float t=step(0.,h)*step(h,.05+.04*sin(a*7.)*sin(a*3.)+.03*sin(a*23.));c=mix(c,vec3(.10,.14,.17),t*.8);gl_FragColor=vec4(c*.85,1.);}`,
  })));
  const card = (x: number, y: number, z: number, w: number, h: number, c: string, i: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  card(5, 6, 4, 2.2, 2.2, '#ffe3bd', 26); card(-6, 3, 3, 2, 5, '#cdd6ff', 3.2); card(0, 7, -5, 7, 1.6, '#ffffff', 3);
  const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(s, 0.015); p.dispose(); return rt.texture;
}
scene.environment = makeEnv(); scene.environmentIntensity = 0.62;
const sun = new THREE.DirectionalLight('#ffe2bd', 3.1), rim = new THREE.DirectionalLight('#aab8ff', 1.1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4;
scene.add(sun, sun.target, rim, rim.target);
const uTime = { value: 0 };
const decor = await loadDecor({ renderer, scene, camera, uniforms: { uTime } } as unknown as RenderApi);

/** stand-in snow; the real one lives in src/snow */
const snowMat = new THREE.MeshPhysicalMaterial({ color: '#e9e3ea', roughness: 0.8, sheen: 0.6, sheenColor: new THREE.Color('#c9c4ff'), sheenRoughness: 0.6 });
snowMat.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=position;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform mat3 normalMatrix; varying vec3 wp; float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float hh(vec3 q){return n3(q*70.)+.5*n3(q*190.)+1.6*n3(q*18.);}`)
    .replace('#include <normal_fragment_maps>', `float e=.0015,a=hh(wp); vec3 g=vec3(hh(wp+vec3(e,0,0))-a,hh(wp+vec3(0,e,0))-a,hh(wp+vec3(0,0,e))-a)/e; normal=normalize(normal-normalMatrix*g*.0035);`);
};
let stage = new THREE.Group(); scene.add(stage);
const ups: ((dt: number) => void)[] = [];
const orbit = { yaw: 0.5, pitch: 0.25, dist: 1, target: new THREE.Vector3(), spin: 0.4 };
const get = (id: string, v?: number) => { const o = decor.model(id, v); if (o.userData.update) ups.push(o.userData.update); return o; };
function clear() { scene.remove(stage); stage = new THREE.Group(); scene.add(stage); ups.length = 0; }
function aim(box: THREE.Box3, fit = 1) {
  const sp = box.getBoundingSphere(new THREE.Sphere()); orbit.target.copy(sp.center);
  orbit.dist = (sp.radius / Math.sin((camera.fov * Math.PI) / 360) / Math.min(1, camera.aspect)) * fit;
  const L = Math.max(0.05, sp.radius * 1.4), c = sun.shadow.camera; c.left = c.bottom = -L; c.right = c.top = L; c.near = 0.01; c.far = L * 8; c.updateProjectionMatrix();
  sun.shadow.normalBias = L * 0.004; sun.shadow.bias = -0.0006;
  sun.target.position.copy(sp.center); sun.position.copy(sp.center).add(new THREE.Vector3(0.55, 0.75, 0.5).normalize().multiplyScalar(L * 4));
  rim.target.position.copy(sp.center); rim.position.copy(sp.center).add(new THREE.Vector3(-0.7, 0.35, -0.8));
}
/** surface items are shown standing the way they look on a snowman's front */
const FACING = ['sunglasses', 'bowtie', 'pipe', 'boots', 'button', 'coal', 'pebble'];
const pose = (id: string, o: THREE.Object3D) => { if (FACING.includes(id)) o.rotation.x = Math.PI / 2; if (id === 'carrot') o.rotation.z = -2.2; };
/** +Y out / +Z up models: rotate so +Z becomes world up and +Y faces the camera */
const face = (id: string, o: THREE.Object3D) => { pose(id, o); if (FACING.includes(id)) o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0))); };
function show(id: string, yaw = 0.5, pitch = 0.25, fit = 1, on = false, v?: number) {
  clear(); const o = get(id, v); face(id, o); stage.add(o); stage.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o, true);
  if (on) { const g = new THREE.Mesh(new THREE.CircleGeometry(3, 64), snowMat); g.rotation.x = -Math.PI / 2; g.position.y = b.min.y; g.receiveShadow = true; stage.add(g); }
  aim(b, fit); Object.assign(orbit, { yaw, pitch, spin: 0 });
}
function shelf() {
  clear(); const W = 7;
  DECOR.forEach((d, i) => {
    const g = new THREE.Group(), o = get(d.id); face(d.id, o); g.add(o); g.updateMatrixWorld(true);
    const s = new THREE.Box3().setFromObject(o, true).getBoundingSphere(new THREE.Sphere()); o.position.sub(s.center);
    g.scale.setScalar(0.5 / s.radius); g.rotation.set(0.25, -0.45, 0); g.position.set((i % W) - 3, 1 - Math.floor(i / W), 0); stage.add(g);
  });
  aim(new THREE.Box3(new THREE.Vector3(-3.5, -1.5, -0.2), new THREE.Vector3(3.5, 1.5, 0.2)), 0.42); Object.assign(orbit, { yaw: 0, pitch: 0, spin: 0 });
}
function snowman(set = 0, sizes = [0.45, 0.32, 0.22]) {
  clear(); const front = new THREE.Vector3(0, 0, 1), balls: { pos: THREE.Vector3; radius: number }[] = []; let y = 0;
  sizes.forEach((r, i) => {
    y += i ? (sizes[i - 1] + r) * 0.907 : r * 0.95; const b = new THREE.Mesh(new THREE.SphereGeometry(r, 96, 64), snowMat); b.position.y = y; b.castShadow = b.receiveShadow = true;
    stage.add(b); balls.push({ pos: b.position, radius: r });
  });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(6, 64), snowMat); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; stage.add(ground);
  const put = (id: string, ball: number, yaw = 0, pitch = 0, roll = 0, v?: number) => {
    const b = balls[ball], n = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), o = get(id, v);
    o.scale.setScalar(decorScale(id, b.radius)); decorTransform(id, b, b.pos.clone().addScaledVector(n, b.radius), n, roll, front, o.position, o.quaternion); stage.add(o);
    if (id === 'scarf') o.userData.fitChest(balls[ball - 1].radius, b.pos.y - balls[ball - 1].pos.y); return o;
  };
  put('carrot', 2, 0, -0.02);
  for (let i = 0; i < 5; i++) put('pebble', 2, (i - 2) * 0.2, -0.42 + Math.abs(i - 2) ** 2 * 0.05, i);
  for (let i = 0; i < 3; i++) put('button', 1, -0.12, 0.3 - i * 0.34, i, i);
  const mit = (arm: THREE.Object3D) => { const m = get('mitten'); arm.userData.setGloved(true); m.position.fromArray(DECOR_META.stick.anchors!.hand); arm.add(m); };
  mit(put('stick', 1, -1.5, 0.25)); if (set) put('broom', 1, 1.45, 0.35); else mit(put('stick', 1, 1.5, 0.3, 0.5));
  put('boots', 0, 0, -0.75);
  const eyes = () => { put('coal', 2, -0.36, 0.22, 0, 0); put('coal', 2, 0.36, 0.22, 2, 1); };
  if (set === 0) { put('scarf', 2); put('tophat', 2, 0, 1.5); eyes(); put('pipe', 2, 0.42, -0.22); put('lights', 1); put('birdie', 1, 0.95, 0.85); }
  if (set === 1) { put('scarf', 2); put('beanie', 2, 0, 1.5); put('sunglasses', 2, 0, 0.24); for (let i = 0; i < 3; i++) put('pinecone', 0, 0, 0.4 - i * 0.3); put('birdie', 1, -0.9, 0.9); }
  if (set === 2) { put('bucket', 2, 0, 1.5); eyes(); put('bowtie', 1, 0, 0.62); put('umbrella', 1, -0.75, 0.75); }
  if (set === 3) { put('earmuffs', 2, 0, 1.5); eyes(); put('bowtie', 2, 0, -0.62); }
  aim(new THREE.Box3(new THREE.Vector3(-0.8, 0, -0.5), new THREE.Vector3(0.8, y + 0.4, 0.5)), 0.9); Object.assign(orbit, { yaw: 0.35, pitch: 0.12, spin: 0 }); return y;
}
/** icon as PNG data URL: rendered at 1024, cropped to the silhouette so every icon fills its cell, then downsampled */
function icon(id: string, yaw: number, pitch: number, tilt: number, size = 256): string {
  const w = 1024; renderer.setSize(w, w, false); camera.aspect = 1; show(id, yaw, pitch, 1.05, false, 0);
  orbit.dist *= 1; camera.up.set(Math.sin(tilt), Math.cos(tilt), 0); draw(0.001); camera.up.set(0, 1, 0);
  const cv = (s: number) => { const c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; return [c, g] as const; };
  const [mid, mg] = cv(w); mg.drawImage(canvas, 0, 0);
  const d = mg.getImageData(0, 0, w, w).data; let x0 = w, y0 = w, x1 = 0, y1 = 0;
  for (let y = 0; y < w; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 12) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const s = Math.max(x1 - x0, y1 - y0) * 1.07, [half, hg] = cv(size * 2), [out, og] = cv(size);
  hg.drawImage(mid, (x0 + x1 - s) / 2, (y0 + y1 - s) / 2, s, s, 0, 0, size * 2, size * 2); og.drawImage(half, 0, 0, size, size); return out.toDataURL('image/png');
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; }
addEventListener('resize', resize); resize();
function draw(dt: number) {
  uTime.value += dt; orbit.yaw += dt * orbit.spin; for (const u of ups) u(dt);
  const c = Math.cos(orbit.pitch); camera.position.set(Math.sin(orbit.yaw) * c, Math.sin(orbit.pitch), Math.cos(orbit.yaw) * c).multiplyScalar(orbit.dist).add(orbit.target);
  camera.near = orbit.dist * 0.02; camera.far = orbit.dist * 30; camera.lookAt(orbit.target); camera.updateProjectionMatrix(); renderer.render(scene, camera);
}
let idx = -1, last = performance.now();
addEventListener('keydown', (e) => {
  if (e.key === '0') shelf();
  else if (e.key === '9') snowman((idx = (idx + 1) % 4));
  else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { idx = (idx + (e.key === 'ArrowRight' ? 1 : DECOR.length - 1)) % DECOR.length; show(DECOR[idx].id, 0.5, 0.25, 1, true); orbit.spin = 0.4; }
});
const dev = {
  show, shelf, snowman, icon, orbit, ready: true, frozen: false, ids: DECOR.map((d) => d.id), info: () => renderer.info.render,
  close(x: number, y: number, z: number, d: number, yaw = 0.3, pitch = 0.1) { orbit.target.set(x, y, z); Object.assign(orbit, { dist: d, yaw, pitch, spin: 0 }); },
  /** contact sheet: several props close up in one frame, for review */
  sheet(ids: string[], yaw = 0.5, pitch = 0.3, fit = 0.8, cols = 3) {
    dev.frozen = true; const rows = Math.ceil(ids.length / cols), W = Math.floor(innerWidth / cols), H = Math.floor(innerHeight / rows);
    renderer.setScissorTest(false); renderer.clear(); renderer.setScissorTest(true); camera.aspect = W / H;
    ids.forEach((id, i) => { const [x, y] = [(i % cols) * W, innerHeight - (Math.floor(i / cols) + 1) * H]; show(id, yaw, pitch, fit); renderer.setViewport(x, y, W, H); renderer.setScissor(x, y, W, H); draw(0.4); });
    renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight);
  },
  live() { dev.frozen = false; resize(); },
};
(window as unknown as { dev: typeof dev }).dev = dev;
shelf();
renderer.setAnimationLoop(() => { const n = performance.now(), dt = Math.min(0.05, (n - last) / 1000); last = n; if (!dev.frozen) draw(dt); });
