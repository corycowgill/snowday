/** Renderer entry point. See docs/notes-render.md. */
import * as THREE from 'three';
import type { CreateRenderer, RenderApi, SnowField, V3 } from '@/core/contracts';
import type { DayState } from '@/core/day';
import { groundHeight } from '@/core/terrain';
import { createFieldTexture } from './fieldTexture';
import { createFootprints } from './footprints';
import { createForest } from './forest';
import { createGpuTimer } from './gpuTimer';
import { createGrass } from './grass';
import { createGroundMaterial } from './groundMaterial';
import { detailTextures } from './noiseTex';
import { createLightState, lightAt } from './palette';
import { createPost, type Quality } from './post';
import { createEnvironment, createSky } from './sky';
import { snowGlobals } from './snowShading';
import { createSun, patchShadowChunk } from './sunShadow';
import { clipGeometry, updateClip } from './terrainMesh';
import { createWeather } from './weather';

/** Additions beyond the contract. */
export interface RenderExtras {
  /** frost creeping in from the screen edges, 0..1 (default 0) */
  setFrost(amount: number): void;
  /** GPU ms of the whole chain, median of 60 frames; NaN until enabled and measured */
  readonly gpuMs: number;
  enableGpuTimer(): void;
  /** harness only: parts to toggle while profiling */
  readonly debug: { post: ReturnType<typeof createPost>; ground: THREE.Mesh; grass: THREE.Mesh; forest: THREE.Group; sky: THREE.Mesh; sun: THREE.Light };
}

const GRID: Record<Quality, { n: number; base: number; shadow: number; taps: number; grass: number; relief: number; flakes: number }> = {
  high: { n: 192, base: 1 / 32, shadow: 2048, taps: 16, grass: 180, relief: 9, flakes: 1 },
  medium: { n: 144, base: 1 / 24, shadow: 1536, taps: 10, grass: 120, relief: 7, flakes: 0.6 },
  low: { n: 96, base: 1 / 16, shadow: 1024, taps: 6, grass: 0, relief: 5, flakes: 0.3 },
};
const WARM = new THREE.Color(0xff9a74);

