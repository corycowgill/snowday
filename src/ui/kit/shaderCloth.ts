import { HEAD } from './glsl';
/** Its own program: it is the slowest to compile and the loading screen does not need it. */
export const PUFFER = HEAD + /* glsl */ `
/* smooth noise needs no mips, and skipping them lets the compiler keep its branches */
vec4 n0(vec2 p){return textureLod(uNoise,p,0.);}
float gRow; float gSeam; float gAlong;
/* quilted height field, units */
float puffH(vec2 p,vec2 b,float ed){
  float P=qp.y,seed=qr.z,mode=qp.z; float h,sd,al,big;
  if(mode<1.5){
    float v=mode<.5?p.y+b.y:p.x+b.x, L=mode<.5?2.*b.y:2.*b.x; al=mode<.5?p.x:p.y;
    float N=max(1.,floor(L/P+.5)); P=L/N; float f=clamp(v/P,0.,N-.001); gRow=floor(f); f=fract(f);
    float t=abs(2.*f-1.); h=pow(max(0.,1.-pow(t,2.4)),.62); sd=min(f,1.-f)*P;
    gSeam=(v<P*.5||v>L-P*.5)&&((v<P*.5&&f<.5)||(v>L-P*.5&&f>.5))?1e3:sd; gAlong=al;
  } else {
    vec2 u=vec2(p.x+p.y,p.x-p.y)/P+seed*3.7; vec2 f=fract(u),t=abs(2.*f-1.); gRow=dot(floor(u),vec2(3.,7.));
    h=pow(max(0.,(1.-pow(t.x,2.4))*(1.-pow(t.y,2.4))),.55); vec2 s=min(f,1.-f)*P*.7071; sd=min(s.x,s.y); gSeam=sd; gAlong=s.x<s.y?(p.x-p.y)*.7071:(p.x+p.y)*.7071; al=gAlong;
  }
  float near=exp(-sd/(min(P,110.)*.20));
  float n=n0(vec2(al*.0135+gRow*.371+seed,sd*.004+gRow*.13)).a-.5, n2=n0(vec2(al*.029+gRow*.71+seed+sd*.003,.3+gRow*.31)).a-.5;
  big=n0(p*vec2(.0017,.0023)+seed*.37).r-.5;
  float e=clamp(ed/min(P*.42,44.),0.,1.); e=sqrt(max(0.,1.-(1.-e)*(1.-e)));
  return (h*(.30+big*.22)*min(P,150.)+(n*.30+n2*.10)*near*min(P,110.)*h*1.5)*(.25+.75*e)+e*min(P,90.)*.16;
}
void puffer(vec2 p,vec2 b){
  float r=qp.x,pw=qp.w; vec2 ib=b-pw*.6; vec3 s=rbox(p,b,r);
  vec4 c=vec4(0.); c=over(c,vec3(.016,.006,.045),softShadow(p,b,r,0.,26.,qr.y));
  if(s.x<1.5){
    vec2 e=vec2(1.6,0.); float d=-rbox(p,ib,r-pw*.6).x;
    float hx=puffH(p+e.xy,ib,-rbox(p+e.xy,ib,r-pw*.6).x),hy=puffH(p+e.yx,ib,-rbox(p+e.yx,ib,r-pw*.6).x),h=puffH(p,ib,d);
    float sd=gSeam,al=gAlong; vec3 n=normalize(vec3(-(hx-h)/e.x*qr.x,-(hy-h)/e.x*qr.x,1.));
    vec3 alb=lin(qa.rgb); float fade=clamp(6./px()*.22-.25,0.,1.);
    vec2 g=abs(fract(p/7.)-.5); alb*=1.+(smoothstep(.40,.5,max(g.x,g.y))*.16-.03)*fade; alb*=.94+.12*nz(p*.03).b;
    float ao=1.-.62*exp(-sd/(qp.y*.075))-.25*exp(-sd/(qp.y*.2)); ao*=.55+.45*smoothstep(0.,min(qp.y*.3,22.),d);
    vec3 col=light(alb,n,qr.w,ao);
    vec2 st=stitchAt(al,sd,8.5,5.5,1.55); col=mix(col,light(lin(qc.rgb),normalize(vec3(n.xy*.4,1.)),.1,.55+.45*st.y),st.x*step(sd,50.)*smoothstep(2.,10.,d));
    c=over(c,col,cover(s.x));
    if(pw>0.){ float w=(s.x+pw*.5)/(pw*.5); if(abs(w)<1.25){ vec2 t=perim(p,b,r); float tw=sin((t.x/6.5+w*.55)*PI); vec3 pn=normalize(vec3(s.yz*w+vec2(-s.z,s.y)*tw*.16,sqrt(max(.06,1.-w*w))));
      c=over(c,light(lin(qb.rgb)*(1.+tw*.10),pn,.45,1.-.35*smoothstep(-.2,-1.,w)),cover(abs(s.x+pw*.5)-pw*.5)); } }
  }
  emit(c);
}
void main(){ clipIt(); puffer(vP,q1.zw); }`;
export const CLOTH = HEAD + /* glsl */ `
void feltish(vec2 p,vec2 b,bool tape){
  float r=qp.x,k=qp.y,ins=qp.z; vec3 s=shp(p,b,r,k); float fz=nz(p*.045+qr.z).g-.5,f2=nz(p*.021).b-.5;
  float d=s.x+(tape?0.:fz*3.2+f2*1.1);
  vec4 c=vec4(0.); c=over(c,vec3(.016,.006,.045),softShadow(p,b,r,k,17.,qr.y));
  if(d<2.){
    vec3 alb=lin(qa.rgb),n; float ao=1.;
    if(tape){
      float amp=clamp((3./px()-1.4)*.6,0.,1.); vec2 w=vec2(p.x+(mod(floor(p.y/2.2),2.))*1.6,p.y);
      float we=cos(w.x*PI/1.6)*.5+.5,wf=cos(p.y*PI/1.1); float fold=nz(vec2(p.x*.0022+qr.z,.4)).r-.5;
      n=normalize(vec3(sin(p.x*PI/1.6)*.12*amp-fold*.25,wf*.10*amp+fold*.3,1.)); alb*=.93+.14*we*amp; alb*=.94+.12*nz(p*vec2(.004,.06)).b;
      float bd=smoothstep(1.2,.0,abs(s.x+6.)-1.6); alb=mix(alb,lin(qb.rgb)*(.85+.3*we*amp),bd); ao=.72+.28*smoothstep(0.,4.,-s.x);
      if(k>1.5&&k<2.5){ float fx=abs(p.x)-(b.x-b.y*1.35); ao*=1.-.35*smoothstep(-10.,0.,fx)*step(fx,0.); }
    } else {
      float a=nz(p*.017+qr.z).g-.5,e=nz(p*.017+vec2(.012,0.)+qr.z).g-.5,g=nz(p*.017+vec2(0.,.012)+qr.z).g-.5;
      float w=clamp(1.+d/5.,0.,1.); n=normalize(vec3((a-e)*1.1+s.y*w*.95,(a-g)*1.1+s.z*w*.95,1.));
      alb*=.86+.30*nz(p*vec2(.05,.031)).g; alb*=.95+.1*nz(p*.05).b; ao=.72+.28*smoothstep(-2.,7.,-d);
    }
    vec3 col=light(alb,n,tape?.22:.0,ao);
    if(ins>0.){ vec2 t=k<.5?perim(p,b-ins,max(2.,r-ins)):vec2(atan(p.y,p.x)*min(b.x,b.y),0.); float L=k<.5?t.y/max(1.,floor(t.y/14.+.5)):14.; if(k>1.5&&k<2.5) t.x=p.x;
      float sd=s.x+ins; vec2 st=stitchAt(t.x,sd,L*.62,L*.38,1.7); float sh=smoothstep(4.5,0.,abs(sd-1.2)); col*=1.-.22*sh; col=mix(col,light(lin(qc.rgb),vec3(0.,0.,1.),.2,.5+.5*st.y),st.x); }
    c=over(c,col,cover(d));
  }
  emit(c);
}
float flake(vec2 q){ float a=abs(q.x),b=abs(q.y); if(max(a,b)>7.5) return 0.; float m=min(a,b),M=max(a,b);
  return (m<.5&&M<7.5)||abs(a-b)<.5&&M<5.5||(m>.5&&m<1.5&&(abs(M-6.)<.5||abs(M-3.)<.5))||(abs(a+b-3.)<.5)?1.:0.; }
float motif(vec2 c,float kind){ // 0 ground, 1 motif, 2 accent
  if(kind<.5) return 0.; if(kind<1.5){ float y=mod(c.y,34.); if(y<17.) return flake(vec2(mod(c.x,20.)-9.5+.5,y-8.));
    if(y<18.||y>32.5) return 0.; if(y<19.||abs(y-32.)<.5) return 2.; float z=y-22.; if(z>=0.&&z<7.){ float t=abs(mod(c.x,8.)-4.); return abs(z-t-1.)<.5?1.:(abs(z-t-3.)<.5?2.:0.); } return 0.; }
  float s=mod(c.x,18.); return s<6.?0.:(s<9.?1.:(s<15.?0.:2.));
}
void knit(vec2 p,vec2 b){
  float r=qp.x,S=qp.y,kind=qp.z,prog=qp.w; vec3 sh=rbox(p,b,r); if(r<=0.) sh.x=max(abs(p.x)-b.x,abs(p.y)-b.y);
  vec4 c=vec4(0.); if(qr.y>0.) c=over(c,vec3(.016,.006,.045),softShadow(p,b,r,0.,20.,qr.y)*step(prog,2.)*smoothstep(-b.x-30.,-b.x+30.,mix(-b.x,b.x,min(prog,1.))-p.x));
  vec2 z=vec2(S,S*.86),q=(p+b)/z; float cx=floor(q.x),fx=fract(q.x)-.5,ax=abs(fx); float v=q.y+ax*.95-.45; float row=floor(v),fy=fract(v);
  float cols=2.*b.x/z.x,rows=2.*b.y/z.y; float ord=(cx+row/rows)/(cols+1.); 
  float w=(ax-.25)/.27; float prof=sqrt(max(0.,1.-w*w)); float along=sin(clamp(fy,0.,1.)*PI); float h=prof*pow(max(along,0.),.45);
  float m=motif(vec2(cx,row),kind); vec3 alb=lin(m<.5?qa.rgb:(m<1.5?qb.rgb:qc.rgb)); 
  float fib=nz(vec2(q.x*.21+fy*.10*sign(fx),q.y*.06)).g; float tw=sin((fy*3.+w*1.1)*PI*2.); alb*=.78+.36*fib+.05*tw;
  vec3 n=normalize(vec3(sign(fx)*w*.95+cos(fy*PI)*.18*sign(fx),-cos(fy*PI)*.75,.85));
  float ao=mix(.25,1.,smoothstep(0.,.85,h)); vec3 col=light(alb,n,.05,ao*qr.x);
  float a=cover(sh.x); if(prog<1.){ float e=(prog-ord)*(cols+1.); a*=smoothstep(0.,.35,e); col*=1.+smoothstep(2.5,0.,e)*.35; if(h<.12&&e<1.2) a*=.0; }
  c=over(c,col,a); emit(c);
}
void main(){
  clipIt(); vec2 p=vP,b=q1.zw; int t=int(qb.a+.5);
  if(t==1) feltish(p,b,false); else if(t==2) feltish(p,b,true);
  else if(t==3){ float d=rbox(p,b,qp.x).x,bl=qp.y; float a=1.-smoothstep(-bl,bl,d); outC=vec4(qa.rgb,1.)*a*qa.a; }
  else knit(p,b);
}`;
