/** Broken snow: sim debris, sliding melt slabs (one instanced mesh) and splats left on the ground (instanced decals). */
import * as THREE from 'three';
import type { DebrisChunk, RenderApi } from '@/core/contracts';
import { MICRO_GLSL } from './glslSurface';
import { DEPTH_GLSL, depthUniforms, NOISE_GLSL, noiseUniforms } from './noise3d';
import { snowMaterial } from './snowLight';
import { shared } from './ballMaterial';

const CAP = 200, SPLATS = 72;
const LUMP_VERT = /* glsl */ `
attribute vec4 aS; varying vec3 vL; varying vec3 vLn; varying vec4 vS; varying vec3 vLp;
float lh(float n){ return fract(sin(n*127.1+aS.x*311.7)*43758.5453); }
/** a ball knocked into facets: smooth-min of random planes, then noise */
float lumpR(vec3 d){
  float s=0.;
  for(int i=0;i<9;i++){ float f=float(i); float z=lh(f)*2.-1., a=lh(f+20.)*6.2832; vec3 n=vec3(sqrt(1.-z*z)*vec2(cos(a),sin(a)),z); float c=.62+.42*lh(f+40.); s+=pow(max(dot(d,n),0.)/c,9.); }
  float r=min(pow(s+.06,-1./9.),1.25);
  return r*(.88+.30*(nFbm(d*.33+aS.x).w-.5)+.10*(nGrain(d*.42+aS.x*1.7).w-.5));
}
vec3 lumpP(vec3 d){ return d*lumpR(d); }`;
const LUMP_NORMAL = /* glsl */ `
  vec3 lt=normalize(cross(normal,abs(normal.y)<.9?vec3(0,1,0):vec3(1,0,0))), lb=cross(normal,lt);
  vec3 l0=lumpP(normal), l1=lumpP(normalize(normal+lt*.06)), l2=lumpP(normalize(normal+lb*.06));
  vec3 objectNormal=normalize(cross(l1-l0,l2-l0)); if(dot(objectNormal,normal)<0.) objectNormal=-objectNormal;`;

export class Lumps {
  private mesh: THREE.InstancedMesh; private seed: THREE.InstancedBufferAttribute;
  private n = 0; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3();
  private ids = new WeakMap<object, number>(); private next = 0; private gone = new WeakSet<object>();
  constructor(r: RenderApi, private onCrumble: (c: DebrisChunk) => void) {
    const g = new THREE.IcosahedronGeometry(1, 6); g.deleteAttribute('uv');
    this.seed = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); this.seed.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aS', this.seed);
    const u = { ...noiseUniforms(), ...shared };
    const mat = snowMaterial(r, {
      key: 'snowlump', uniforms: u, vertexPars: NOISE_GLSL + LUMP_VERT, vertexNormal: LUMP_NORMAL,
      vertexPos: 'vec3 transformed=l0; vS=aS; { mat3 im=mat3(instanceMatrix); vL=vec3(length(im[0]),length(im[1]),length(im[2]))*l0+aS.x*3.; vLn=normalize(im*(objectNormal/vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2])))); vLp=im*l0; }',
      sparkP: 'vL', sparkN: 'objectNormal',
      pars: 'varying vec3 vL; varying vec3 vLn; varying vec4 vS; varying vec3 vLp;' + NOISE_GLSL + MICRO_GLSL,
      surf: /* glsl */ `
        SnowSurf ss; vec3 N=normalize(vLn); Micro mi=microOne(vL,vec4(vS.z,.55*(1.-vS.y),vS.y,0.),vec4(.5,0.,0.,0.)); vec3 mg=mi.h.xyz*1.25;
        ss.n=normalize(N-(mg-N*dot(mg,N))); ss.nc=normalize(N-(mg-N*dot(mg,N))*.25); float cav=clamp(mi.cav,-1.,1.);
        ss.alb=mix(vec3(1.+.045*cav),vec3(.74,.78,.95),clamp(-cav,0.,1.)*.3); ss.rough=.86; ss.coat=vS.y*.7; ss.coatR=.18; ss.ao=clamp(1.+.4*min(cav,0.),0.,1.);
        ss.thin=.10+.15*clamp(cav,0.,1.)+.2*vS.y; ss.glint=1.-vS.y; ss.wet=vS.y; ss.snow=1.; ss.emis=vec3(0);`,
    });
    this.mesh = new THREE.InstancedMesh(g, mat, CAP);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking });
    depth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <clipping_planes_pars_vertex>', '#include <clipping_planes_pars_vertex>\n' + NOISE_GLSL + LUMP_VERT)
        .replace('#include <begin_vertex>', 'vec3 transformed=lumpP(normal);');
    };
    depth.customProgramCacheKey = () => 'snowlumpDepth';
    this.mesh.customDepthMaterial = depth;
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    r.scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(p: THREE.Vector3Like, q: THREE.QuaternionLike, sx: number, sy: number, sz: number, seed: number, wet: number, pack: number) {
    if (this.n >= CAP) return;
    const i = this.n++;
    this.m.compose(this.p.set(p.x, p.y, p.z), this.q.set(q.x, q.y, q.z, q.w), this.s.set(sx, sy, sz));
    this.mesh.setMatrixAt(i, this.m); this.seed.setXYZW(i, seed, wet, pack, 0);
  }
  addDebris(list: DebrisChunk[]) {
    for (const d of list) {
      let id = this.ids.get(d); if (id === undefined) { id = (this.next = (this.next + 0.6180339) % 1); this.ids.set(d, id); }
      if (d.life < 1.1 && !this.gone.has(d)) { this.gone.add(d); this.onCrumble(d); }   // sinks into a mound instead of vanishing
      const k = Math.min(1, Math.max(0, d.life) / 1.2), r = d.radius * 1.12 * (k * k * (3 - 2 * k));
      if (r > 1e-3) this.add(d.pos, d.quat, r * (0.9 + 0.3 * id), r * (1.15 - 0.4 * id), r, id, Math.min(1, Math.max(0, (d.wetness - 0.04) / 0.1)), 0.25);
    }
  }
  end() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.mesh.instanceMatrix.needsUpdate = true; this.seed.needsUpdate = true; } }
}

