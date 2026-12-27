/**
 * Scene to screen: MSAA HDR scene, AO, bokeh, bloom, low-sun shafts, AgX with a grade that follows the clock, SMAA when
 * MSAA is off. Driven by hand instead of EffectComposer so only the scene buffer pays for multisampling.
 */
import * as THREE from 'three';
import { DepthOfFieldEffect, EffectPass, MipmapBlurPass, SMAAEffect, SMAAPreset, type Pass } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import type { LightState } from './palette';
import { BRIGHT, FINAL, SHAFTS } from './postShaders';

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
class Quad {
  private static scene = new THREE.Scene();
  private static cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private static mesh: THREE.Mesh | null = null;
  readonly mat: THREE.ShaderMaterial;
  constructor(frag: string, uniforms: Record<string, THREE.IUniform>) {
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec2 vUv;\n${frag}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
  }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) {
    if (!Quad.mesh) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      Quad.mesh = new THREE.Mesh(g); Quad.mesh.frustumCulled = false; Quad.scene.add(Quad.mesh);
    }
    Quad.mesh.material = this.mat; r.setRenderTarget(target); r.render(Quad.scene, Quad.cam);
  }
}

export type Quality = 'high' | 'medium' | 'low';

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, noise: THREE.Texture, sunUv: THREE.Vector3) {
  const HF = THREE.HalfFloatType;
  const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: HF, depthBuffer: false });
  const newSceneRT = (samples: number) => {
    const t = new THREE.WebGLRenderTarget(4, 4, { type: HF, samples, depthBuffer: true });
    t.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    return t;
  };
  let sceneRT = newSceneRT(4);
  const a = rt(), b = rt(), bright = rt(), shaftA = rt(), shaftB = rt();
  const ldr = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace });
  const ao = new N8AOPostPass(scene, camera, 4, 4);
  ao.autoDetectTransparency = false;
  Object.assign(ao.configuration, { aoRadius: 0.75, distanceFalloff: 0.7, intensity: 2.2, transparencyAware: false, gammaCorrection: false });
  ao.configuration.color = new THREE.Color(0x4a3a86);
  // its blur samples with implicit derivatives inside a loop: same texels with an explicit LOD, without the D3D warning.
  // The pass rebuilds the material whenever its sample count changes, so this runs after every quality change.
  const quietDenoise = () => {
    const m = (ao as unknown as { poissonBlurQuad?: { material: THREE.ShaderMaterial } }).poissonBlurQuad?.material;
    const src = m?.fragmentShader.replace(/texture2D\((tDiffuse|sceneDepth), uv \+ offset\)/g, 'textureLod($1, uv + offset, 0.)');
    if (m && src !== m.fragmentShader) { m.fragmentShader = src!; m.needsUpdate = true; }
  };
  const blur = new MipmapBlurPass(); blur.levels = 6; blur.radius = 0.78;
  const dof = new DepthOfFieldEffect(camera, { worldFocusDistance: 5, worldFocusRange: 4, bokehScale: 0, resolutionScale: 0.5 });
  const dofPass = new EffectPass(camera, dof);
  const smaaPass = new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.MEDIUM }));
  const init = (p: Pass, type: THREE.TextureDataType) => { p.initialize(renderer, false, type); };
  init(ao, HF); init(blur, HF); init(dofPass, HF); init(smaaPass, THREE.UnsignedByteType);
  dofPass.renderToScreen = false; smaaPass.renderToScreen = false;

  const uv = { value: new THREE.Vector2() }, asp = { value: 1.77 };
  const qBright = new Quad(BRIGHT, { tIn: { value: null }, uTexel: { value: new THREE.Vector2() }, uExp: { value: 1 } });
  const qShaft = new Quad(SHAFTS, { tIn: { value: null }, tDepth: { value: null }, uSun: uv, uAspect: asp, uStep: { value: 0 }, uCol: { value: new THREE.Color() } });
  const U = {
    tIn: { value: null as THREE.Texture | null }, tBloom: { value: blur.texture }, tShafts: { value: shaftB.texture }, tNoise: { value: noise },
    uShadowTint: { value: new THREE.Color() }, uHighTint: { value: new THREE.Color() }, uExp: { value: 1 }, uTint: { value: 0 }, uSat: { value: 1 }, uContrast: { value: 1 },
    uVig: { value: 0.5 }, uFlash: { value: 0 }, uWhite: { value: 1 }, uFrost: { value: 0 }, uAspect: asp, uBloom: { value: 0.5 }, uShaftK: { value: 0 },
  };
  const qFinal = new Quad(FINAL, U);
  let q: Quality = 'high', scale = 1, focusS = 0, lowSun = 0, W = 0, H = 0;

  function bindDepth() {
    const d = sceneRT.depthTexture!;
    ao.setDepthTexture(d); dofPass.setDepthTexture(d);
    qShaft.mat.uniforms.tDepth.value = d;
  }
  function size(w: number, h: number) {
    w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
    if (w === W && h === H) return;
    W = w; H = h; asp.value = w / h;
    sceneRT.setSize(w, h); a.setSize(w, h); b.setSize(w, h); ldr.setSize(w, h);
    const hw = w >> 1, hh = h >> 1;
    bright.setSize(hw, hh); blur.setSize(hw, hh); shaftA.setSize(hw >> 1, hh >> 1); shaftB.setSize(hw >> 1, hh >> 1);
    ao.setSize(w, h); dofPass.setSize(w, h); smaaPass.setSize(w, h);
    qBright.mat.uniforms.uTexel.value.set(1 / w, 1 / h);
    bindDepth();
  }

  /** Yields between passes, so the loading screen can spread a frame that still has shaders to build. */
  function* passes(dt: number, target: THREE.WebGLRenderTarget | null, all = false): Generator<void> {
    renderer.setRenderTarget(sceneRT); renderer.clear(true, true, false); renderer.render(scene, camera);
    let cur = sceneRT; yield;
    const next = () => (cur === a ? b : a);
    if (ao.enabled) { const o = next(); ao.render(renderer, cur, o, dt); cur = o; yield; }
    if (focusS > 0.01 || all) { const o = next(); dofPass.render(renderer, cur, o, dt); cur = o; yield; }
    qBright.mat.uniforms.tIn.value = cur.texture; qBright.mat.uniforms.uExp.value = U.uExp.value;
    qBright.render(renderer, bright); yield; blur.render(renderer, bright, bright, dt); yield;
    U.tBloom.value = blur.texture;
    const on = all || (lowSun > 0.02 && q !== 'low' && sunUv.z > 0);
    U.uShaftK.value = on ? lowSun * sunUv.z : 0;
    if (on) {
      uv.value.set(sunUv.x, sunUv.y);
      qShaft.mat.uniforms.uStep.value = 0; qShaft.mat.uniforms.tIn.value = null; qShaft.render(renderer, shaftA);
      qShaft.mat.uniforms.uStep.value = 1; qShaft.mat.uniforms.tIn.value = shaftA.texture; qShaft.render(renderer, shaftB); yield;
    }
    U.tIn.value = cur.texture;
    if (q === 'high') qFinal.render(renderer, target);
    else {
      qFinal.render(renderer, ldr); smaaPass.renderToScreen = target === null;
      smaaPass.render(renderer, ldr, target as THREE.WebGLRenderTarget, dt);
    }
    renderer.setRenderTarget(target);
  }
  function chain(dt: number, target: THREE.WebGLRenderTarget | null) { for (const _ of passes(dt, target)); }

  return {
    ao, uniforms: U,
    setLight(l: LightState) {
      U.uExp.value = l.exposure; U.uShadowTint.value.copy(l.shadowTint); U.uHighTint.value.copy(l.highTint);
      U.uTint.value = l.tint; U.uSat.value = l.sat; U.uContrast.value = l.contrast; U.uWhite.value = l.white; lowSun = l.lowSun;
      qShaft.mat.uniforms.uCol.value.copy(l.sunColor).multiplyScalar(0.4 * Math.min(1, l.sunIntensity));
    },
    setFocus(d: number, s: number) {
      const dist = Math.max(0.2, d); focusS = Math.max(0, Math.min(1, s));
      dof.cocMaterial.focusDistance = dist; dof.cocMaterial.focusRange = 0.6 + dist * 0.9; dof.bokehScale = focusS * 3.2;
    },
    setQuality(v: Quality) {
      q = v; scale = v === 'low' ? 0.72 : 1;
      const samples = v === 'high' ? 4 : 0;
      if (sceneRT.samples !== samples) { sceneRT.depthTexture?.dispose(); sceneRT.dispose(); sceneRT = newSceneRT(samples); W = 0; }
      ao.enabled = v !== 'low';
      Object.assign(ao.configuration, v === 'high' ? { halfRes: false, aoSamples: 12, denoiseSamples: 6, denoiseRadius: 10 } : { halfRes: true, aoSamples: 8, denoiseSamples: 4, denoiseRadius: 10 });
      quietDenoise();
    },
    render(dt: number, w: number, h: number) { size(w * scale, h * scale); chain(dt, null); },
    /** Draws the scene material by material and then each pass, waiting for `pause` in between: a first frame without the stall. */
    async warm(w: number, h: number, pause: (done: number) => Promise<void>) {
      size(w * scale, h * scale);
      const all: [THREE.Object3D, number, boolean][] = [], kinds = new Map<string, THREE.Object3D[]>();
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material; if (!m) return;
        all.push([o, o.layers.mask, o.frustumCulled]);
        const k = [m].flat().map((x) => x.uuid).join() + o.castShadow + o.receiveShadow + !!(o as THREE.InstancedMesh).isInstancedMesh + !!(o as THREE.SkinnedMesh).isSkinnedMesh;
        const l = kinds.get(k); if (l) l.push(o); else kinds.set(k, [o]);
      });
      const n = kinds.size + 7, out = ldr.clone(); let i = 0; // SMAA reads ldr, so the last pass needs somewhere else to go
      const mask = new Map(all.map(([o, l]) => [o, l]));
      try {
        for (const [o] of all) o.layers.mask = 0;
        for (const l of kinds.values()) {
          for (const o of l) { o.layers.mask = mask.get(o)!; o.frustumCulled = false; }
          renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(sceneRT); renderer.clear(true, true, false); renderer.render(scene, camera);
          for (const o of l) o.layers.mask = 0;
          await pause(++i / n);
        }
        for (const _ of passes(0, out, true)) await pause(Math.min(1, ++i / n));
      } finally { for (const [o, l, c] of all) { o.layers.mask = l; o.frustumCulled = c; } renderer.setRenderTarget(null); out.dispose(); }
    },
    capture(w: number, h: number): THREE.WebGLRenderTarget {
      const out = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
      const flash = U.uFlash.value; U.uFlash.value = 0;
      size(w, h); chain(0, out); U.uFlash.value = flash;
      return out;
    },
  };
}
