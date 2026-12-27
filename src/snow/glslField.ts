import { DEPTH_GLSL } from './noise3d';
/**
 * The snowman is one implicit surface: smooth-min of the balls' heightmaps and the ground under the base.
 * Every ball mesh solves that same field along its own radii, so neighbours meet exactly in the fillet.
 * Space: metres, world axes, origin at the ball's visual centre. Index 0 = this ball, 1 = below, 2 = above.
 */
export const FIELD_GLSL = DEPTH_GLSL + /* glsl */ `
uniform sampler2D uSurf0, uSurf1, uSurf2;
uniform vec4 uCen[3];      // xyz centre relative to this ball, w mean radius
uniform vec4 uShp[3];      // x vertical squash, y sag, z wobble, w unused
uniform mat3 uRot[3];      // world -> ball local
uniform vec4 uPlane[3];    // joint plane: normal away from us, distance
uniform float uK[3];       // fillet size, 0 = no neighbour
uniform vec4 uGround;      // y of the snow under us, fillet size (0 = none), slope xz
uniform vec3 uOrigin; // uOrigin: world position of this ball's centre

vec4 surfTex(sampler2D t, vec3 q){
  return texture(t, vec2(atan(q.z,q.x)*0.15915494+0.5, (acos(clamp(q.y,-1.,1.))*0.31830989*96.+0.5)/97.));
}
float shapeR(float y, vec4 s){
  float e = inversesqrt((1.-y*y)*s.x + y*y/(s.x*s.x));
  float b = (y+0.5)/0.34, t = max(y,0.);
  return e*(1. + s.y*(0.24*exp(-b*b) - 0.16*t*t));
}
float sdBall(vec3 p, int i, sampler2D t, out vec3 g){
  float l = max(length(p),1e-4); vec3 d = p/l;
  vec4 T = surfTex(t, uRot[i]*d); vec4 s = uShp[i];
  float R = uCen[i].w, G = shapeR(d.y,s), Gd = (shapeR(d.y+.01,s)-shapeR(d.y-.01,s))*50.;
  vec3 gt = R*(G*(T.rgb*uRot[i]) + T.a*Gd*(vec3(0,1,0)-d.y*d));   // v*M = transpose(M)*v
  g = d - gt/l;
  return l - R*T.a*G;
}
float gGY; // ground height under the point being solved; set once, it is the costly part
float groundAt(vec2 p){
  vec2 q = p+uOrigin.xz; float sg = uShp[0].y, dep = snowDepth(q), y = uGround.x + dot(p,uGround.zw) + dep;
  if(sg<.02) return y;
  // slush heaps unevenly round a melting foot, so the skirt ends in lobes; on bare grass it thins out and dives under
  float k = smoothstep(.01,.10,dep);
  return y + ((nFbm(vec3(q*1.7,.37)).w-.5)*.085 + (nFbm(vec3(q*6.1,.71)).w-.5)*.030)*min(sg*1.6,1.)*(.45+.55*k) - .016*(1.-k);
}
float selfRadius(vec3 d){ return uCen[0].w*surfTex(uSurf0,uRot[0]*d).a*shapeR(d.y,uShp[0]); }
void smin2(inout float a, inout vec3 ga, float b, vec3 gb, float k, out float wb){
  float h = max(1.-abs(a-b)/k, 0.);
  wb = a<b ? .5*h : 1.-.5*h;
  a = min(a,b) - h*h*k*.25; ga = mix(ga,gb,wb);
}
/** returns distance; g gradient; w weights of (below, above, ground) */
float field(vec3 p, out vec3 g, out vec3 w){
  float f = sdBall(p,0,uSurf0,g), fb, wb; vec3 gb; w = vec3(0);
  if(uK[1]>0.){ fb=sdBall(p-uCen[1].xyz,1,uSurf1,gb); smin2(f,g,fb,gb,uK[1],wb); w.x=wb; }
  if(uK[2]>0.){ fb=sdBall(p-uCen[2].xyz,2,uSurf2,gb); smin2(f,g,fb,gb,uK[2],wb); w.xz*=1.-wb; w.y=wb; }
  if(uGround.y>0.){ smin2(f,g,p.y-gGY,vec3(-uGround.z,1,-uGround.w),uGround.y,wb); w.xy*=1.-wb; w.z=wb; }
  return f;
}
vec3 solve(vec3 d, out vec3 n, out vec3 w){
  float r0 = selfRadius(d), t = r0, tm = r0*3.;
  for(int i=1;i<3;i++) if(uK[i]>0.){
    float c = dot(d,uPlane[i].xyz);
    if(c>1e-3) tm = min(tm, max((uPlane[i].w+.07*uCen[0].w)/c, r0*.2));
  }
  if(uGround.y>0.){
    gGY = groundAt(d.xz*r0);
    if(d.y<-1e-3) tm = min(tm, (gGY-.035)/d.y);
    tm = min(tm, r0+uGround.y*.6);
  }
  t = min(t,tm);
  for(int i=0;i<9;i++){ float f=field(d*t,n,w); t = clamp(t-f*.95, 0., tm); if(abs(f)<4e-4) break; }
  n = normalize(n);
  return d*t;
}
/** The heap of snow around the foot. Undercut, so the ball's own rays cannot see it: a polar apron marched straight up. */
vec3 solveApron(vec2 a, float s, out vec3 n, out vec3 w){
  float R = uCen[0].w; n = vec3(0,1,0); w = vec3(0,0,1);
  if(uGround.y<=0.) return vec3(0);
  vec3 p = vec3(a.x,0.,a.y)*mix(R*.30, R*(.95+.12*uShp[0].y)+uGround.y*1.25, s); gGY = groundAt(p.xz); p.y = gGY;
  float top = -R*.25;
  for(int i=0;i<10;i++){ float f=field(p,n,w); if(f>-4e-4||p.y>=top) break; p.y = min(p.y-f*.95, top); }
  p.y += .024*uShp[0].y*(1.-smoothstep(.40,.85,s)) - .010*smoothstep(.45,.80,s) - (.03+.035*uShp[0].y)*smoothstep(.72,1.,s);
  n = normalize(n); return p;
}
vec3 solveAny(vec3 v, out vec3 n, out vec3 w){
  float l = length(v);
  return l<1.5 ? solve(v/l,n,w) : solveApron(v.xz/l, l-2., n, w);
}
`;

