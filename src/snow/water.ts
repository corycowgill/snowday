/** Meltwater: hanging and falling drops, and the puddle with ripples, sky and a reflection of the snowman. */
import * as THREE from 'three';
import type { RenderApi } from '@/core/contracts';
import { SKY_GLSL, skyUniforms } from '@/render/sky';
import { groundHeight } from '@/core/terrain';
import { DEPTH_GLSL, depthUniforms, noiseUniforms, NOISE_GLSL } from './noise3d';
import { shared } from './ballMaterial';

const DROPS = 96, RIP = 12, REFL = 6;
export const reflUniforms = {
  uRefl: { value: Array.from({ length: REFL }, () => new THREE.Vector4()) }, uReflN: { value: 0 },
  uRip: { value: Array.from({ length: RIP }, () => new THREE.Vector4(0, 0, -99, 0)) }, uWT: { value: 0 },
};
const WATER_ENV = SKY_GLSL + /* glsl */ `
uniform vec4 uRefl[${REFL}]; uniform int uReflN; uniform vec3 uSunDir, uSunColor, uSkyColor;
float ballHit(vec3 o, vec3 d, out vec3 n){
  float best=1e9; n=vec3(0);
  for(int i=0;i<${REFL};i++){ if(i>=uReflN) break; vec3 q=o-uRefl[i].xyz; float b=dot(q,d), c=dot(q,q)-uRefl[i].w*uRefl[i].w, h=b*b-c; if(h>0.){ float t=-b-sqrt(h); if(t>.002&&t<best){best=t;n=normalize(q+d*t);} } }
  return best<1e8?1.:0.;
}
float ballShade(vec3 o, vec3 d){
  float s=1.; for(int i=0;i<${REFL};i++){ if(i>=uReflN) break; vec3 q=uRefl[i].xyz-o; float t=dot(q,d); if(t>0.){ float r=length(q-d*t); s*=smoothstep(uRefl[i].w*.82,uRefl[i].w*1.12+t*.03,r);} } return s;
}
vec3 waterEnv(vec3 o, vec3 d){
  d.y=abs(d.y); vec3 n; vec3 c=skyGradient(d);
  if(ballHit(o,d,n)>.5) c=vec3(.88,.86,.86)*(uSunColor*.40*max(dot(n,uSunDir)*.75+.25,0.)+uSkyColor*(.50+.14*n.y));
  return c;
}`;

