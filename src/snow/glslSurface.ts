/** Fragment-side snow look: micro relief, flakes, cracks, melt glaze, embedded debris. Fills a SnowSurf. */
export const MICRO_GLSL = /* glsl */ `
struct SnowSurf { vec3 n; vec3 nc; vec3 alb; float rough; float coat; float coatR; float ao; float thin; float glint; float wet; float snow; vec3 emis; };
uniform float uDetail;

vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }

/** layered plates left by snow rolled on in sheets: soft ramps ending in a torn edge */
vec4 plates(vec3 q, float f, float n){
  vec4 a = nFbm(q*f), w = nFbm(q*f*5.3+.37);
  float t = (a.w+.10*(w.w-.5))*n, x = fract(t);
  float e = .34, st = smoothstep(0.,e,x), dst = x<e ? 6.*(x/e)*(1.-x/e)/e : 0.;
  return vec4((a.xyz*f+.10*w.xyz*f*5.3)*n*(dst-1.), st-x);
}
struct Micro { vec4 h; float cav; };
Micro microOne(vec3 q, vec4 m, vec4 m2){
  vec4 r = vec4(0); float cav = 0.;
  q += m2.z;
  float dry = 1.-m.z, loose = clamp(1.-m.x,0.,1.);
  // rolled-on sheets: only here and there, as soft overlapping lips
  vec4 mk = nFbm(q*.9+.23);
  float pm = smoothstep(.46,.66,mk.w);
  float pa = .0085*(.03+.97*m2.x)*loose*(.2+.8*dry)*(1.-.6*m.y)*pm;
  vec4 pl = plates(q, 1.15, 4.); r += pl*pa; cav += (pl.w-.35)*pa*70.;
  // clods pressed on while rolling, then crumbs between them
  vec4 mc = nFbm(q*1.9+.6); float cp = smoothstep(.36,.64,mc.w+.22*m.y+.10*m2.x-.16*m.x);
  float ga = .0125*(.30+.70*loose)*mix(.18,1.,dry)*cp;
  vec4 g0 = nGrain(q*1.75+.13), g1 = nGrain(q*3.7), g2 = nGrain(q*8.3+.4);
  r += vec4(g0.xyz*1.75,g0.w-.5)*ga; cav += (g0.w-.62)*ga*95.;
  float gc = .0050*(.30+.70*loose+.3*m.y)*mix(.12,1.,dry)*(.35+.65*(1.-cp));
  r += vec4(g1.xyz*3.7,g1.w-.5)*gc; cav += (g1.w-.6)*gc*150.;
  float gb = .0021*(.55+.7*m.y+.25*m2.x)*mix(.10,1.,dry)*(1.-.55*m.x);
  r += vec4(g2.xyz*8.3,g2.w-.5)*gb; cav += (g2.w-.55)*gb*300.;
  // sintered grain
  vec4 f1 = nGrain(q*26.+.2), f2 = nFbm(q*11.);
  float fa = .00085*mix(.22,1.,dry)*(1.-.25*m.x)*uDetail;
  r += vec4(f1.xyz*26.,f1.w-.5)*fa; cav += (f1.w-.55)*fa*420.;
  float fb = .0021*mix(.15,1.,dry)*(1.-.35*m.x);
  r += vec4(f2.xyz*11.,f2.w-.5)*fb;
  // melt-freeze "corn" grains: snow does not go smooth when it thaws, it goes coarse and glassy
  if(m.z>.02){ vec4 cn=nGrain(q*17.+.7), ct=nGrain(q*6.1+.2); float ca=.00105*smoothstep(0.,.45,m.z)*uDetail, cb=.0024*m.z;
    r += vec4(cn.xyz*17.,cn.w-.5)*ca+vec4(ct.xyz*6.1,ct.w-.5)*cb; cav += (cn.w-.62)*1.5*smoothstep(0.,.5,m.z)+(ct.w-.6)*.8*m.z; }
  Micro o; o.h=r; o.cav=cav; return o;
}

`;

