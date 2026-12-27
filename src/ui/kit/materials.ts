import * as THREE from 'three';
import { VERT } from './glsl';
import { CLOTH, PUFFER } from './shaderCloth';
import { STITCH } from './shaderStitch';
import { PHOTO, SPRITE, TEXT } from './shaderText';
import { SCENE } from './shaderScene';
import { atlas } from './text';
import { makeNoise } from './noise';

/** Uniforms shared by every program: one light, one clock. */
export const U = {
  uData: { value: null as THREE.Texture | null }, uView: { value: new THREE.Vector2(1920, 1080) }, uNoise: { value: null as THREE.Texture | null },
  uL: { value: new THREE.Vector3(-0.4, -0.6, 0.7) }, uLC: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.5, 0.5, 0.6) }, uTime: { value: 0 }, uPx: { value: 1 },
  uSmall: { value: null as THREE.Texture | null }, uBig: { value: null as THREE.Texture | null }, uIcons: { value: null as THREE.Texture | null }, uDecor: { value: null as THREE.Texture | null },
  uLogo: { value: null as THREE.Texture | null }, uPhoto: { value: null as THREE.Texture | null }, uPhotoMode: { value: 0 },
};
export const quadMaterial = (vertexShader: string, fragmentShader: string, extra: Record<string, THREE.IUniform> = {}) => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, vertexShader: vertexShader.replace(/precision highp \w+;/g, ''), fragmentShader: fragmentShader.replace(/precision highp \w+;/g, ''), uniforms: { ...U, ...extra } as Record<string, THREE.IUniform>,
  depthTest: false, depthWrite: false, transparent: true, toneMapped: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
});
/** index = Prog */
export function makeMaterials(): THREE.ShaderMaterial[] {
  U.uNoise.value = makeNoise(); U.uSmall.value = atlas.small; U.uBig.value = atlas.big;
  return [CLOTH, STITCH, TEXT, SPRITE, SCENE, PHOTO, PUFFER].map((f) => quadMaterial(VERT, f));
}
/** The UI lamp hangs where the sun is. */
export function setLight(hour: number, sun: { x: number; y: number; z: number } | null) {
  const x = sun ? sun.x : -0.4, h = sun ? hour : 11, dawn = Math.max(0, 1 - Math.abs(h - 7.5) / 2.2), dusk = Math.min(1, Math.max(0, (h - 13.5) / 3.2));
  U.uL.value.set(x * 0.72 - 0.05, -0.62, 0.78).normalize();
  U.uLC.value.setRGB(1.02 + 0.1 * dusk, 0.98 - 0.1 * dawn - 0.13 * dusk, 0.93 + 0.02 * dawn - 0.32 * dusk); U.uAmb.value.setRGB(0.52 + 0.08 * dawn, 0.5 - 0.02 * dusk, 0.66 - 0.04 * dusk);
}
