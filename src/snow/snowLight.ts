/** Joins our per-pixel SnowSurf to the shared snow shading (src/render/snowShading.ts), plus a meltwater clear coat. */
import * as THREE from 'three';
import type { RenderApi } from '@/core/contracts';
import { applySnowShading } from '@/render/snowShading';

export interface SnowPatch {
  key: string; uniforms: Record<string, THREE.IUniform>;
  vertexPars: string; vertexNormal: string; vertexPos: string;
  /** file scope */ pars: string;
  /** must declare `SnowSurf ss` with world-space normals */ surf: string;
  /** GLSL pattern-space position / normal for sparkle, from `transformed` and `objectNormal` */
  sparkP: string; sparkN: string;
}
export function snowMaterial(r: RenderApi, p: SnowPatch): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.2 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <clipping_planes_pars_vertex>', '#include <clipping_planes_pars_vertex>\n' + p.vertexPars)
      .replace('#include <beginnormal_vertex>', p.vertexNormal)
      .replace('#include <begin_vertex>', p.vertexPos);
    s.fragmentShader = s.fragmentShader
      .replace('#include <clearcoat_normal_fragment_maps>', 'clearcoatNormal = normalize((viewMatrix*vec4(ssCoatN,0.)).xyz);')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.clearcoat = ssCoat.x; material.clearcoatRoughness = clamp(ssCoat.y + geometryRoughness*.4, .045, 1.);`);
  };
  mat.customProgramCacheKey = () => p.key;
  applySnowShading(mat, r.uniforms, {
    space: 'object', uniforms: p.uniforms,
    pars: 'vec3 ssCoatN; vec2 ssCoat;\n' + p.pars,
    surface: /* glsl */ `
      ${p.surf}
      normal = normalize((viewMatrix*vec4(ss.n,0.)).xyz);
      ssCoatN = ss.nc; ssCoat = vec2(ss.coat, ss.coatR);
      snow.albedo *= ss.alb; snow.wet = ss.wet; snow.pack = 0.; snow.dirt = 0.; snow.detail = 0.;
      snow.thin = ss.thin; snow.cavity = clamp(1.-ss.ao,0.,1.); snow.rough = ss.rough; snow.sparkle *= ss.glint; snow.snow = ss.snow;
      totalEmissiveRadiance += ss.emis;`,
  });
  const chain = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, x) => {
    chain.call(mat, s, x);
    // sparkle must ride the rolling ball, but the mesh itself stays world-aligned
    s.vertexShader = s.vertexShader.replace('vSnowP = transformed * length(modelMatrix[0].xyz); vSnowN = objectNormal;',
      `vSnowP = ${p.sparkP}; vSnowN = ${p.sparkN};`);
  };
  mat.customProgramCacheKey = () => p.key;                 // same source for every instance: share one program
  return mat;
}