export const SURF_GLSL = /* glsl */ `
uniform float uCrack; uniform vec4 uCrackO[3];   // local dir, reach
/** distance to the nearest *broken* border of a 3D voronoi; most borders stay whole, so breaks branch and die out */
float cellEdge(vec3 x, float keep){
  vec3 b=floor(x), f=fract(x), mr=vec3(0), mo=vec3(0); float md=8., m2=8.;
  for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec3 o=vec3(i,j,k), r=o+h33(b+o)-f; float d=dot(r,r); if(d<md){m2=md;md=d;mr=r;mo=o;} else m2=min(m2,d); }
  if(sqrt(m2)-sqrt(md)>.24) return .12;          // provably nowhere near a border: skips the costly half for most pixels
  md=8.;
  for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec3 o=vec3(i,j,k), r=o+h33(b+o)-f, e=r-mr;
    if(dot(e,e)>1e-4 && h33(2.*b+mo+o+19.).y<keep) md=min(md,dot(.5*(mr+r),normalize(e))); }
  return md;
}
/** signed "openness" of fissures at a ball-local point: >0 inside a crack, metres */
float fissure(vec3 q, float R){
  vec3 d = normalize(q); float reach=-1.;
  for(int i=0;i<3;i++) if(uCrackO[i].w>0.) reach=max(reach, uCrackO[i].w - acos(clamp(dot(d,uCrackO[i].xyz),-1.,1.)));
  vec4 w1=nFbm(q*1.6), w2=nFbm(q*7.);
  reach += (w1.w-.5)*.9;
  if(reach<=0.) return -1.;
  vec3 x = q + (w1.xyz*.012+w2.xyz*.0022);
  float o = smoothstep(0.,1.3,reach);
  float a = R*.021*o*(.25+.75*uCrack)*(.35+1.1*w2.w) - cellEdge(x/(R*.80)+3.1,.62)*R*.80;
  float o2 = smoothstep(.25,1.2,reach)*smoothstep(.25,.8,uCrack);
  if(o2>0.) a=max(a, R*.0075*o2*(.3+1.2*w2.w)-cellEdge(x/(R*.36)+7.7,.16+.26*uCrack)*R*.36);
  return a;
}

/** meltwater runs: threads that follow gravity in world space and carry beads down with them */
vec4 rivulets(vec3 wp, float amt, out float water){
  vec4 w = nFbm(wp*vec3(1.1,1.7,1.1)+.13);
  vec3 q = wp + vec3(w.x,0.,w.z)*.0045, k = vec3(3.3,.11,3.3);
  vec4 a = nFbm(q*k), on = nFbm(wp*vec3(1.6,.55,1.6)+vec3(0.,uFlow*.012,0.)+.47);
  float v = a.w-.47, wd = mix(.014,.034,amt);
  float x = v/wd, th = exp(-x*x)*smoothstep(.62-.30*amt,.80-.30*amt,on.w);
  vec3 g = a.xyz*k*(-2.*x/wd)*th;
  vec3 kb = vec3(4.,1.5,4.); vec4 bd = nGrain(q*kb+vec3(0.,uFlow*.42,0.));
  float bead = smoothstep(.66,.90,bd.w)*th;
  water = clamp(th*.8+bead,0.,1.);
  float A = .0015;
  return vec4(g*A*(1.+1.4*bead) + bd.xyz*kb*th*.0014*step(.6,bd.w), th*A*(1.+1.4*bead));
}

/** grass blades and leaf crumbs frozen into the surface */
float flecks(vec3 q, vec3 n, float px, float dirt, out vec3 col){
  float m=0.; col=vec3(0);
  for(int l=0;l<4;l++){
    float s = l==0?13.:l==1?19.:l==2?9.:29.; vec3 x=q*s+float(l)*13.7, b=floor(x), f=fract(x)-.5, h=h33(b), h2=h33(b+71.);
    if(h.x>dirt*(l==2?.16:.5)) continue;
    vec3 ax=h2-.5; ax=normalize(ax-n*dot(ax,n)); vec3 sd=cross(n,ax); vec3 p=f-(h.yzx-.5)*.14; float dn=dot(p,n); if(abs(dn)>.2) continue; p-=n*dn*(1.-.3*step(1.5,abs(float(l)-2.)));
    float u=dot(p,ax), v=dot(p,sd)+(h2.x-.5)*2.2*u*u, t=u/.30, wd, k;
    if(l==2){ wd=.15*(1.-t*t)*(1.-.35*t)*(1.+.16*sin(u*55.)); k=(1.-smoothstep(wd*.86,wd,abs(v)))*step(abs(t),1.);
      vec3 c=mix(vec3(.13,.045,.018),vec3(.36,.17,.05),h2.y)*(.75+.5*nFbm(q*9.).w); c*=1.-.45*(1.-smoothstep(.0,.018,abs(v)))-.2*(1.-smoothstep(.0,.03,abs(fract(u*9.+abs(v)*5.)-.5))); if(k>m){m=k;col=c;} }
    else { wd=.021*(1.-.7*clamp(t*.5+.5,0.,1.)); float wa=max(wd,px*s); k=(1.-smoothstep(wa*.5,wa,length(vec2(max(abs(u)-.30,0.),v))))*wd/wa*smoothstep(.0,.35,h.z+.2); if(k>m){ m=k; col=mix(vec3(.075,.10,.022),vec3(.36,.29,.11),h2.y)*(.8+.5*t); } }
  }
  return m;
}

/** p: metres from ball centre (world axes); N: field normal; w: neighbour weights */
SnowSurf shadeSnow(vec3 p, vec3 N, vec3 w, vec3 V, float dist){
  SnowSurf s; s.emis=vec3(0); s.snow=1.;
  float w0=1.-w.x-w.y;
  vec4 m=w0*uMat[0]+w.x*uMat[1]+w.y*uMat[2], m2=w0*uMat2[0]+w.x*uMat2[1]+w.y*uMat2[2];
  vec4 mac=macro(p,w,N.y); Micro mi; mi.h=vec4(0); mi.cav=0.;
  { Micro a=microOne(uRot[0]*p,uMat[0],uMat2[0]); mi.h+=w0*vec4(a.h.xyz*uRot[0],a.h.w); mi.cav+=w0*a.cav; }
  if(w.x>.01){ Micro a=microOne(uRot[1]*(p-uCen[1].xyz),uMat[1],uMat2[1]); mi.h+=w.x*vec4(a.h.xyz*uRot[1],a.h.w); mi.cav+=w.x*a.cav; }
  if(w.y>.01){ Micro a=microOne(uRot[2]*(p-uCen[2].xyz),uMat[2],uMat2[2]); mi.h+=w.y*vec4(a.h.xyz*uRot[2],a.h.w); mi.cav+=w.y*a.cav; }
  float jn=4.*(w.x+w.y)*(1.-w.x-w.y);
  if(jn>.02){ vec4 a=nGrain(p*1.9+uOrigin*1.9+.3), b=nGrain((p+uOrigin)*4.3); float A=jn*(1.-.8*m.z); mi.h+=vec4(a.xyz*1.9*.016+b.xyz*4.3*.005,0.)*A; mi.cav+=((a.w-.6)*1.1+(b.w-.6)*.6)*A; }
  vec3 gs=vec3(0); vec2 so=sockets(p,N,gs);
  if(so.x>2e-4){ vec4 a=nGrain(p*5.3+.4), b=nGrain(p*11.); float A=min(so.x*220.,1.)*(1.-.8*m.z); mi.h+=vec4(a.xyz*5.3*.0042+b.xyz*11.*.0013,0.)*A; mi.cav+=((a.w-.6)*.9+(b.w-.6)*.5)*A; }
  vec3 gm=mac.xyz+gs, gd=gm+mi.h.xyz;
  float glz=m.z, water=0.;
  vec3 gc=gm*.9+mi.h.xyz*mix(.16,.55,glz);
  if(glz>.02){
    vec3 wp=p+uOrigin; float steep=smoothstep(.97,.6,abs(N.y));
    vec4 rv=rivulets(wp, glz*steep*(.35+.65*m2.y), water); water*=steep*smoothstep(.05,.5,glz);
    gc+=rv.xyz*steep; gd+=rv.xyz*steep*.5;
  }
  s.n=normalize(N-(gd-N*dot(gd,N)));
  s.nc=normalize(N-(gc-N*dot(gc,N)));
  // colour
  float cav=clamp(mi.cav,-1.,1.);
  s.alb=vec3(1.+.045*cav);
  s.alb=mix(s.alb,vec3(.70,.73,.93),clamp(-cav,0.,1.)*.30*(1.-.6*glz));
  s.ao=clamp(1.+.35*min(cav,0.),0.,1.)*(1.-.30*(w.x+w.y)*(1.-w.x-w.y)*2.)*(1.-.75*so.y);
  s.thin=.04+.16*clamp(cav,0.,1.)+.22*glz;
  // waterlogged snow: grains lose contrast, the body goes blue-grey and see-through
  s.wet=glz; s.alb*=mix(vec3(1),mix(vec3(.80,.87,.96),vec3(1.0),nFbm(p*2.1+uOrigin*.5).w),glz); s.alb=mix(s.alb,vec3(.60,.72,.84),water*.45);
  s.rough=mix(.86,.60,m.x*(1.-m.y));
  float film=smoothstep(.62-.45*glz,.85-.45*glz,nFbm((p+uOrigin)*vec3(1.5,.8,1.5)+.2).w);
  s.coat=clamp(glz*(.30+.70*film)+water*.8,0.,1.); s.coatR=mix(mix(.34,.13,film),.05,water)+.12*smoothstep(1.5,6.,dist);
  s.alb*=1.-.10*film*glz;
  s.glint=(1.-glz*.8);
  if(m.w>.015){ vec3 fc; float fk=flecks(uRot[0]*p,normalize(uRot[0]*N),dist*.0011,m.w,fc)*w0; s.alb=mix(s.alb,fc,fk*.95); s.thin*=1.-fk; s.snow*=1.-fk;
    float sm=smoothstep(.35,.85,nFbm(uRot[0]*p*1.1).w+m.w*.35-.1)*m.w; s.alb*=mix(vec3(1),vec3(.80,.73,.60),sm*.6); }
  if(uCrack>.01 && w0>.3){
    vec3 q=uRot[0]*p, vl=uRot[0]*V, nl=normalize(uRot[0]*N); float R=uCen[0].w;
    float a=fissure(q,R);
    if(a>-.02*R){
      // look into the crack: march the view ray inward until it meets a wall
      vec3 st=(-vl+nl*dot(vl,nl))/max(dot(vl,nl),.35); float dep=0.;
      if(a>0.){ dep=1.; float pa=a, D=R*.085; for(int i=1;i<=4;i++){ float z=float(i)/4.; z*=z; float na=fissure(q+st*D*z,R); if(na<0.){ float z0=float(i-1)/4.; dep=mix(z0*z0,z,pa/(pa-na)); break; } pa=na; } }
      float e=.0022; vec3 t1=normalize(cross(nl,vec3(.31,.9,.2))), t2=cross(nl,t1);
      vec3 ge=(t1*(fissure(q+t1*e,R)-a)+t2*(fissure(q+t2*e,R)-a))/e;
      float lip=exp(-pow(a/(.007*R),2.))*step(a,.004*R);
      vec3 gn=(ge*uRot[0])*lip*.75; s.n=normalize(s.n+gn); s.nc=normalize(s.nc+gn);
      float in_=smoothstep(-.0012,.0014,a);
      vec3 deep=mix(vec3(.62,.72,.95),vec3(.05,.10,.27),smoothstep(0.,.75,dep));
      s.alb=mix(s.alb,deep,in_); s.ao*=1.-.55*in_*dep; s.coat*=1.-in_; s.glint*=1.-in_;
      s.emis+=vec3(.02,.05,.12)*in_*(1.-dep);
    }
  }
  return s;
}
`;
