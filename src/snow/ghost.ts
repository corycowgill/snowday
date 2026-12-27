/** Placement ghost: a frosted hologram ball sewn with running stitches, and a plumb line that shows the offset. */
import * as THREE from 'three';
import type { PlacementPreview, RenderApi, V3 } from '@/core/contracts';
import { NOISE_GLSL, noiseUniforms } from './noise3d';

const MINT = new THREE.Color('#7ff0d2'), GOLD = new THREE.Color('#FFB000'), RED = new THREE.Color('#F2442E');
const MODE = { shell: 0, outline: 1, line: 2, target: 3 };

export class Ghost {
  private g = new THREE.Group(); private shell: THREE.Mesh; private ring: THREE.Mesh; private line: THREE.Mesh; private gap: THREE.Mesh; private target: THREE.Mesh;
  private col = new THREE.Color(MINT); private want = new THREE.Color(); private pos = new THREE.Vector3(); private a = 0; private r = 0.2; private fresh = true;
  private u = { uCol: { value: this.col }, uA: { value: 0 }, uUnsure: { value: 0 } };
  constructor(private r_: RenderApi) {
    const mk = (geo: THREE.BufferGeometry, mode: number, depthTest: boolean) => {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest, side: mode === 0 ? THREE.FrontSide : THREE.DoubleSide, defines: { MODE: mode },
        uniforms: { ...noiseUniforms(), ...r_.uniforms, ...this.u, uSize: { value: new THREE.Vector2(1, 1) } },
        vertexShader: /* glsl */ `varying vec3 vN,vW,vO; varying vec2 vU; uniform vec2 uSize;
          void main(){ vU=uv; vO=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.);
          #if MODE==1
            vec4 mv=viewMatrix*modelMatrix[3]; float R=length(modelMatrix[0].xyz), d=length(mv.xyz); vec3 z=mv.xyz/d, x=normalize(cross(vec3(0,1,0),z)), y=cross(z,x);
            float rr=R*d/sqrt(max(d*d-R*R,1e-3)); mv.xyz+=(x*position.x+y*position.y)*rr; gl_Position=projectionMatrix*mv; vW=vec3(0.);
          #elif MODE==2
            // camera-facing ribbon from local (0,0,0) to (0,1,0)
            vec4 a=viewMatrix*modelMatrix*vec4(0,0,0,1), b=viewMatrix*modelMatrix*vec4(0,1,0,1); vec2 t=normalize(b.xy/b.z-a.xy/a.z+1e-6); vec4 m=mix(a,b,uv.y); m.xy+=vec2(-t.y,t.x)*(uv.x-.5)*uSize.y; gl_Position=projectionMatrix*m; vW=vec3(0.);
          #else
            vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
          #endif
          }`,
        fragmentShader: NOISE_GLSL + /* glsl */ `varying vec3 vN,vW,vO; varying vec2 vU; uniform vec3 uCol; uniform float uA,uTime,uUnsure; uniform vec2 uSize;
          // a satin stitch: rounded, twisted thread with a shaded side. x along (0..1 per stitch), y across (-1..1)
          vec2 stitch(float x,float y){ x=fract(x); float e=max(abs(x-.5)-.27,0.)/.10; float d=length(vec2(e,y)); float m=1.-smoothstep(.8,1.,d); float tw=.75+.25*sin((x*9.+y*1.6)*6.28); return vec2(m,(1.-.45*y*y)*tw); }
          void main(){
          #if MODE==0
            vec3 N=normalize(vN),V=normalize(cameraPosition-vW); float nv=max(dot(N,V),0.), f=pow(1.-nv,2.4);
            vec4 a=nFbm(vO*.55+.2), b=nFbm(vO*2.4); float fr=smoothstep(.45,.75,a.w*.5+b.w*.5+f*.35);            // frost ferns gather at the rim
            float vein=pow(1.-min(abs(b.w-.5)*9.,1.),3.)*(.3+f);
            float al=min(.24+.72*f+.24*fr+.2*vein,.95)*uA; vec3 c=mix(uCol,vec3(1.),.22*fr+.25*vein)*(.85+.75*f);
            float seam=vO.y+.06*sin(atan(vO.z,vO.x)*3.); vec2 st=stitch(atan(vO.z,vO.x)*4.77,seam/.016); c=mix(c,vec3(1.)*st.y,st.x*.8); al=max(al,st.x*.85*uA);
            gl_FragColor=vec4(c,al);
          #elif MODE==1
            float ang=atan(vO.y,vO.x), r=length(vO.xy); vec2 st=stitch(ang/6.2832*34.+uTime*.12,(r-1.05)/.032); vec2 sh=stitch(ang/6.2832*34.+uTime*.12,(r-1.035)/.045);
            vec3 c=mix(uCol*.25,mix(uCol,vec3(1.),.15)*st.y*1.5,st.x); gl_FragColor=vec4(c,max(st.x,sh.x*.55)*uA);
          #elif MODE==2
            vec2 st=stitch(vU.y*uSize.x+uTime*.5,(vU.x-.5)*2.); gl_FragColor=vec4(mix(uCol,vec3(1.),.15)*st.y*1.4,st.x*uA);
          #else
            float r=length(vO.xz), ang=atan(vO.z,vO.x); vec2 st=stitch(ang/6.2832*18.,(r-.86)/.07); float dot_=1.-smoothstep(.16,.2,r), cr=(1.-smoothstep(.03,.045,min(abs(vO.x),abs(vO.z))))*step(.32,r)*step(r,.62);
            gl_FragColor=vec4(mix(uCol,vec3(1.),.4)*max(st.y,.8),max(max(st.x,dot_),max(cr*.8,(1.-smoothstep(.8,.86,r))*.16))*uA);
          #endif
          }`,
      }));
      m.frustumCulled = false; m.renderOrder = 30 + mode; this.g.add(m); return m;
    };
    this.shell = mk(new THREE.SphereGeometry(1, 64, 40), MODE.shell, true);
    this.ring = mk(new THREE.RingGeometry(0.98, 1.12, 96, 1), MODE.outline, true);
    this.line = mk(new THREE.PlaneGeometry(1, 1), MODE.line, false);
    this.gap = mk(new THREE.PlaneGeometry(1, 1), MODE.line, false);
    this.target = mk(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), MODE.target, false);
    this.g.visible = false; r_.scene.add(this.g);
  }
  private from = new THREE.Vector3(); private to = new THREE.Vector3(); private d = new THREE.Vector3();
  private lay(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, w: number) {
    const L = this.d.subVectors(b, a).length(); m.visible = L > 0.015; if (!m.visible) return;
    m.position.copy(a); m.quaternion.setFromUnitVectors(UP, this.d.divideScalar(L)); m.scale.set(1, L, 1);
    ((m.material as THREE.ShaderMaterial).uniforms.uSize.value as THREE.Vector2).set(L / 0.055, w);
  }
  /** base: crown centre of the ball it would sit on, or null on the ground */
  update(dt: number, p: PlacementPreview | null, radius: number, base: V3 | null) {
    const show = p !== null; this.a += ((show ? 1 : 0) - this.a) * (1 - Math.exp(-dt * (show ? 14 : 20)));
    this.g.visible = this.a > 0.01; if (!show) this.fresh = true; if (!this.g.visible) return;
    this.u.uA.value = this.a;
    if (p) {
      const s = p.valid ? p.predictedStability : 0;
      if (s > 0.5) this.want.copy(GOLD).lerp(MINT, Math.min(1, (s - 0.5) / 0.28)); else this.want.copy(RED).lerp(GOLD, Math.max(0, (s - 0.12) / 0.38));
      this.col.lerp(this.want, 1 - Math.exp(-dt * 10));
      if (this.fresh) { this.pos.set(p.pos.x, p.pos.y, p.pos.z); this.fresh = false; this.col.copy(this.want); }
      const k = 1 - Math.exp(-dt * 22); this.pos.x += (p.pos.x - this.pos.x) * k; this.pos.y += (p.pos.y - this.pos.y) * k; this.pos.z += (p.pos.z - this.pos.z) * k;
      this.r = radius;
      // an unstable seat trembles before you commit to it
      const j = (1 - Math.min(1, s * 2)) * 0.006, t = this.r_.uniforms.uTime.value;
      this.shell.position.set(this.pos.x + Math.sin(t * 31) * j, this.pos.y, this.pos.z + Math.cos(t * 27) * j);
      this.shell.scale.setScalar(this.r); this.ring.position.copy(this.shell.position); this.ring.scale.setScalar(this.r);
      const y = base ? base.y : this.pos.y - this.r;
      this.from.set(this.pos.x, y, this.pos.z); this.lay(this.line, this.from, this.to.copy(this.pos).setY(this.pos.y + this.r * 0.15), 0.017);
      if (base) { this.to.set(base.x, y, base.z); this.lay(this.gap, this.to, this.from, 0.02); this.target.position.copy(this.to); } else { this.gap.visible = false; this.target.position.copy(this.from); }
      this.target.scale.setScalar(Math.min(0.16, this.r * 0.55));
    }
  }
}
const UP = new THREE.Vector3(0, 1, 0);