/** Relief shared by vertex (big shapes) and fragment (everything). Returns gradient (xyz) and height (w), metres. */
export const RELIEF_GLSL = /* glsl */ `
uniform vec4 uMat[3];      // packing, powder, glaze, dirt
uniform vec4 uMat2[3];     // freshly rolled 0..1, melt activity, seed, integrity loss
uniform float uFlow;       // melt clock
vec4 macroOne(vec3 q, vec4 m, vec4 m2){
  vec4 a = nFbm(q*1.25+m2.z), b = nFbm(q*3.6+m2.z*1.7), c = nGrain(q*.62+m2.z);
  float s = 1.-.75*m.z;
  float al = .020*(1.-.55*m.x)*s, bl = .0075*(1.-.8*m.x+.7*m.y)*s, cl = -.011*m.x*s*(1.-.6*m2.x);
  return vec4(a.xyz*1.25*al + b.xyz*3.6*bl + c.xyz*.62*cl, (a.w-.5)*al + (b.w-.5)*bl + (c.w-.5)*cl);
}
/** gravity-aligned flutes carved by meltwater */
vec4 flutes(vec3 p, float sag, float ny){
  vec3 wp = p+uOrigin, k = vec3(1.9,.30,1.9);
  vec4 a = nFbm(wp*k+.31), b = nFbm(wp*k*2.3+.7);
  float A = .034*sag*smoothstep(.95,.35,abs(ny));
  return vec4((a.xyz*k + b.xyz*k*2.3*.4)*A, (a.w-.5+(b.w-.5)*.4)*A);
}
vec4 macro(vec3 p, vec3 w, float ny){
  vec4 r = vec4(0); float w0 = 1.-w.x-w.y;
  if(w0>.004){ vec4 m = macroOne(uRot[0]*p, uMat[0], uMat2[0]); r += w0*vec4(m.xyz*uRot[0], m.w); }
  if(w.x>.004){ vec4 m = macroOne(uRot[1]*(p-uCen[1].xyz), uMat[1], uMat2[1]); r += w.x*vec4(m.xyz*uRot[1], m.w); }
  if(w.y>.004){ vec4 m = macroOne(uRot[2]*(p-uCen[2].xyz), uMat[2], uMat2[2]); r += w.y*vec4(m.xyz*uRot[2], m.w); }
  float sag = mix(mix(uShp[0].y,uShp[1].y,w.x),uShp[2].y,w.y);
  if(sag>.01) r += flutes(p,min(sag,1.),ny);
  return r;
}
`;

/** Decoration sockets: a pressed hole with a raised, slightly ragged lip. */
export const SOCKET_GLSL = /* glsl */ `
#define MAX_SOCK 20
uniform vec4 uSock[MAX_SOCK]; uniform vec4 uSockP[MAX_SOCK]; uniform int uSockN; // xyz pos, r | lip, depth, melt, -
/** x height, y dark; gradient added to g */
vec2 sockets(vec3 p, vec3 n, inout vec3 g){
  float h=0., dark=0.;
  for(int i=0;i<MAX_SOCK;i++){
    if(i>=uSockN) break;
    vec3 v = p-uSock[i].xyz; v -= n*dot(v,n); float r = uSock[i].w, d = length(v);
    if(d>r*3.2) continue;
    vec3 u = v/max(d,1e-4); float x = d/r;
    float a = (x-1.30)/.30, lip = exp(-a*a)*uSockP[i].x*(.45+1.1*nGrain(p*2.6+uSock[i].w*40.).w), b = x/.92, hole = exp(-b*b*b*b)*uSockP[i].y;
    h += lip-hole;
    g += u*(lip*(-2.*a/.34)/r + hole*(4.*b*b*b/.92)/r);
    dark = max(dark, (1.-smoothstep(.75,1.25,x))*uSockP[i].z);
  }
  return vec2(h,dark);
}
`;
