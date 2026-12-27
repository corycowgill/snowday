/**
 * One stateless GPU particle system. A particle is written once into a ring buffer at birth; the vertex shader
 * integrates drag, gravity and the floor in closed form, so living particles cost no CPU and no uploads.
 */
import * as THREE from 'three';
import type { RenderApi } from '@/core/contracts';
import { noiseUniforms, NOISE_GLSL, snowNoise } from './noise3d';
import { snowMaterial } from './snowLight';
import { MICRO_GLSL } from './glslSurface';
import { shared } from './ballMaterial';

/** sprite kinds */
export const PUFF = 0, DUST = 1, SPARK = 2, MIST = 3;
/** mesh kinds */
export const CRUMB = 0, STREAM = 1, SPLASH = 2;

class Ring {
  readonly geo = new THREE.InstancedBufferGeometry();
  private a: THREE.InstancedBufferAttribute[]; private head = 0; private lo = 1e9; private hi = -1; lastDeath = -1;
  constructor(base: THREE.BufferGeometry, readonly cap: number) {
    this.geo.index = base.index;
    for (const k of Object.keys(base.attributes)) this.geo.setAttribute(k, base.attributes[k]);
    this.a = ['aP', 'aV', 'aC'].map((n) => {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); at.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(n, at); return at;
    });
    this.geo.instanceCount = cap;
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  }
  add(x: number, y: number, z: number, t: number, vx: number, vy: number, vz: number, life: number, size: number, kind: number, lit: number, floor: number) {
    const i = this.head, o = i * 4; this.head = (i + 1) % this.cap;
    const p = this.a[0].array, v = this.a[1].array, c = this.a[2].array;
    p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = t; v[o] = vx; v[o + 1] = vy; v[o + 2] = vz; v[o + 3] = life;
    c[o] = size; c[o + 1] = kind; c[o + 2] = lit; c[o + 3] = floor;
    if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
    if (t + life > this.lastDeath) this.lastDeath = t + life;
  }
  flush() {
    if (this.hi < 0) return;
    // three clears the ranges after an upload; until then they pile up (hidden mesh, several updates per frame)
    for (const at of this.a) {
      if (at.updateRanges.length > 6) { at.clearUpdateRanges(); at.addUpdateRange(0, this.cap * 4); }
      else at.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4);
      at.needsUpdate = true;
    }
    this.lo = 1e9; this.hi = -1;
  }
}

/** 2x1 atlas: lumpy puff | clumped grains. r = density, gb = normal */
function puffTexture(): THREE.DataTexture {
  const S = 128, W = S * 2, h = new Float32Array(W * S), d = new Uint8Array(W * S * 4), n = snowNoise();
  for (let k = 0; k < 2; k++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5) / S * 2 - 1, v = (y + 0.5) / S * 2 - 1, r = Math.hypot(u, v);
    const a = n.sample(0, u * 0.35 + k * 0.4, v * 0.35, 0.2) - 0.5, b = n.sample(0, u * 0.9, v * 0.9 + k * 0.3, 0.7) - 0.5, c = n.sample(1, u * 0.5 + 0.2, v * 0.5, 0.4) - 0.5;
    const e = k === 0 ? r + a * 0.55 + b * 0.35 : r + a * 0.4 + c * 0.7 + 0.12;
    const f = Math.max(0, 1 - e), win = Math.min(1, Math.max(0, (1 - r) * 5));
    h[y * W + k * S + x] = (k === 0 ? Math.min(1, f * f * 1.7) : Math.min(1, f * 1.6) ** 1.5) * win;
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < W; x++) {
    const c = Math.floor(x / S) * S, at = (a: number, b: number) => h[Math.min(S - 1, Math.max(0, b)) * W + Math.min(c + S - 1, Math.max(c, a))];
    const o = (y * W + x) * 4, gx = (at(x - 2, y) - at(x + 2, y)) * 2.2, gy = (at(x, y - 2) - at(x, y + 2)) * 2.2;
    d[o] = h[y * W + x] * 255; d[o + 1] = 127.5 + 127 * Math.max(-1, Math.min(1, gx)); d[o + 2] = 127.5 + 127 * Math.max(-1, Math.min(1, gy)); d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, W, S); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const MOTION = /* glsl */ `
attribute vec4 aP, aV, aC; uniform float uT;
float ph(float n){ return fract(sin(dot(aP.xzw,vec3(12.99,78.23,37.72))+n*17.13)*43758.5453); }
vec3 ballistic(float t, float drag, float g, float floorY, out float landed){
  float e = (1.-exp(-drag*t))/drag; vec3 p = aP.xyz + aV.xyz*e; p.y -= g*(t-e)/drag;
  landed = step(p.y, floorY); p.y = max(p.y, floorY); return p;
}`;

