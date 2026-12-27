declare module 'n8ao' {
  import type { Pass } from 'postprocessing';
  import type { Camera, Color, Scene } from 'three';
  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    autoDetectTransparency: boolean;
    setDepthTexture(t: import("three").Texture): void;
    configuration: {
      aoSamples: number; aoRadius: number; denoiseSamples: number; denoiseRadius: number; distanceFalloff: number;
      intensity: number; denoiseIterations: number; color: Color; halfRes: boolean; screenSpaceRadius: boolean;
      gammaCorrection: boolean; transparencyAware: boolean; renderMode: number;
    };
  }
}
