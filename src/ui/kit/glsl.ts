/** Shared GLSL: quad unpacking, shapes, thread and cloth lighting. Local space is design units, y down. */
export const VERT = /* glsl */ `
precision highp float; precision highp int;
in float aId; uniform highp sampler2D uData; uniform vec2 uView;
flat out vec4 q0; flat out vec4 q1; flat out vec4 qa; flat out vec4 qb; flat out vec4 qp; flat out vec4 qr; flat out vec4 qk; flat out vec4 qc;
out vec2 vP; out vec2 vS;
void main(){
  int id=int(aId+.5), q=id>>2, c=id&3; ivec2 t=ivec2((q&31)*8,q>>5);
  q0=texelFetch(uData,t,0); q1=texelFetch(uData,t+ivec2(1,0),0); qa=texelFetch(uData,t+ivec2(2,0),0); qb=texelFetch(uData,t+ivec2(3,0),0);
  qp=texelFetch(uData,t+ivec2(4,0),0); qr=texelFetch(uData,t+ivec2(5,0),0); qk=texelFetch(uData,t+ivec2(6,0),0); qc=texelFetch(uData,t+ivec2(7,0),0);
  vec2 k=vec2(float(c&1),float(c>>1))*2.-1.;
  vP=k*(q1.zw+qc.w); vec2 s=vP*q0.zw; s=q0.xy+vec2(q1.y*s.x-q1.x*s.y,q1.x*s.x+q1.y*s.y); vS=s;
  gl_Position=vec4(s.x/uView.x*2.-1.,1.-s.y/uView.y*2.,0.,1.);
}`;
export const HEAD = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
flat in vec4 q0; flat in vec4 q1; flat in vec4 qa; flat in vec4 qb; flat in vec4 qp; flat in vec4 qr; flat in vec4 qk; flat in vec4 qc;
in vec2 vP; in vec2 vS; out vec4 outC;
uniform sampler2D uNoise; uniform vec3 uL; uniform vec3 uLC; uniform vec3 uAmb; uniform float uTime; uniform float uPx;
#define PI 3.14159265
vec3 lin(vec3 c){return c*c;} vec3 enc(vec3 c){return sqrt(clamp(c,0.,1.));}
vec4 nz(vec2 p){return texture(uNoise,p);}
float px(){return uPx/max(.02,min(q0.z,q0.w));}
float cover(float d){return clamp(.5-d/px(),0.,1.);}
void clipIt(){ if(vS.x<qk.x||vS.y<qk.y||vS.x>qk.z||vS.y>qk.w) discard; }
/* premultiplied over, colours linear */
vec4 over(vec4 d,vec3 c,float a){return vec4(c*a+d.rgb*(1.-a),a+d.a*(1.-a));}
void emit(vec4 c){ float a=c.a; vec3 e=a>0.?enc(c.rgb/a):vec3(0.); outC=vec4(e*a,a)*qa.a; }
/* rounded box: distance + gradient */
vec3 rbox(vec2 p,vec2 b,float r){
  r=min(r,min(b.x,b.y)); vec2 s=vec2(p.x<0.?-1.:1.,p.y<0.?-1.:1.),q=abs(p)-b+r;
  if(q.x>0.&&q.y>0.){float l=max(length(q),1e-4);return vec3(l-r,s*q/l);}
  return q.x>q.y?vec3(q.x-r,s.x,0.):vec3(q.y-r,0.,s.y);
}
/* arc length along the outline of a rounded box, .y = quarter length */
vec2 perim(vec2 p,vec2 b,float r){
  r=min(r,min(b.x,b.y)); vec2 a=b-r,q=abs(p); float tot=a.x+a.y+r*PI*.5,s;
  if(q.x>a.x&&q.y>a.y) s=a.y+atan(q.y-a.y,q.x-a.x)*r;
  else if(q.x-b.x>q.y-b.y) s=q.y; else s=a.y+r*PI*.5+a.x-q.x;
  return vec2(s*(p.x*p.y<0.?-1.:1.),tot);
}
/* full clockwise 0..1 from the top centre */
float around(vec2 p,vec2 b,float r){
  vec2 e=perim(p,b,r); float s=abs(e.x)/e.y; // 0 at the side, 1 at top/bottom
  float t=p.y<0.?(1.-s)*.25:.25+s*.25; return p.x>=0.?t:1.-t;
}
vec3 shp(vec2 p,vec2 b,float r,float kind){
  if(kind<.5) return rbox(p,b,r);
  if(kind<1.5){ float R=min(b.x,b.y),l=max(length(p),1e-3),a=atan(p.y,p.x),n=r; float d=l-R*(1.-.045*(1.-abs(cos(a*n*.5)))); return vec3(d*.96,p/l); }
  if(kind<2.5){ vec3 d=rbox(p,b,2.); float e=(b.x-abs(p.x)); float n=(b.y-abs(p.y))*.62; float c=(n-e)*.85; c=n-e>0.?c:c; return c>d.x?vec3(c,p.x<0.?-.85:.85,p.y<0.?.5:-.5):d; }
  if(kind<3.5){ /* drop: circle with a point toward +x */ float R=b.y,l=max(length(p),1e-3); float c=l-R; vec2 q=vec2(p.x,abs(p.y)); vec2 n=normalize(vec2(R,sqrt(max(b.x*b.x-R*R,1.)))); float t=dot(q-vec2(b.x,0.),n); float w=q.x*n.y-q.y*n.x; float d=(q.x>n.x*R*.98)?max(t,-q.x):c; if(q.x>n.x*R*.98) d=t; return vec3(d,p/l); }
  /* tag: rounded box, left end cut to a point */ vec3 d=rbox(p,b,r); float c=dot(vec2(-p.x-b.x+b.y*.55,abs(p.y)),vec2(.8,.6))-b.y*.55; return c>d.x?vec3(c,-.8,p.y<0.?-.6:.6):d;
}
float softShadow(vec2 p,vec2 b,float r,float kind,float blur,float amt){
  vec2 o=vec2(-uL.x*9.,7.+abs(uL.y)*5.); float d=shp(p-o,b,r,kind).x; float s=1.-smoothstep(-blur*.7,blur,d);
  float c=1.-smoothstep(0.,5.,shp(p-vec2(0.,2.),b,r,kind).x); return (s*.75+c*.35)*amt;
}
vec3 light(vec3 alb,vec3 n,float gloss,float ao){
  float nl=dot(n,uL); float dif=smoothstep(-.45,1.05,nl);
  vec3 h=normalize(uL+vec3(0.,0.,1.)); float nh=clamp(dot(n,h),1e-3,1.);
  float s=pow(nh,mix(10.,46.,gloss))*gloss; float rim=pow(clamp(1.-n.z,1e-3,1.),2.5);
  /* creases keep their hue: light bounced inside a fold takes the cloth's own colour */
  vec3 ac=ao*mix(alb/max(max(alb.r,alb.g),max(alb.b,.02)),vec3(1.),clamp(ao*1.1,0.,1.)); vec3 c=alb*(uAmb*ac*(.58-.26*n.y)+uLC*dif*dif*1.06*mix(vec3(1.),ac,.7));
  return c+uLC*s*.42*ao+uAmb*rim*.16*ao*(.6-.4*n.y);
}
/* a running stitch: t along, d across; returns alpha, height-ish light */
vec2 stitchAt(float t,float d,float len,float gap,float w){
  float L=len+gap,u=(fract(t/L)-.5)*L; vec2 q=vec2(max(abs(u)-len*.5+w,0.),d); float l=length(q);
  return vec2(cover(l-w),1.-.75*smoothstep(-.2,1.,d/w)*(1.)+.25*cos(u*2.2)*.2);
}
`;
