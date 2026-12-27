import { HEAD } from './glsl';
/** Illustrated one-off pieces: sky arc, dial, snowballs, clock, logo, viewfinder. */
export const SCENE = HEAD + /* glsl */ `
uniform sampler2D uLogo;
const vec3 INK=vec3(.016,.006,.045);
vec3 satin(vec2 p,vec3 alb,float ang,float pitch,vec2 bend,float ao){
  vec2 T=vec2(cos(ang),sin(ang)),N=vec2(-T.y,T.x); float u=dot(p,T),v=dot(p,N)/pitch,id=floor(v),f=fract(v)*2.-1.; float amp=clamp((pitch/px()-1.3)*.55,0.,1.);
  float rn=fract(sin(id*12.9898)*43758.547),seg=abs(fract(u/46.+rn)-.5)*46.,br=smoothstep(1.4,0.,seg)*amp; alb*=1.+(rn-.5)*.16*amp;
  vec3 h=normalize(uL+vec3(0.,0.,1.)); float tl=dot(vec3(T,0.),h),sp=pow(max(0.,1.-tl*tl),18.);
  return light(alb,normalize(vec3(N*f*.7*amp+bend,1.)),.08,ao*(1.-.36*br)*(1.-.3*amp*abs(f*f*f)))+alb*uLC*sp*.35*nz(p*.004).r;
}
void skyArc(vec2 p,vec2 b){
  float prog=qp.x,dz=qp.y,thaw=qp.z,r=qp.w; vec3 s=rbox(p,b,r); if(s.x>1.5) discard;
  float u=p.x/b.x*.5+.5; float band=u+nz(vec2(floor(p.y/3.2)*.071,.2)).g*.06-.03;
  vec3 a=vec3(.98,.60,.62),m=vec3(.42,.66,.96),g=vec3(1.,.70,.28),e=vec3(.86,.30,.36);
  vec3 sky=mix(a,m,smoothstep(.02,.34,band)); sky=mix(sky,g,smoothstep(.62,.86,band)); sky=mix(sky,e,smoothstep(.88,1.,band)); sky=mix(sky,vec3(1.,.93,.84),smoothstep(-.2,1.1,p.y/b.y)*.38);
  vec3 col=satin(p,lin(sky),0.,3.2,s.yz*.7*smoothstep(-9.,0.,s.x),.66+.34*smoothstep(0.,9.,-s.x));
  float yb=qr.x; vec2 R=vec2(qr.y,qr.z); vec2 q=vec2(p.x,p.y-yb)/R; float l=length(q); float t=1.-atan(-q.y,q.x)/PI; float gl=length(q/R)/max(l,1e-3); float d=(l-1.)/max(gl,1e-4);
  if(q.y<.02){
    float dng=smoothstep(dz-.004,dz+.004,t); float w=mix(1.9,5.,dng); float tl=t*(R.x+R.y)*1.62;
    float sh=smoothstep(w+5.,w-1.,abs(d-1.5)); col*=1.-.28*sh;
    if(dng>.5){ float ph=fract(tl/9.+d*.05); float pulse=.8+.35*thaw*(.5+.5*sin(uTime*5.)); vec3 dc=mix(lin(vec3(.98,.24,.16)),lin(vec3(1.,.72,.2)),step(.5,ph))*pulse; col=mix(col,light(dc,normalize(vec3(0.,d/w*.8,1.)),.2,1.),cover(abs(d)-w)); }
    else { vec2 st=stitchAt(tl,d,9.,6.,1.9); float past=step(t,prog); col=mix(col,light(lin(mix(vec3(1.,.97,.9),vec3(1.,.72,.05),past)),vec3(0.,0.,1.),.2,.6+.4*st.y)*1.05,st.x); }
  }
  float hy=b.y*.62-10.*sin(p.x*.0125+.8)-6.*sin(p.x*.031+2.); float hd=hy-p.y; vec3 hc=satin(p,lin(mix(vec3(.80,.79,.95),vec3(1.,.965,.92),smoothstep(-26.,0.,hd))),.18+.25*cos(p.x*.0125+.8),3.1,vec2(0.,-.6*smoothstep(-10.,0.,hd)),1.); col*=1.-.25*smoothstep(7.,0.,hd)*step(0.,hd); col=mix(col,hc,cover(hd));
  vec4 c=over(vec4(0.),col,cover(s.x)); emit(c);
}
vec3 kindCol(float i){ return i<.5?vec3(.80,.86,1.):i<1.5?vec3(.27,.76,.56):i<2.5?vec3(.22,.55,.92):vec3(.42,.36,.66); }
void dial(vec2 p,vec2 b){
  float R=b.x,t0=qp.x,act=qp.y; vec2 q=p-vec2(0.,qp.z); float l=length(q); float a=atan(-q.y,q.x); float t=1.-a/PI; vec4 c=vec4(0.); float R0=R*.52;
  float d=max(abs(l-(R+R0)*.5)-(R-R0)*.5,q.y);
  if(q.y<2.){ float f=clamp(t,0.,.9999)*4.,i=floor(f),e=min(fract(f),1.-fract(f))*PI*l/4.; float gap=e-1.7; float on=1.-step(.5,abs(i-act)); vec3 k=kindCol(i); if(on<.5) k=mix(k,vec3(.36,.31,.52),.42);
    vec2 n=q/l; float ed=smoothstep(-8.,0.,max(d,-gap)); vec3 col=satin(vec2(l,t*220.),lin(k)*(on>.5?1.18:.80),1.5708,3.2,vec2(0.),1.-.35*ed); col=mix(col,INK,.0); c=over(c,col,cover(max(d,-gap))); }
  float na=PI*(1.-t0); vec2 T=vec2(cos(na),-sin(na)),N=vec2(-T.y,T.x); float u=dot(q,T),v=dot(q,N); float L=R*.90; float nd=max(abs(v)-mix(6.5,1.2,clamp(u/L,0.,1.)),max(u-L,-u-10.));
  vec2 qs=q-vec2(-uL.x*4.,5.); float us=dot(qs,T),vs=dot(qs,N); float ns=max(abs(vs)-mix(7.,1.5,clamp(us/L,0.,1.)),max(us-L,-us-10.)); c=over(c,INK,(1.-smoothstep(-2.,5.,ns))*.5);
  c=over(c,light(lin(qa.rgb),normalize(vec3(N*clamp(v/5.,-1.,1.)*.8,1.)),.85,1.),cover(nd)); float hd=l-11.; c=over(c,light(lin(qb.rgb)*(.7+.4*sin(atan(q.y,q.x)*2.+1.)),normalize(vec3(q/11.*.9,.7)),.9,1.),cover(hd)); c=over(c,light(lin(qa.rgb),normalize(vec3(q/6.,.8)),.8,1.),cover(l-5.));
  emit(c);
}
void ball(vec2 p,vec2 b){
  float R=b.x,melt=qp.x,seed=qp.y,hot=qp.z; float l=length(p); vec2 g=p/max(l,1e-3); float a=atan(p.y,p.x);
  float lum=(nz(vec2(cos(a),sin(a))*.10+seed).r-.5)*R*.16; float dr=melt*R*.06*max(0.,p.y/R)*(.6+.4*sin(a*9.+seed*9.)); float d=l-(R*.97+lum+dr); vec4 c=vec4(0.);
  float ds=length(p-vec2(-uL.x*5.,6.))-R; c=over(c,INK,(1.-smoothstep(-5.,12.,ds))*.42);
  if(d<1.5){ float x=clamp(l/R,0.,1.); vec3 n=normalize(vec3(g*pow(x,1.6)*1.05+(vec2(nz(p*.012+seed).g,nz(p*.012+seed+.37).g)-.5)*.8,1.05-x*.45));
    vec3 alb=mix(lin(vec3(1.,.965,.93)),lin(vec3(.70,.83,1.)),melt*.55); alb*=.9+.18*nz(p*.05+seed).b; float nl=dot(n,uL); vec3 col=mix(lin(vec3(.62,.60,.88)),lin(vec3(1.,.97,.93)),smoothstep(-.25,.85,nl))*alb*(uLC*.62+uAmb*.62);
    col+=uLC*pow(max(0.,dot(n,normalize(uL+vec3(0.,0.,1.)))),40.)*melt*.6; float inset=d+max(5.,R*.09); vec2 st=stitchAt(a*R,inset,7.5,5.,1.5); col=mix(col,light(lin(mix(vec3(.40,.34,.66),qa.rgb,hot)),vec3(0.,0.,1.),.1,.9),st.x*.95); c=over(c,col,cover(d)); }
  emit(c);
}
void joint(vec2 p,vec2 b){
  /* a row of cross stitches */ float n=max(2.,floor(b.x/13.)); float w=2.*b.x/n; float x=(fract((p.x+b.x)/w)-.5)*w; float ww=qp.y; vec4 c=vec4(0.); if(abs(p.x)>b.x) discard;
  float h=b.y*.78,k=w*.34; vec2 A=vec2(k,h); vec2 d1=normalize(A); float e1=abs(x*d1.y-p.y*d1.x),e2=abs(x*d1.y+p.y*d1.x),cl=max(abs(p.y)-h,abs(x)-k-1.); float d=max(min(e1,e2)-ww,cl);
  vec2 ps=p-vec2(0.,2.2); float d2=max(min(abs(x*d1.y-ps.y*d1.x),abs(x*d1.y+ps.y*d1.x))-ww,max(abs(ps.y)-h,abs(x)-k-1.)); c=over(c,INK,(1.-smoothstep(-1.,3.,d2))*.6);
  float f=min(e1,e2)/ww; c=over(c,light(lin(qa.rgb)*(1.+qp.x*.5),normalize(vec3(0.,f*.6,1.)),.3,1.-.35*f*f),cover(d)); emit(c);
}
void ruler(vec2 p,vec2 b){
  float upc=qp.x; float cm=(b.y-p.y)/upc; float m10=abs(fract(cm/10.+.5)-.5)*10.*upc,m50=abs(fract(cm/50.+.5)-.5)*50.*upc; vec3 s=rbox(p,b,3.); vec4 c=vec4(0.);
  c=over(c,INK,(1.-smoothstep(-4.,9.,rbox(p-vec2(-uL.x*4.,4.),b,3.).x))*.4);
  float amp=clamp((3./px()-1.4)*.6,0.,1.); vec3 alb=lin(qa.rgb)*(.93+.08*amp*cos(p.x*PI/1.2)*cos(p.y*PI/1.2)); float tk=max(step(m10,1.1)*step(b.x-p.x,b.x*.8),step(m50,1.7)*step(b.x-p.x,b.x*1.5)); alb=mix(alb,lin(qb.rgb),tk*.92);
  float lit=smoothstep(1.5,0.,(b.y-p.y)-qp.y); alb=mix(alb,alb*vec3(.42,.36,.52),1.-lit); c=over(c,light(alb,normalize(vec3(p.x/b.x*.35,0.,1.)),.1,1.),cover(s.x)); emit(c);
}
void finder(vec2 p,vec2 b){
  vec4 c=vec4(0.); vec2 q=abs(p); vec2 u=p/b; float v=dot(u*u,vec2(.55,.62)); c=over(c,INK,smoothstep(.45,1.25,v)*.62);
  vec2 k=b-qp.xy; float L=qp.z,w=5.5; float da=max(abs(q.x-k.x)-w,max(q.y-k.y-w,k.y-L-q.y)),db=max(abs(q.y-k.y)-w,max(q.x-k.x-w,k.x-L-q.x)); float d=min(da,db);
  c=over(c,INK,(1.-smoothstep(-2.,9.,d-1.))*.55); vec3 col=satin(p,lin(qa.rgb),da<db?0.:1.5708,3.2,vec2(0.),1.); c=over(c,col,cover(d));
  float cr=min(max(abs(p.x)-1.6,abs(abs(p.y)-22.)-9.),max(abs(p.y)-1.6,abs(abs(p.x)-22.)-9.)); c=over(c,INK,cover(cr-2.4)*.75); c=over(c,vec3(1.,.93,.82),cover(cr)*.95); emit(c);
}
void clockFace(vec2 p,vec2 b){
  float R=b.x,l=length(p),a=atan(p.x,-p.y); vec4 c=vec4(0.); vec3 alb=lin(qa.rgb); vec2 g=p/max(l,1e-3); float t=fract(a/(2.*PI)+1.);
  vec3 col=satin(p,alb,.5,3.4,g*.5*smoothstep(R-14.,R,l),1.); float k=abs(fract(t*12.+.5)-.5)/12.*2.*PI*l; float maj=step(abs(fract(t*4.+.5)-.5),.02); float tk=max(k-mix(1.8,3.2,maj),abs(l-R*.83)-mix(5.,9.,maj)); col=mix(col,light(lin(qb.rgb),vec3(0.,0.,1.),.1,1.),cover(tk)); c=over(c,col,cover(l-R));
  for(int i=0;i<2;i++){ float an=i==0?qp.x:qp.y,L=i==0?R*.48:R*.72,w=i==0?6.:4.2; vec2 T=vec2(sin(an),-cos(an)),N=vec2(-T.y,T.x); vec2 ps=p-vec2(3.,5.); float us=dot(ps,T),vs=dot(ps,N); c=over(c,INK,(1.-smoothstep(-2.,5.,max(abs(vs)-w,max(us-L,-us-12.))))*.45);
    float u=dot(p,T),v=dot(p,N); float d=length(vec2(max(max(u-L,-u-12.),0.),v))-w; c=over(c,light(lin(i==0?qb.rgb:qc.rgb),normalize(vec3(N*clamp(v/w,-1.,1.)*.9,1.)),.8,1.),cover(d)); }
  c=over(c,light(lin(vec3(.75,.78,.86)),normalize(vec3(p/9.,.7)),.9,1.),cover(l-8.)); emit(c);
}
void logo(vec2 p,vec2 b){
  vec2 uv=p/b*.5+.5; vec2 ts=vec2(textureSize(uLogo,0)); float U=2.*b.x/ts.x; /* units per texel */
  vec2 e=vec2(1.5/ts.x,0.),e2=vec2(0.,1.5/ts.y); vec2 q=vec2(uv.x,uv.y*.5),qs=vec2(uv.x,.5+uv.y*.5); vec4 t=texture(uLogo,q),s=texture(uLogo,qs);
  float d=(t.r-.5)*96.*U,bk=(t.a-.5)*160.*U-30.; vec4 c=vec4(0.); vec4 sh=texture(uLogo,q-vec2(-uL.x*.012,.011)); float bs=(sh.a-.5)*160.*U-30.; c=over(c,INK,(1.-smoothstep(-16.,30.,bs))*.55);
  /* felt backing, merrowed edge */ vec2 gb=vec2(texture(uLogo,q+e).a-texture(uLogo,q-e).a,texture(uLogo,q+e2).a-texture(uLogo,q-e2).a); float gm=length(gb); gb=gm>1e-4?gb/gm:vec2(0.);
  vec3 fa=lin(vec3(.21,.13,.37))*(.82+.36*nz(p*.03).g); vec3 fc=light(fa,normalize(vec3(gb*.7*smoothstep(-20.,-8.,bk),1.)),0.,.5+.5*smoothstep(4.,18.,d)); c=over(c,fc,cover(bk));
  float mx=(bk+5.5)/5.5; float ph=(atan(p.y*1.7,p.x)*82.+mx*.5); float mf=fract(ph)*2.-1.; c=over(c,light(lin(vec3(1.,.72,.04)),normalize(vec3(gb*mx*.9,.75)),.2,1.-.45*mf*mf),cover(abs(bk+5.5)-5.5));
  vec4 ls=texture(uLogo,q-vec2(-uL.x*.005,.008)); c=over(c,INK,(1.-smoothstep(-6.,13.,(ls.r-.5)*96.*U))*.7*cover(bk));
  /* puffer letters */ if(d<6.){
    vec2 g=vec2(texture(uLogo,q+e).g-texture(uLogo,q-e).g,texture(uLogo,q+e2).g-texture(uLogo,q-e2).g); float top=step(uv.y,qp.x); float P=top>.5?qp.y:qp.z; float v=(uv.y-(top>.5?0.:qp.x))*2.*b.y/P+.5; float f=fract(v),r=floor(v); float sd=min(f,1.-f)*P; float n=nz(vec2(p.x*.0085+r*.37,sd*.001)).g-.5;
    float near=exp(-sd/(P*.16)); float dy=(f<.5?1.:-1.)*near*1.05; float wr=(nz(vec2((p.x+3.)*.0085+r*.37,sd*.001)).g-.5-n)*near*5.;
    vec3 nn=normalize(vec3(-g.x*15.-wr*1.7,-g.y*15.-dy,1.)); vec3 alb=lin(mix(qb.rgb,qa.rgb,top)); vec2 gr=abs(fract(p/7.)-.5); alb*=1.+(smoothstep(.40,.5,max(gr.x,gr.y))*.14-.03)*clamp(1.4/px()-.6,0.,1.);
    float ao=(1.-.5*exp(-sd/(P*.06)))*(.5+.5*smoothstep(0.,-17.,d)); vec3 col=light(alb,nn,.62,ao); vec2 s2=stitchAt(p.x,sd,9.,6.,1.7); col=mix(col,light(lin(vec3(1.,.93,.80)),vec3(0.,0.,1.),.1,.95),s2.x*smoothstep(-9.,-13.,d)); c=over(c,col,cover(d));
    vec2 gd=vec2(texture(uLogo,q+e).r-texture(uLogo,q-e).r,texture(uLogo,q+e2).r-texture(uLogo,q-e2).r); float gl=length(gd); gd=gl>1e-4?gd/gl:vec2(0.); float w=(d+1.)/4.2; c=over(c,light(lin(vec3(1.,.93,.82)),normalize(vec3(gd*w*.95,sqrt(max(.1,1.-w*w)))),.3,1.),cover(abs(d+1.)-4.2)); }
  /* snow lying on top */ float sd=(s.r-.5)*96.*U; vec4 ss=texture(uLogo,qs-vec2(-uL.x*.004,.0045)); c=over(c,INK,(1.-smoothstep(-3.,9.,(ss.r-.5)*96.*U))*.45*step(.02,c.a));
  if(sd<2.){ vec2 g=vec2(texture(uLogo,qs+e).g-texture(uLogo,qs-e).g,texture(uLogo,qs+e2).g-texture(uLogo,qs-e2).g); vec2 lm=vec2(nz(p*.013).g-nz(p*.013+vec2(.01,0.)).g,nz(p*.013).g-nz(p*.013+vec2(0.,.01)).g)*2.2; vec3 n=normalize(vec3(-g*13.+lm,1.)); float nl=smoothstep(-.35,.8,dot(n,uL));
    vec3 col=mix(lin(vec3(.70,.69,.95)),lin(vec3(1.,.975,.94)),nl)*(uLC*.64+uAmb*.64); float gk=step(.985,nz(floor(p/2.2)*.0173).b); gk*=step(.6,fract(nz(floor(p/2.2)*.0173+.5).b+uTime*.35)); col+=gk*.5*nl; c=over(c,col,cover(sd)); }
  float sw=qp.w; float gx=abs(p.x*.9+p.y*.4-mix(-b.x*1.3,b.x*1.3,sw)); c.rgb+=c.a*step(d,0.)*smoothstep(60.,0.,gx)*.22; emit(c);
}
void main(){
  clipIt(); vec2 p=vP,b=q1.zw; int t=int(qb.a+.5);
  if(t==0) skyArc(p,b); else if(t==1) dial(p,b); else if(t==2) ball(p,b); else if(t==3) joint(p,b); else if(t==4) ruler(p,b); else if(t==5) finder(p,b);
  else if(t==6) logo(p,b); else if(t==7) clockFace(p,b);
  else if(t==8){ vec2 u=p/b*.5+.5; float k=qp.x<.5?1.-u.y:qp.x<1.5?u.y:qp.x<2.5?1.-u.x:dot(p/b,p/b)*.6; k=clamp(k,0.,1.); k=k*k*(3.-2.*k); outC=vec4(qa.rgb,1.)*k*qa.a; }
  else if(t==9){ float l=length(p),a=atan(p.y,p.x),R=b.x*(.72+.5*(nz(vec2(cos(a),sin(a))*.13+qp.x).r-.3)); float d=l-R; vec3 n=normalize(vec3(p/R*.9+(vec2(nz(p*.03+qp.x).g,nz(p*.03+qp.x+.4).g)-.5),.8)); vec3 col=mix(lin(vec3(.62,.60,.90)),lin(vec3(1.,.97,.93)),smoothstep(-.3,.8,dot(n,uL))); emit(over(vec4(0.),col,cover(d))); }
  else if(t==10){ float l=length(p)/b.x,a=atan(p.y,p.x)+qp.x; float r=smoothstep(.1,.5,.5+.5*cos(a*9.)); outC=vec4(qa.rgb,1.)*r*(1.-smoothstep(.2,1.,l))*qa.a; }
  else if(t==11){ /* snow lying along an edge; melts back and drips */ float am=qp.x,seed=qp.y; float n=nz(vec2(p.x*.0016+seed,.3)).r,n2=nz(vec2(p.x*.0031+seed,.7)).r; float e=smoothstep(0.,70.,b.x-abs(p.x)); e=sqrt(e); float ym=b.y*.2;
    float y0=ym-(5.+n*b.y*1.5)*am*e,y1=ym+(4.+n2*n2*b.y*3.4)*sqrt(am)*e; float d=max(y0-p.y,p.y-y1)*.8; float vis=smoothstep(.02,.10,am)*smoothstep(0.,.12,e); vec4 c=vec4(0.); c=over(c,INK,(1.-smoothstep(-2.,8.,max(y0-p.y,p.y-y1-4.)))*.4*vis);
    float h=clamp((p.y-y0)/max(y1-y0,1.),0.,1.); vec3 nn=normalize(vec3((nz(p*.010+seed).g-.5)*.9,mix(-.75,.75,h),.85)); vec3 col=mix(lin(vec3(.66,.65,.93)),lin(vec3(1.,.98,.95)),smoothstep(-.35,.6,dot(nn,uL)))*(uLC*.64+uAmb*.66); c=over(c,col,cover(d)*vis); emit(c); }
  else discard;
}`;