export class Particles {
  private sprites: Ring; private crumbs: Ring; private sm: THREE.Mesh; private cm: THREE.Mesh;
  private uT = { value: 0 }; time = 0;
  constructor(r: RenderApi) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.sprites = new Ring(quad, 2400);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...r.uniforms, uT: this.uT, uMap: { value: puffTexture() } },
      vertexShader: MOTION + /* glsl */ `
        varying vec2 vU, vQ; varying vec4 vC; varying vec3 vW; uniform vec3 uSunDir;
        void main(){
          float t=uT-aP.w, life=aV.w, k=t/life, kind=aC.y;
          if(t<0.||k>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
          float drag=kind<.5?3.6:kind<1.5?1.5:kind<2.5?2.4:3.2, g=kind<.5?.55:kind<1.5?.09:kind<2.5?.25:3.;
          float land; vec3 p=ballistic(t,drag,g,aC.w,land);
          if(kind<2.5&&kind>.5) p+=vec3(sin(uT*.9+ph(1.)*6.3),.35*sin(uT*1.3+ph(2.)*6.3),cos(uT*.7+ph(3.)*6.3))*.05*min(t,2.);
          float grow=kind<.5?mix(.35,1.,1.-pow(1.-k,3.)):kind<1.5?1.:kind<2.5?sin(k*3.14159):mix(.5,1.2,sqrt(k));
          float a=kind<.5?(1.-k)*(1.-k)*smoothstep(0.,.05,k)*.50:kind<1.5?smoothstep(0.,.12,k)*(1.-smoothstep(.55,1.,k)):kind<2.5?1.:(1.-k)*.6;
          vec4 mv=viewMatrix*vec4(p,1.); float size=aC.x*grow;
          if(kind>.5&&kind<2.5) size=max(size,-mv.z*.0011);
          float r=ph(4.)*6.283+(kind<.5?(ph(5.)-.5)*1.6*k:0.), c=cos(r), s=sin(r);
          a*=kind<1.?smoothstep(.15,.6,-mv.z):1.;
          vQ=position.xy; vU=(position.xy*.5+.5)*vec2(.5,1.)+vec2(kind>2.5?.5:step(.72,ph(6.))*.5,0.);
          mv.xy+=mat2(c,s,-s,c)*position.xy*size; vW=(vec4(mv.xyz-viewMatrix[3].xyz,0.)*viewMatrix).xyz;
          vC=vec4(a,kind,aC.z,r);
          if(kind>.5&&kind<1.5){ float tw=.5+.5*sin(uT*(3.+4.*ph(7.))+ph(8.)*6.3); vC.x*=.35+.9*tw*tw; }
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vU, vQ; varying vec4 vC; varying vec3 vW; uniform sampler2D uMap; uniform vec3 uSunDir,uSunColor,uSkyColor,uGroundBounce;
        void main(){
          vec3 V=normalize(cameraPosition-vW); float ph=max(dot(-V,uSunDir),0.); float fwd=.55*pow(ph,4.)+2.2*pow(ph,24.);
          if(vC.y>.5&&vC.y<1.5){ float d=1.-smoothstep(.0,1.,length(vQ)); vec3 c=(uSunColor*(.16+fwd*.55)*vC.z+uSkyColor*.16); gl_FragColor=vec4(c*d*vC.x,d*vC.x*.25); return; }
          if(vC.y>1.5&&vC.y<2.5){ vec2 q=abs(vQ); float d=length(vQ), s=max(0.,1.-q.x*q.y*34.-d)*(1.-d)+smoothstep(.32,.0,d); gl_FragColor=vec4(mix(uSunColor*.5,vec3(1.,.9,.7),.5)*s*vC.x*1.7,0.); return; }
          vec4 t=texture2D(uMap,vU); float a=t.r*vC.x; if(a<.003) discard;
          float c=cos(vC.w), s=sin(vC.w); vec2 n2=mat2(c,s,-s,c)*(t.gb*2.-1.);
          vec3 nv=normalize(vec3(n2,1.5)), N=(vec4(nv,0.)*viewMatrix).xyz;
          float nl=max((dot(N,uSunDir)+.55)/1.55,0.);
          vec3 L=uSunColor*(.10+nl*.27+fwd*.34)*vC.z+uSkyColor*(.44+.10*N.y)+uGroundBounce*.12;
          gl_FragColor=vec4(L*vec3(.9,.875,.86)*a,a);
        }`,
    });
    this.sm = new THREE.Mesh(this.sprites.geo, mat);
    const lump = new THREE.IcosahedronGeometry(1, 1); lump.deleteAttribute('uv');
    this.crumbs = new Ring(lump, 1500);
    const cmat = snowMaterial(r, {
      key: 'snowcrumb', uniforms: { ...noiseUniforms(), ...shared, uT: this.uT },
      vertexPars: MOTION + 'varying vec3 vL; varying vec3 vCn; varying float vWet; vec3 cPos, cNor; mat3 cRot(vec3 a,float g){float c=cos(g),s=sin(g),i=1.-c;return mat3(a.x*a.x*i+c,a.x*a.y*i+a.z*s,a.x*a.z*i-a.y*s,a.x*a.y*i-a.z*s,a.y*a.y*i+c,a.y*a.z*i+a.x*s,a.x*a.z*i+a.y*s,a.y*a.z*i-a.x*s,a.z*a.z*i+c);}',
      vertexNormal: /* glsl */ `
        float t=uT-aP.w, life=aV.w, k=t/life, kind=aC.y; float size=aC.x; vWet=0.;
        vec3 q=position; q*=vec3(.75+.5*ph(1.),.6+.5*ph(2.),.75+.5*ph(3.))*(.8+.45*fract(sin(dot(position,vec3(12.3,45.1,78.7))+ph(4.)*50.)*4375.5));
        vec3 ctr; float land=0.; vL=q*size*3.+ph(5.);
        if(kind<.5){ ctr=ballistic(t,.9,9.8,aC.w+size*.25,land); size*=1.-smoothstep(.7,1.,k); }
        else if(kind<1.5){ // peels off the ground in an arc and is swallowed by the ball: aP = start, aV = contact point, aC.w = lift
          float e=k*k*(3.-2.*k)*.6+k*.4; ctr=mix(aP.xyz,aV.xyz,e); ctr.y+=aC.w*4.*k*(1.-k); size*=smoothstep(0.,.18,k)*(1.-.6*smoothstep(.85,1.,k)); }
        else { ctr=ballistic(t,1.2,9.8,aC.w,land); vec3 v=aV.xyz*exp(-1.2*t); v.y-=9.8*t; q=position*vec3(.8,1.,.8); q+=normalize(v)*dot(q,normalize(v))*min(length(v)*.45,1.6); size*=1.-land; vWet=1.; }
        if(t<0.||k>=1.) size=0.;
        float spin=(ph(6.)*6.3+t*(4.+14.*ph(7.))*(1.-land)*step(kind,1.5)); mat3 R=cRot(normalize(vec3(ph(8.)-.5,ph(9.)-.5,ph(10.)-.5)+1e-3),kind>1.5?0.:spin);
        cPos=ctr+R*q*size; cNor=R*normalize(position); vCn=cNor; vec3 objectNormal=cNor;`,
      vertexPos: 'vec3 transformed=cPos;', sparkP: 'transformed', sparkN: 'objectNormal',
      pars: 'varying vec3 vL; varying vec3 vCn; varying float vWet;' + NOISE_GLSL + MICRO_GLSL,
      surf: /* glsl */ `
        SnowSurf ss; vec4 cg=nGrain(vL*5.); vec3 cn=normalize(vCn); ss.n=normalize(cn-(cg.xyz-cn*dot(cg.xyz,cn))*.07*(1.-vWet)); ss.nc=cn; ss.alb=mix(vec3(.94+.12*cg.w),vec3(.55,.70,.85),vWet); ss.rough=mix(.85,.2,vWet);
        ss.coat=vWet; ss.coatR=.06; ss.ao=1.; ss.thin=mix(.22,.6,vWet); ss.glint=1.-vWet; ss.wet=0.; ss.snow=1.; ss.emis=vec3(0);`,
    });
    this.cm = new THREE.Mesh(this.crumbs.geo, cmat);
    for (const m of [this.sm, this.cm]) { m.frustumCulled = false; r.scene.add(m); }
    this.sm.renderOrder = 20; this.cm.receiveShadow = true;
  }
  sprite(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, lit = 1, floor = -99) {
    this.sprites.add(x, y, z, this.time, vx, vy, vz, life, size, kind, lit, floor);
  }
  crumb(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, floor: number, delay = 0) {
    this.crumbs.add(x, y, z, this.time + delay, vx, vy, vz, life, size, kind, 1, floor);
  }
  update(dt: number) {
    this.time += dt; this.uT.value = this.time;
    this.sm.visible = this.sprites.lastDeath > this.time; this.cm.visible = this.crumbs.lastDeath > this.time;
    this.sprites.flush(); this.crumbs.flush();
  }
}