export const createRenderer: CreateRenderer = async (canvas) => {
  patchShadowChunk(GRID.high.taps);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 400);
  camera.position.set(0, 2.2, 6);

  const field = createFieldTexture(renderer);
  const uniforms: RenderApi['uniforms'] = {
    uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() },
    uSkyColor: { value: new THREE.Color() }, uGroundBounce: { value: new THREE.Color() }, uThaw: { value: 0 }, uFieldTex: { value: field.texture },
  };
  const { light: sun, shadow } = createSun();
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.95);
  const fog = new THREE.FogExp2(0xffffff, 0.004);
  scene.add(sun, hemi); scene.fog = fog; scene.environmentIntensity = 0.5;

  const prints = createFootprints(renderer);
  const sky = createSky(scene, uniforms.uTime), env = createEnvironment(renderer, scene, sky);
  const ground = createGroundMaterial(uniforms);
  let grid = GRID.high, geo = clipGeometry(grid.n);
  const groundMesh = new THREE.Mesh(geo, ground.material);
  groundMesh.frustumCulled = false; groundMesh.receiveShadow = true; groundMesh.name = 'ground';
  const grass = createGrass(uniforms), forest = createForest(uniforms), weather = createWeather(scene, uniforms.uTime);
  scene.add(groundMesh, grass.mesh, forest);

  const light = createLightState(), sunUv = new THREE.Vector3(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), size = new THREE.Vector2();
  const post = createPost(renderer, scene, camera, detailTextures().soft, sunUv);
  const timer = createGpuTimer(renderer);
  const shots: THREE.WebGLRenderTarget[] = [];
  let flash = 0;

  const setQuality = (q: Quality) => {
    const g = GRID[q];
    if (g.n !== grid.n) { geo.dispose(); geo = clipGeometry(g.n); groundMesh.geometry = geo; }
    if (g.taps !== grid.taps) {
      patchShadowChunk(g.taps);
      scene.traverse((o) => { const m = (o as THREE.Mesh).material; for (const x of Array.isArray(m) ? m : m ? [m] : []) x.needsUpdate = true; });
    }
    grid = g; shadow.mapSize.set(g.shadow, g.shadow);
    grass.setCount(g.grass); ground.setQuality(g.relief); weather.setQuality(g.flakes); post.setQuality(q);
  };
  setQuality('high');
  post.setFocus(5, 0);

  const prepare = () => {
    camera.updateMatrixWorld();
    tmp.copy(camera.position).addScaledVector(uniforms.uSunDir.value, 200).project(camera);
    const facing = camera.getWorldDirection(fwd).dot(uniforms.uSunDir.value);
    const off = Math.max(Math.abs(tmp.x), Math.abs(tmp.y));
    sunUv.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, facing > 0 ? 1 - THREE.MathUtils.smoothstep(off, 1.0, 1.9) : 0);
    shadow.plan(sun.position); renderer.shadowMap.needsUpdate = true;
  };

  const api: RenderApi & RenderExtras = {
    renderer, scene, camera, uniforms,
    update(dt: number, day: DayState, f: SnowField, focus: V3) {
      uniforms.uTime.value += dt;
      lightAt(day, light);
      uniforms.uSunDir.value.set(day.sunDir.x, day.sunDir.y, day.sunDir.z);
      uniforms.uSunColor.value.copy(light.sunColor).multiplyScalar(light.sunIntensity);
      uniforms.uSkyColor.value.copy(light.sky); uniforms.uGroundBounce.value.copy(light.bounce); uniforms.uThaw.value = day.thaw;
      snowGlobals.uSnowScatter.value.copy(light.sunColor).lerp(WARM, 0.55);
      sun.position.copy(uniforms.uSunDir.value); sun.color.copy(light.sunColor); sun.intensity = light.sunIntensity;
      hemi.color.copy(light.sky); hemi.groundColor.copy(light.bounce).multiplyScalar(0.55);
      fog.color.copy(light.fog); fog.density = light.fogDensity;
      prints.update(dt, day, f, focus); field.update(f);
      sky.update(day, light); env.update(day, light);
      ground.setSun(uniforms.uSunDir.value);
      // bias detail a little toward the camera: that is where the pixels are
      const vx = camera.position.x - focus.x, vz = camera.position.z - focus.z, k = 0.3 * Math.min(1, 6 / Math.max(0.1, Math.hypot(vx, vz)));
      const gx = focus.x + vx * k, gz = focus.z + vz * k;
      updateClip(grid.n, grid.base, gx, gz);
      grass.update(gx, gz);
      shadow.focus.set(focus.x, groundHeight(focus.x, focus.z) + 0.6, focus.z);
      weather.update(day, light, camera, renderer.getDrawingBufferSize(size).y);
      post.setLight(light);
      flash = Math.max(0, flash - dt * (0.6 + flash * 3.2));
    },
    render(dt, overlay) {
      renderer.info.reset(); prepare();
      post.uniforms.uFlash.value = Math.min(1, flash);
      renderer.getDrawingBufferSize(size);
      timer.begin(); post.render(dt, size.x, size.y); timer.end();
      renderer.setRenderTarget(null);
      if (overlay) {
        const ac = renderer.autoClear; renderer.autoClear = false;
        renderer.clear(false, true, true); overlay(renderer); renderer.autoClear = ac;
      }
    },
    async warm(pause) { prepare(); renderer.getDrawingBufferSize(size); await post.warm(size.x, size.y, pause); },
    setQuality,
    setFocus: (d, s) => post.setFocus(d, s),
    stampFootprint: (x, z, yaw, foot, depth) => prints.stamp(x, z, yaw, foot, depth),
    flash(s) { flash = Math.max(flash, Math.min(1.2, s)); },
    capture(w, h) {
      const asp = camera.aspect; camera.aspect = w / h; camera.updateProjectionMatrix(); prepare();
      const t = post.capture(w, h);
      camera.aspect = asp; camera.updateProjectionMatrix(); renderer.setRenderTarget(null);
      shots.push(t); while (shots.length > 3) shots.shift()!.dispose();   // results screen may still show the previous photo
      return t.texture;
    },
    resize(w, h, dpr) {
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    },
    setFrost(v) { post.uniforms.uFrost.value = v; },
    get gpuMs() { return timer.ms; },
    enableGpuTimer: () => timer.enable(),
    debug: { post, ground: groundMesh, grass: grass.mesh, forest, sky: sky.dome, sun },
  };
  return api;
};
