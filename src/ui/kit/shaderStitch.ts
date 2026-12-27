import { HEAD } from './glsl';
export const STITCH = HEAD + /* glsl */ `
/* satin fill: rows of parallel thread, brick-broken, with an anisotropic sheen */
vec3 satin(vec2 p,vec3 alb,float ang,float pitch,vec2 bend,float sheen,float ao){
  vec2 T=vec2(cos(ang),sin(ang)),N=vec2(-T.y,T.x); float u=dot(p,T),v=dot(p,N)/pitch; float id=floor(v),f=fract(v)*2.-1.;
  float amp=clamp((pitch/px()-1.3)*.55,0.,1.); float rn=fract(sin(id*12.9898)*43758.547); float seg=abs(fract((u/52.)+rn)-.5)*52.;
  alb*=1.+(rn-.5)*.18*amp; float br=smoothstep(1.4,.0,seg)*amp; 
  vec3 n=normalize(vec3(N*f*.75*amp+bend,1.)); vec3 h=normalize(uL+vec3(0.,0.,1.)); float tl=dot(vec3(T,0.),h);
  float sp=pow(max(0.,1.-tl*tl),18.)*(.55+.45*(1.-abs(f)*amp)); float wv=nz(p*.0035).r;
  vec3 c=light(alb,n,.08,ao*(1.-.38*br)*(1.-.34*amp*abs(f*f*f))); return c+alb*uLC*sp*sheen*(.35+.9*wv);
}
/* overlocked edge between d=-w and 0 */
vec4 merrow(vec2 p,vec3 s,vec2 t,float w,vec3 alb){
  float x=(s.x+w*.5)/(w*.5); float n=max(4.,floor(t.y/4.6+.5)); float ph=t.x/t.y*n+x*.42; float amp=clamp((4.6/px()-1.1)*.6,0.,1.);
  float f=(fract(ph)*2.-1.)*amp,id=floor(ph); float rn=fract(sin(id*78.233)*4375.85); alb*=.93+.14*rn*amp;
  vec3 nn=normalize(vec3(s.yz*x*.95+vec2(-s.z,s.y)*f*.55,sqrt(max(.08,1.-x*x*.9))));
  return vec4(light(alb,nn,.3,(1.-.45*f*f*abs(f))*(1.-.3*smoothstep(-.3,-1.,x))),cover(abs(s.x+w*.5)-w*.5));
}
void patchy(vec2 p,vec2 b){
  float r=qp.x,k=qp.y,w=qp.z,ang=qp.w; vec3 s=shp(p,b,r,k); vec4 c=vec4(0.); c=over(c,vec3(.016,.006,.045),softShadow(p,b,r,k,20.,qr.y));
  if(s.x<1.5){ float d=-s.x-w; vec2 bend=s.yz*.55*smoothstep(12.,0.,d); vec3 alb=lin(qa.rgb)*(1.-.35*qr.w);
    vec3 col=satin(p,alb,ang,3.3,bend,qr.x,.62+.38*smoothstep(0.,9.,d)); 
    c=over(c,col,cover(s.x+w*.5)); vec2 t=k<.5?perim(p,b,r):vec2(atan(p.y,p.x)*min(b.x,b.y),PI*min(b.x,b.y));
    vec4 m=merrow(p,s,t,w,lin(qb.rgb)*(1.-.25*qr.w)); c=over(c,m.rgb,m.a); }
  emit(c);
}
void keycap(vec2 p,vec2 b){
  float r=qp.x,pr=qp.y,prog=qp.z; vec4 c=vec4(0.); c=over(c,vec3(.016,.006,.045),softShadow(p,b,r,0.,11.,qr.y));
  vec3 s=rbox(p,b,r); float w=s.x+2.; vec3 sk=light(lin(qb.rgb),normalize(vec3(s.yz*smoothstep(-6.,0.,s.x)*1.1,.8)),.5,.75+.25*smoothstep(b.y,-b.y,p.y)); c=over(c,sk,cover(s.x));
  vec2 o=vec2(0.,-3.5+pr*4.),tb=b-vec2(5.,6.); vec3 t=rbox(p-o,tb,r-4.); float ed=smoothstep(-5.,0.,t.x);
  vec2 uu=(p-o)/tb; vec3 n=normalize(vec3(t.yz*ed*.9-uu*.12,1.)); vec3 col=light(lin(qa.rgb),n,.6,1.);
  float shine=(1.-smoothstep(.0,.42,abs(uu.y+.70)))*(1.-smoothstep(.55,1.,abs(uu.x))); col+=uLC*shine*.12; c=over(c,col,cover(t.x));
  if(prog>0.){ float a=around(p,b,r); float g=cover(abs(s.x+2.6)-2.9); c=over(c,lin(qb.rgb)*.35,g*.9); float tw=.85+.15*sin(a*perim(p,b,r).y*4.*.75); c=over(c,lin(qc.rgb)*1.05*tw,g*smoothstep(.004,-.004,a-prog)); }
  emit(c);
}
void ring(vec2 p,vec2 b){
  float R=qp.x,th=qp.y,l=length(p); vec2 g=p/max(l,1e-3); float x=(l-(R-th*.5))/(th*.5); float d=abs(l-(R-th*.5))-th*.5; vec4 c=vec4(0.);
  float ds=abs(length(p-vec2(-uL.x*6.,6.))-(R-th*.5))-th*.5; c=over(c,vec3(.016,.006,.045),(1.-smoothstep(-5.,13.,ds))*qr.y);
  float a=atan(p.x,-p.y)/(2.*PI); a=a<0.?a+1.:a; float on=smoothstep(.003,-.003,a-qp.z)*step(.001,qp.z);
  float ph=a*floor(2.*PI*R/7.)+x*.6; float f=fract(ph)*2.-1.; vec3 alb=mix(lin(qb.rgb),lin(qa.rgb),on)*(.86+.28*nz(vec2(a*6.,x*.09)).g);
  vec3 n=normalize(vec3(g*x*.95+vec2(-g.y,g.x)*f*.5,sqrt(max(.1,1.-x*x*.9)))); c=over(c,light(alb,n,.08,1.-.4*f*f*abs(f)),cover(d)); emit(c);
}
void bar(vec2 p,vec2 b){
  float r=qp.x; vec3 s=rbox(p,b,r); vec4 c=vec4(0.); float sh=1.-smoothstep(-1.,5.,rbox(p-vec2(0.,2.5),b,r).x); c=over(c,vec3(.016,.006,.045),sh*qr.y);
  c=over(c,light(lin(qb.rgb)*(.85+.3*nz(p*.03).g),normalize(vec3(-s.yz*smoothstep(-5.,0.,s.x)*.7,1.)),0.,.8+.2*smoothstep(-b.y,b.y,p.y)),cover(s.x));
  float x=mix(-b.x+2.,b.x-2.,qp.y); vec3 q=rbox(p-vec2((x-b.x+2.)*.5-1.,0.),vec2(max(.1,(x+b.x-2.)*.5),b.y-2.5),r-2.);
  if(qp.y>.004) c=over(c,satin(p,lin(qa.rgb),1.35,3.2,q.yz*smoothstep(-b.y*.8,0.,q.x)*.8,.5,1.),cover(q.x)); emit(c);
}
void pullTab(vec2 p,vec2 b){
  vec4 c=vec4(0.); float H=b.y; vec2 q=p-vec2(0.,H*.18); float tw=b.x*(.62+.38*smoothstep(-H*.8,H*.8,q.y)); vec2 tb=vec2(tw,H*.80); vec3 s=rbox(q,tb,tw*.8);
  vec2 bp=p+vec2(0.,H-7.); float bl=abs(length(bp*vec2(1.,.8))-7.5)-2.4; float ds=min(rbox(q-vec2(-uL.x*5.,6.),tb,tw*.8).x,bl); c=over(c,vec3(.016,.006,.045),(1.-smoothstep(-4.,10.,ds))*qr.y);
  vec3 m=lin(qb.rgb); float env=.55+.45*sin(p.y*.16+p.x*.10+2.); vec3 n=normalize(vec3(s.yz*smoothstep(-5.,0.,s.x),.55)); c=over(c,light(m*(.55+.7*env),n,.95,1.),cover(s.x));
  vec3 e=rbox(q-vec2(0.,1.),tb-5.,tw*.8-5.); vec3 en=normalize(vec3(e.yz*smoothstep(-7.,0.,e.x)*.9,1.)); vec3 col=light(lin(qa.rgb),en,.9,1.); float gl=smoothstep(2.5,0.,abs(q.x+tw*.32)-1.6)*smoothstep(H*.55,H*.2,abs(q.y+H*.1)); col+=uLC*gl*.35; c=over(c,col,cover(e.x));
  c=over(c,light(m*(.5+.8*(.5+.5*sin(atan(bp.y,bp.x)*3.+1.))),normalize(vec3(bp*.08,1.)),.95,1.),cover(bl)); emit(c);
}
void main(){
  clipIt(); vec2 p=vP,b=q1.zw; int t=int(qb.a+.5);
  if(t==0) patchy(p,b); else if(t==1) keycap(p,b); else if(t==2) ring(p,b); else if(t==3) bar(p,b);
  else if(t==4){ float w=qp.y*.5; vec2 s=stitchAt(p.x+b.x,p.y,qp.x*.64,qp.x*.36,w); vec4 c=vec4(0.); float sh=stitchAt(p.x+b.x,p.y-1.8,qp.x*.64,qp.x*.36,w+.8).x; c=over(c,vec3(.016,.006,.045),sh*.35); c=over(c,light(lin(qa.rgb),normalize(vec3(0.,p.y/max(w,.5)*.8,1.)),.25,1.),s.x); emit(c); }
  else pullTab(p,b);
}`;