/** Low, ragged mounds of thrown snow. */
export class Splats {
  private mesh: THREE.InstancedMesh; private a: THREE.InstancedBufferAttribute; private head = 0; private m = new THREE.Matrix4(); private uT = { value: 0 };
  constructor(r: RenderApi) {
    // concentric rings so the mound can swell
    const pos: number[] = [0, 0, 0], idx: number[] = [], R = 12, S = 64;
    for (let j = 1; j <= R; j++) for (let i = 0; i < S; i++) { const t = i / S * Math.PI * 2, q = j / R; pos.push(Math.cos(t) * q, 0, Math.sin(t) * q); }
    for (let i = 0; i < S; i++) idx.push(0, 1 + (i + 1) % S, 1 + i);
    for (let j = 1; j < R; j++) for (let i = 0; i < S; i++) { const a = 1 + (j - 1) * S + i, b = 1 + (j - 1) * S + (i + 1) % S; idx.push(a, b, b + S, a, b + S, a + S); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); geo.setIndex(idx);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(SPLATS * 4).fill(-1e3), 4); geo.setAttribute('aS', this.a);
    const vert = /* glsl */ `attribute vec4 aS; uniform float uT; varying vec3 vL; varying vec3 vLn; varying vec2 vE; varying float vWet;
      float sH(vec2 p){ float r=length(p); vec4 a=nFbm(vec3(p*.36,aS.x)), c=nGrain(vec3(p*.30,aS.x)); float e=clamp(1.-r-(a.w-.5)*.75-.08,0.,1.); return (1.-pow(1.-e,1.7))*(.30+.9*c.w); }`;
    const mat = snowMaterial(r, {
      key: 'snowsplat', uniforms: { ...noiseUniforms(), ...shared, uT: this.uT, ...depthUniforms(r) }, vertexPars: NOISE_GLSL + DEPTH_GLSL + vert,
      vertexNormal: /* glsl */ `
        float age=uT-aS.y, up=1.-exp(-age*14.), gone=1.-smoothstep(.7,1.,age/max(aS.z,.1)); float hs=up*gone*.32*(1.-.35*aS.w); vec2 pp=position.xz;
        float h0=sH(pp); vec2 gr=vec2(sH(pp+vec2(.03,0))-h0,sH(pp+vec2(0,.03))-h0)/.03; vec3 objectNormal=normalize(vec3(-gr.x*hs,1.,-gr.y*hs));`,
      vertexPos: 'vec3 transformed=vec3(pp.x,h0*hs,pp.y)*(.55+.45*up); { vec2 wx=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xz; float rs=length(instanceMatrix[1].xyz); transformed.y+=(snowDepth(wx)-.012-.05*(1.-gone))/rs; } vL=transformed*length(instanceMatrix[0].xyz)+aS.x; vLn=objectNormal; vE=vec2(h0,gone); vWet=aS.w;',
      sparkP: 'vL', sparkN: 'objectNormal',
      pars: 'varying vec3 vL; varying vec3 vLn; varying vec2 vE; varying float vWet;' + NOISE_GLSL + MICRO_GLSL,
      surf: /* glsl */ `
        SnowSurf ss; vec3 N=normalize(vLn); Micro mi=microOne(vL,vec4(.1,.75*(1.-vWet),vWet,0.),vec4(.35,0.,0.,0.)); vec3 mg=mi.h.xyz*1.3;
        ss.n=normalize(N-(mg-N*dot(mg,N))); ss.nc=N; float cav=clamp(mi.cav,-1.,1.); ss.alb=vec3(1.+.05*cav); ss.rough=.88; ss.coat=vWet*.6; ss.coatR=.2; ss.ao=clamp(1.+.4*min(cav,0.),0.,1.);
        ss.thin=.08; ss.glint=1.-vWet; ss.wet=vWet; ss.snow=1.; ss.emis=vec3(0);`,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, SPLATS); this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false;
    const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < SPLATS; i++) this.mesh.setMatrixAt(i, z);
    r.scene.add(this.mesh);
  }
  /** y = bare ground; the live snow depth is added on the GPU so splats sink as the yard melts */
  add(x: number, y: number, z: number, radius: number, wet: number, life: number) {
    const i = this.head; this.head = (i + 1) % SPLATS;
    this.m.makeRotationY(x * 37.7 + z * 11.3).scale(new THREE.Vector3(radius, radius, radius)).setPosition(x, y, z);
    this.mesh.setMatrixAt(i, this.m); this.mesh.instanceMatrix.needsUpdate = true;
    this.a.setXYZW(i, (x * 7.13 + z * 3.77) % 1, this.uT.value, life, wet); this.a.needsUpdate = true; this.mesh.visible = true;
  }
  update(t: number) { this.uT.value = t; }
  clear() { this.a.array.fill(-1e3); this.a.needsUpdate = true; const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < SPLATS; i++) this.mesh.setMatrixAt(i, z); this.mesh.instanceMatrix.needsUpdate = true; this.mesh.visible = false; }
}