interface Drop { on: boolean; x: number; y: number; z: number; vy: number; vx: number; vz: number; t: number; hang: number; size: number; floor: number }
export class Drops {
  private mesh: THREE.InstancedMesh; private d: Drop[] = []; private m = new THREE.Matrix4(); live = 0;
  constructor(r: RenderApi, private onLand: (x: number, y: number, z: number, size: number, v: number) => void) {
    // teardrop: neck at +y 1, belly at the origin
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14, a = t * Math.PI; pts.push(new THREE.Vector2(Math.sin(a) * (t < 0.5 ? 1 : Math.pow(Math.sin(a), 0.9) * 0.85 + 0.15 * Math.sin(a)), t < 0.5 ? -Math.cos(a) : -Math.cos(a) * 1.9)); }
    pts[0].x = pts[14].x = 0;
    const g = new THREE.LatheGeometry(pts, 14);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...skyUniforms, ...reflUniforms, ...r.uniforms },
      vertexShader: `varying vec3 vN,vW; void main(){ vec4 w=instanceMatrix*vec4(position,1.); vW=w.xyz; vec3 s=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vN=normalize(mat3(instanceMatrix)*(normal/(s*s))); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: WATER_ENV + `varying vec3 vN,vW; void main(){ vec3 N=normalize(vN),V=normalize(cameraPosition-vW); float nv=max(dot(N,V),0.); float F=.04+.96*pow(1.-nv,4.);
        vec3 R=reflect(-V,N), T=refract(-V,N,.75); vec3 body=mix(vec3(.40,.52,.66),vec3(.86,.93,1.),smoothstep(.5,-.8,N.y))*(uSkyColor*.62+uSunColor*.16);
        body=mix(body,waterEnv(vW,vec3(T.x,-T.y,T.z)),.35); vec3 c=mix(body,waterEnv(vW,R),F); vec3 H=normalize(V+uSunDir);
        c+=uSunColor*(pow(max(dot(N,H),0.),260.)*9.+pow(max(dot(-V,uSunDir),0.),6.)*.5*(1.-nv)); gl_FragColor=vec4(c,1.); }`,
    });
    this.mesh = new THREE.InstancedMesh(g, mat, DROPS); this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); r.scene.add(this.mesh);
    for (let i = 0; i < DROPS; i++) this.d.push({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, hang: 0, size: 0, floor: 0 });
  }
  spawn(x: number, y: number, z: number, size: number, hang: number, floor: number) {
    for (const d of this.d) if (!d.on) { d.on = true; d.x = x; d.y = y; d.z = z; d.vx = 0; d.vz = 0; d.vy = 0; d.t = 0; d.hang = hang; d.size = size; d.floor = floor; return; }
  }
  update(dt: number) {
    let n = 0;
    for (const d of this.d) {
      if (!d.on) continue;
      d.t += dt; let sx: number, sy: number, y = d.y;
      if (d.t < d.hang) {
        // swell, sag, neck: grows slowly then stretches as it lets go
        const k = d.t / d.hang, g = Math.pow(k, 0.55), s = Math.pow(Math.max(0, (k - 0.72) / 0.28), 2);
        const wob = 1 + 0.06 * Math.sin(d.t * 17) * k;
        sx = d.size * g * (1 - 0.25 * s) * wob; sy = d.size * g * (0.85 + 1.0 * s) / wob; y = d.y - sy * (0.25 + 0.9 * s);
        d.floor = Math.min(d.floor, y - 0.02);
        if (k + dt / d.hang >= 1) d.y = y;
      } else {
        d.vy -= 9.8 * dt; d.y += d.vy * dt; d.x += d.vx * dt; d.z += d.vz * dt; y = d.y;
        const a = d.t - d.hang, rb = Math.exp(-a * 9) * Math.cos(a * 46), st = 1 + rb * 0.75 + Math.min(1.4, -d.vy * 0.16);
        sy = d.size * st; sx = d.size / Math.sqrt(st);
        if (d.y < d.floor) { d.on = false; this.onLand(d.x, d.floor, d.z, d.size, -d.vy); continue; }
      }
      this.m.makeScale(sx, sy, sx).setPosition(d.x, y, d.z); this.mesh.setMatrixAt(n++, this.m);
    }
    this.live = n; this.mesh.count = n; this.mesh.visible = n > 0; if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const NR = 14, NA = 44;
let ripHead = 0;
export function ripple(x: number, z: number, amp: number) { reflUniforms.uRip.value[ripHead = (ripHead + 1) % RIP].set(x, z, reflUniforms.uWT.value, amp); }

export class Puddle {
  readonly mesh: THREE.Mesh; radius = 0; x = 0; z = 0; private geo = new THREE.BufferGeometry(); private y: THREE.BufferAttribute; private laid = -1;
  private u = { uR: { value: 0 }, uSeed: { value: 0 }, uAct: { value: 0 }, uRef: { value: 0 } };
  constructor(r: RenderApi) {
    const pos: number[] = [0, 0, 0], idx: number[] = [];
    for (let j = 1; j <= NR; j++) for (let i = 0; i < NA; i++) { const a = i / NA * 2 * Math.PI; pos.push(Math.cos(a) * j / NR, 0, Math.sin(a) * j / NR); }
    for (let i = 0; i < NA; i++) idx.push(0, 1 + (i + 1) % NA, 1 + i);
    for (let j = 1; j < NR; j++) for (let i = 0; i < NA; i++) { const a = 1 + (j - 1) * NA + i, b = 1 + (j - 1) * NA + (i + 1) % NA; idx.push(a, b, b + NA, a, b + NA, a + NA); }
    this.geo.setAttribute('position', this.y = new THREE.Float32BufferAttribute(pos, 3)); this.geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...noiseUniforms(), ...shared, ...skyUniforms, ...reflUniforms, ...r.uniforms, ...this.u, ...depthUniforms(r) },
      vertexShader: DEPTH_GLSL + `uniform float uR; varying vec3 vW; varying vec2 vL; varying float vD; void main(){ vL=position.xz; vec4 w=modelMatrix*vec4(position.x*uR,position.y,position.z*uR,1.); vD=snowDepth(w.xz); w.y+=vD+.007; vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: NOISE_GLSL + WATER_ENV + /* glsl */ `
        uniform float uR,uSeed,uAct,uWT,uFlow; uniform vec4 uRip[${RIP}]; uniform float uRef; varying vec3 vW; varying vec2 vL; varying float vD;
        void main(){
          vec4 a=nFbm(vec3(vW.xz*.55,uSeed)), b=nFbm(vec3(vW.xz*2.1,uSeed+.4));
          float e=.80-length(vL)+(a.w-.5)*.62+(b.w-.5)*.16-smoothstep(.05,.14,vD-uRef)*1.2, em=e*uR;               // metres inside the shore
          if(e<-.06) discard;
          float wet=smoothstep(-.06,.03,e), water=smoothstep(0.,.012,em), deep=smoothstep(0.,.22,em);
          vec3 N=vec3(0,1,0); vec2 g=vec2(0);
          for(int i=0;i<${RIP};i++){ float t=uWT-uRip[i].z; if(t>2.6) continue; vec2 q=vW.xz-uRip[i].xy; float d=length(q), f=.30*t+.004;
            float w=exp(-pow((d-f)/(.022+.03*t),2.))*exp(-t*1.5)*uRip[i].w; g+=q/max(d,1e-3)*cos((d-f)*170.)*w; }
          vec4 l=nFbm(vec3(vW.xz*1.6+uWT*.02,uWT*.06)); g+=l.xz*.010;
          float men=smoothstep(.030,.0,em); vec2 sh=normalize(a.xz*.34*.6+b.xz*.33-vL*.6/max(length(vL),.1)/uR*.5+1e-4); g+=sh*men*.55;      // meniscus catches the light
          N=normalize(vec3(-g.x,1.,-g.y));
          vec3 V=normalize(cameraPosition-vW), R=reflect(-V,N); R.y=abs(R.y);
          float F=.035+.965*pow(1.-max(dot(N,V),0.),4.2);
          float sun=ballShade(vW,uSunDir);
          vec3 light=uSunColor*max(uSunDir.y,0.)*.30*sun+uSkyColor*.30;
          vec4 c1=nFbm(vec3(vW.xz*2.6+g*.25+uWT*.03,uWT*.05)), c2=nFbm(vec3(vW.zx*3.1-g*.25,uWT*.06+.3));
          float ca=pow(1.-min(abs(c1.w-c2.w)*7.,1.),5.);
          vec3 bed=mix(vec3(.62,.74,.84),vec3(.10,.19,.25),deep)*(.85+.3*b.w);
          vec3 col=bed*light+uSunColor*sun*ca*.055*(1.-deep*.6);
          col=mix(col,waterEnv(vW,R),F);
          vec3 H=normalize(V+uSunDir); col+=uSunColor*sun*(pow(max(dot(N,H),0.),900.)*30.+pow(max(dot(N,H),0.),90.)*.35);
          vec3 slush=vec3(.60,.70,.82)*light;                                       // soaked rim of snow
          float al=mix(wet*.55,mix(.62,.95,deep),water);
          gl_FragColor=vec4(mix(slush,col,water)*al,al);
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 5; r.scene.add(this.mesh);
  }
  update(dt: number, x: number, z: number, target: number, seed: number, snow: number) {
    this.x = x; this.z = z; this.u.uRef.value = snow;              // water does not climb heaps
    this.radius += (target - this.radius) * (1 - Math.exp(-dt * 1.6));
    this.mesh.visible = this.radius > 0.03; if (!this.mesh.visible) return;
    const vis = this.radius * 1.35; this.u.uR.value = vis; this.u.uSeed.value = seed;
    if (Math.abs(x - this.mesh.position.x) + Math.abs(z - this.mesh.position.z) < 0.02 && Math.abs(vis - this.laid) < 0.04) return;
    // bare terrain only; the shader adds the live snow depth
    this.laid = vis; const p = this.y.array as Float32Array, c = groundHeight(x, z);
    this.mesh.position.set(x, c, z);
    for (let i = 0; i < p.length; i += 3) p[i + 1] = groundHeight(x + p[i] * vis, z + p[i + 2] * vis) - c;
    this.y.needsUpdate = true;
  }
}
export const setReflections = (n: number) => { reflUniforms.uReflN.value = Math.min(REFL, n); };
export const reflSphere = (i: number, x: number, y: number, z: number, r: number) => { if (i < REFL) reflUniforms.uRefl.value[i].set(x, y, z, r); };
