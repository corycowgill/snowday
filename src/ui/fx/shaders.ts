/** Full-screen wipes. uP 0 = clear, 1 = fully covered; uDir +1 closing, -1 opening. Units are design units, origin centre, y up. */
export const FS_VERT = /* glsl */ `out vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
const HEAD = /* glsl */ `
in vec2 vU; out vec4 outC; uniform sampler2D uNoise; uniform sampler2D uFern; uniform vec3 uL; uniform vec3 uLC; uniform vec3 uAmb; uniform float uTime; uniform float uPx; uniform vec2 uView; uniform float uP; uniform float uDir;
#define PI 3.14159265
vec3 lin(vec3 c){return c*c;} vec4 nz(vec2 p){return texture(uNoise,p);} vec4 n0(vec2 p){return textureLod(uNoise,p,0.);} float cover(float d){return clamp(.5-d/uPx,0.,1.);}
vec4 over(vec4 d,vec3 c,float a){return vec4(c*a+d.rgb*(1.-a),a+d.a*(1.-a));}
void emit(vec4 c){ outC=vec4(c.a>0.?sqrt(clamp(c.rgb/c.a,0.,1.))*c.a:vec3(0.),c.a); }
vec3 rbox(vec2 p,vec2 b,float r){ vec2 s=vec2(p.x<0.?-1.:1.,p.y<0.?-1.:1.),q=abs(p)-b+r; if(q.x>0.&&q.y>0.){float l=max(length(q),1e-4);return vec3(l-r,s*q/l);} return q.x>q.y?vec3(q.x-r,s.x,0.):vec3(q.y-r,0.,s.y); }
vec3 light(vec3 alb,vec3 n,float g,float ao){ vec3 L=vec3(uL.x,-uL.y,uL.z); float nl=dot(n,L),dif=smoothstep(-.45,1.05,nl); vec3 h=normalize(L+vec3(0.,0.,1.)); float s=pow(clamp(dot(n,h),1e-3,1.),mix(10.,46.,g))*g; float rim=pow(clamp(1.-n.z,1e-3,1.),2.5); vec3 ac=ao*mix(alb/max(max(alb.r,alb.g),max(alb.b,.02)),vec3(1.),clamp(ao*1.1,0.,1.)); vec3 c=alb*(uAmb*ac*(.58+.26*n.y)+uLC*dif*dif*1.06*mix(vec3(1.),ac,.7)); return c+uLC*s*.42*ao+uAmb*rim*.16*ao; }
const vec3 INK=vec3(.016,.006,.045);
`;
export const ZIPPER = HEAD + /* glsl */ `
const float PITCH=168.,TH=25.;
float H,W,Y;
float gapAt(float y){ float d=y-Y; if(d<=0.) return 0.; float lam=mix(24.,640.,smoothstep(0.,.55,uP)); return W*1.32*(1.-exp(-d*d/(lam*(d+150.)))); }
float quilt(vec2 p){ float v=p.y/PITCH,f=fract(v),r=floor(v),t=abs(2.*f-1.),sd=min(f,1.-f)*PITCH; float h=pow(max(0.,1.-pow(t,2.4)),.6); float near=exp(-sd/26.); float n=n0(vec2(p.x*.0075+r*.371,sd*.002+r*.13)).a-.5,n2=n0(vec2(p.x*.017+r*.7,.3+r*.31+sd*.0015)).a-.5; float big=n0(p*vec2(.0008,.0012)).r-.5;
  float e=clamp((abs(p.x)-58.)/70.,0.,1.); e=sqrt(max(0.,1.-(1.-e)*(1.-e))); return (h*(.28+big*.18)*PITCH+(n*.26+n2*.09)*near*PITCH*h*1.4)*(.2+.8*e)+e*20.; }
vec4 metalTooth(vec4 c,vec2 q,float s){ vec3 r=rbox(q,vec2(13.,7.4),4.); if(r.x>8.) return c; c=over(c,INK,(1.-smoothstep(-1.,6.,rbox(q-vec2(2.,-3.),vec2(13.,7.4),4.).x))*.55); vec3 n=normalize(vec3(r.yz*smoothstep(-6.,0.,r.x)*1.1,.65)); float env=.55+.45*sin(q.y*.42+q.x*.16+s*2.+1.2); vec3 m=mix(vec3(.26,.27,.34),vec3(.95,.93,.90),env); return over(c,light(m,n,.95,1.),cover(r.x)); }
void main(){
  W=uView.x*.5; H=uView.y*.5; vec2 p=(vU-.5)*uView; Y=mix(-H-170.,H+190.,uP);
  float g=gapAt(p.y),sl=(gapAt(p.y+3.)-gapAt(p.y-3.))/6.; float ca=1./sqrt(1.+sl*sl); vec4 c=vec4(0.); float sd=p.x<0.?-1.:1.; float ax=abs(p.x); float d=(g-ax)*ca; // >0 in the opening
  c=over(c,INK,.55*smoothstep(70.,0.,d)*step(0.,d)*smoothstep(0.,60.,g));
  float x=(ax-g)*ca; vec2 q=vec2(sd*x,p.y);
  if(d<2.){ // coat
    vec2 e=vec2(3.,0.); vec2 fp=vec2(q.x,p.y+x*sl*.35); float h=quilt(fp); vec3 n=normalize(vec3(-(quilt(fp+e.xy)-h)/3.*.6,-(quilt(fp+e.yx)-h)/3.*.6,1.)); float f=fract(fp.y/PITCH),s=min(f,1.-f)*PITCH; float ao=(1.-.6*exp(-s/13.)-.2*exp(-s/40.))*(.55+.45*smoothstep(50.,110.,x));
    vec3 alb=lin(vec3(1.,.69,.02)); vec2 gr=abs(fract(fp/9.)-.5); alb*=1.+smoothstep(.42,.5,max(gr.x,gr.y))*.12; vec3 col=light(alb,n,.5,ao); float dash=smoothstep(.34,.30,abs(fract(fp.x/17.)-.5)); col=mix(col,light(lin(vec3(1.,.92,.74)),vec3(0.,0.,1.),.1,.95),dash*cover(s-2.1)*step(66.,x)); c=over(c,col,cover(d));
    /* knit tape beside the teeth */ if(x<58.){ float rib=.5+.5*cos(x*1.9),w2=.5+.5*cos(p.y*1.5+x*.6*sd); vec3 tc=light(lin(vec3(.95,.27,.18))*(.75+.25*rib*w2+.1),normalize(vec3(sd*.25*smoothstep(10.,34.,x),0.,1.)),.05,.55+.45*smoothstep(58.,40.,x)*smoothstep(-2.,16.,x)); c=over(c,tc,cover(x-57.)*cover(d)); float st=smoothstep(.36,.3,abs(fract(p.y/15.)-.5))*cover(abs(x-49.)-1.8); c=over(c,light(lin(vec3(1.,.93,.82)),vec3(0.,0.,1.),.1,1.),st*cover(d)); }
  }
  /* teeth: two combs, half a pitch apart, meeting on the centre line */
  float up=p.y-Y,al=up>0.?sqrt(up*up+g*g)*(1.+.08*smoothstep(0.,1.,sl))+Y+(ax-g)*sl*ca:p.y; /* chord length from the slider stands in for arc length, so spacing holds on the curve */
  for(int k=0;k<2;k++){ float s=k==0?-1.:1.; if(g>30.&&s!=sd) continue; float xx=g>30.?(ax-g)*ca:s*p.x-g,off=k==0?0.:TH,P2=TH*2.; float iy=floor((al-off)/P2+.5); vec2 r=vec2(s*(xx-7.),al-off-iy*P2); if(abs(xx)<40.) c=metalTooth(c,r,iy); }
  /* slider body and pull */
  vec2 z=p-vec2(0.,Y+6.); float bw=mix(36.,46.,smoothstep(-40.,40.,z.y)); vec3 b=rbox(z,vec2(bw,50.),20.); c=over(c,INK,(1.-smoothstep(-6.,26.,rbox(z-vec2(5.,-10.),vec2(bw,50.),20.).x))*.6);
  vec3 bn=normalize(vec3(b.yz*smoothstep(-15.,0.,b.x)*1.1,.7)); float env=.5+.5*sin(z.y*.075+z.x*.03+1.5+uP*9.); c=over(c,light(mix(vec3(.22,.23,.31),vec3(.93,.92,.92),env),bn,.95,1.),cover(b.x)); vec3 br=rbox(z-vec2(0.,8.),vec2(11.,26.),9.); c=over(c,light(vec3(.6,.6,.68)*(.6+.6*env),normalize(vec3(br.yz*smoothstep(-8.,0.,br.x)*1.2,.7)),.95,1.),cover(br.x));
  float sw=sin(uP*13.)*.16*(1.-uP*.3); vec2 t=z-vec2(0.,-8.); t=vec2(t.x*cos(sw)-t.y*sin(sw),t.x*sin(sw)+t.y*cos(sw)); vec2 tc=t+vec2(0.,96.); float tw=mix(34.,23.,smoothstep(-70.,74.,tc.y)); vec3 tb=rbox(tc,vec2(tw,80.),22.); c=over(c,INK,(1.-smoothstep(-6.,24.,rbox(tc-vec2(6.,-10.),vec2(tw,80.),22.).x))*.55);
  c=over(c,light(mix(vec3(.3,.3,.38),vec3(.95,.94,.92),.5+.5*sin(tc.y*.06+tc.x*.05+uP*8.)),normalize(vec3(tb.yz*smoothstep(-8.,0.,tb.x),.6)),.95,1.),cover(tb.x)); vec3 en=rbox(tc-vec2(0.,-3.),vec2(tw-7.,70.),16.); vec3 ec=light(lin(vec3(.96,.24,.15)),normalize(vec3(en.yz*smoothstep(-14.,0.,en.x)*.95,1.)),.9,1.);
  float fk=1e3; vec2 fq=tc-vec2(0.,-30.); for(int i=0;i<3;i++){ float a=float(i)*PI/3.; vec2 dr=vec2(cos(a),sin(a)); fk=min(fk,max(abs(dot(fq,vec2(-dr.y,dr.x)))-2.4,abs(dot(fq,dr))-18.)); } ec=mix(ec,vec3(1.,.93,.84)*uLC,cover(fk)); float sweep=smoothstep(20.,0.,abs(tc.x+tc.y*.5-mix(-140.,140.,fract(uP*2.2)))); ec+=sweep*.5; c=over(c,ec,cover(en.x));
  /* star glint on the slider */ vec2 gq=z-vec2(-16.,26.); float tw2=max(0.,sin(uP*PI*3.)); float gl=tw2*(exp(-abs(gq.x)*.35-abs(gq.y)*.035)+exp(-abs(gq.y)*.35-abs(gq.x)*.035)+exp(-dot(gq,gq)*.012)); c.rgb+=vec3(1.,.95,.85)*gl*c.a;
  emit(c);
}`;
export const SNOWBALL = HEAD + /* glsl */ `
float lump(vec2 p){ return nz(p*.0010).r*.58+nz(p*.0030+.3).r*.30+nz(p*.0085+.7).r*.12; }
void main(){
  vec2 p=(vU-.5)*uView; float W=length(uView)*.5; vec2 hit=vec2(uView.x*.07,uView.y*.05); vec2 q=p-hit; float l=length(q),a=atan(q.y,q.x); vec4 c=vec4(0.); float d,slide=0.; vec2 tp=p;
  if(uDir>0.){
    float f=uP/.30; if(f<1.){ /* incoming, tumbling and out of focus */ float R=mix(14.,uView.y*.20,f*f*f); vec2 o=mix(vec2(-uView.x*.32,-uView.y*.46),vec2(0.),f)+vec2(0.,sin(f*PI)*uView.y*.24); vec2 z=q-o; float r=length(z); float an=atan(z.y,z.x); float ed=r-R*(1.+.10*(nz(vec2(cos(an),sin(an))*.12+.2).r-.5)); vec3 n=normalize(vec3(z/R*.95+(vec2(nz(z/R*.12+f).g,nz(z/R*.12+f+.4).g)-.5)*.9,.75)); float nl=smoothstep(-.3,.85,dot(n,vec3(uL.x,-uL.y,uL.z))); c=over(c,mix(lin(vec3(.60,.59,.89)),lin(vec3(1.,.97,.93)),nl)*(uLC*.6+uAmb*.6),clamp(.5-ed/14.,0.,1.)); emit(c); return; }
    float s=clamp((uP-.30)/.70,0.,1.); float R=W*2.9*(1.-pow(max(1.-s,1e-4),2.6))+uView.y*.34*(1.-s); float ray=pow(nz(vec2(cos(a),sin(a))*.11+.1).r,1.6)*.95+pow(nz(vec2(cos(a),sin(a))*.30+.5).r,3.)*1.2; d=l-R*(.42+ray*.95);
    for(int i=0;i<9;i++){ float fi=float(i),an=fi*2.399+.4; vec2 o=vec2(cos(an),sin(an))*R*(.62+.25*fract(fi*.618)); float rr=R*.10*(.5+fract(fi*.37)); d=min(d,length(q-o)-rr*(.8+.5*nz(q*.0022+fi*.1).r)); }
  } else { /* slab lets go and slides off the glass */
    float s=clamp(1.-uP,1e-4,1.); float col=nz(vec2(p.x*.00042,.21)).r*.8+nz(vec2(p.x*.0011,.57)).r*.4; slide=pow(s,1.7)*uView.y*(1.45+col*1.1); tp.y+=slide; float edge=uView.y*.5+110.-slide+(nz(vec2(p.x*.0010,.8)).r-.5)*230.*smoothstep(0.,.12,s); d=p.y-edge;
    /* wet crumbs left behind */ float cr=nz(p*.0021+.13).r*.65+nz(p*.0060).r*.35; float left=(cr-mix(.60,.86,smoothstep(.05,.8,s)))*300.; d=min(d,max(-left,-(1.-s)*30.));
  }
  float e=4.; float h=lump(tp),hx=lump(tp+vec2(e,0.)),hy=lump(tp+vec2(0.,e)); float rim=clamp(-d/46.,0.,1.); rim=sqrt(1.-(1.-rim)*(1.-rim)); vec2 gd=vec2(dFdx(d),dFdy(d)); gd/=max(length(gd),1e-3); vec3 n=normalize(vec3(-(hx-h)*28.+gd.x*(1.-rim)*1.1,-(hy-h)*28.+gd.y*(1.-rim)*1.1,1.));
  float nl=smoothstep(-.3,.85,dot(n,vec3(uL.x,-uL.y,uL.z))); vec3 alb=mix(lin(vec3(.60,.59,.89)),lin(vec3(1.,.965,.92)),nl); alb*=.80+.42*h; vec2 gi=floor(p/3.); float gk=step(.991,nz(gi*.0117).b); alb+=gk*nl*.4; vec3 s=alb*(uLC*.62+uAmb*.58);
  vec3 hh=normalize(vec3(uL.x,-uL.y,uL.z)+vec3(0.,0.,1.)); if(uDir<0.) s+=uLC*pow(max(dot(n,hh),0.),50.)*.25*(1.-uP);
  c=over(c,INK,.42*smoothstep(34.,-4.,d)); c=over(c,s,cover(d)); emit(c);
}`;
export const IRIS = HEAD + /* glsl */ `
float smin(float a,float b,float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }
float seg(vec2 p,vec2 a,vec2 b,float r){ vec2 pa=p-a,ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.))-r; }
/* unit mitten, about 2 tall */
float mitt(vec2 p){ float m=seg(p,vec2(-.10,-.12),vec2(-.06,.42),.50); m=smin(m,seg(p,vec2(.30,-.22),vec2(.66,.22),.20),.16); float cuff=rbox(p-vec2(-.08,-.74),vec2(.47,.22),.12).x; return min(m,cuff); }
void main(){
  vec2 p=(vU-.5)*uView; float e=1.-uP; float S=uView.x*1.5*pow(e,1.45)-.02*uView.y; float r=uP*1.35-.25; vec2 q=vec2(p.x*cos(r)-p.y*sin(r),p.x*sin(r)+p.y*cos(r)); vec4 c=vec4(0.); float d=S>6.?-mitt(q/S)*S:-1e4; /* d<0 wool */
  c=over(c,INK,.6*smoothstep(46.,0.,d));
  if(d<1.5){
    /* the knit turns with the hole */ float s=34.; vec2 k=q/vec2(s,s*.86); float cx=floor(k.x),fx=fract(k.x)-.5,ax=abs(fx),v=-k.y+ax*.95; float row=floor(v),fy=fract(v),w=(ax-.25)/.27; float prof=sqrt(max(0.,1.-w*w)),h=prof*pow(max(sin(fy*PI),0.),.45);
    vec2 mc=vec2(mod(cx,22.)-11.,mod(row,22.)-11.); float A=abs(mc.x),B=abs(mc.y),mn=min(A,B),M=max(A,B); float fl=M<8.&&((mn<.5&&M<7.5)||(abs(A-B)<.5&&M<5.5)||(mn>.5&&mn<1.5&&(abs(M-6.)<.5||abs(M-3.)<.5)))?1.:0.; if(abs(A+B-14.)<.5) fl=2.;
    vec3 alb=lin(fl<.5?vec3(.90,.24,.17):fl<1.5?vec3(1.,.95,.87):vec3(1.,.70,.08)); alb*=.78+.36*nz(vec2(k.x*.21+fy*.1*sign(fx),k.y*.06)).g; vec3 n=normalize(vec3(sign(fx)*w*.95,cos(fy*PI)*.75,.85)); vec3 col=light(alb,n,.05,mix(.25,1.,smoothstep(0.,.85,h)));
    float bw=34.; if(d>-bw){ float x=(d+bw*.5)/(bw*.5); float an=(atan(q.y,q.x)*max(S,40.)*.55)/13.; float f=fract(an+x*.35)*2.-1.; vec2 gd=vec2(dFdx(d),dFdy(d)); gd/=max(length(gd),1e-4); col=light(lin(vec3(1.,.94,.85))*(.9+.1*f),normalize(vec3(gd*x*.95+vec2(-gd.y,gd.x)*f*.5,sqrt(max(.1,1.-x*x*.9)))),.1,1.-.4*f*f*abs(f)); } else col*=1.-.4*smoothstep(-bw-26.,-bw,d);
    c=over(c,col,cover(d)); }
  emit(c);
}`;
export const FROST = HEAD + /* glsl */ `
float fern(vec2 u){ return texture(uFern,u).r; }
void main(){
  vec2 p=(vU-.5)*uView; vec2 e=min(vU,1.-vU)*uView; float ed=min(e.x,e.y)/(uView.y*.5); float n=nz(p*.0009).r*.65+nz(p*.0032+.2).r*.35; float g=uP*1.30;
  float f=fern(vU); float r=1.-f; /* 0 at the rim, 1 centre: when the tip arrives */ float has=step(.02,f); float tip=smoothstep(.0,.05,g-r-.02)*has;
  float body=smoothstep(-.02,.30,g*1.36-.25-ed*.86-(n-.5)*.62); vec2 s=vec2(1.6)/uView; vec2 gr=vec2(fern(vU+vec2(s.x,0.))-fern(vU-vec2(s.x,0.)),fern(vU+vec2(0.,s.y))-fern(vU-vec2(0.,s.y)));
  float grain=nz(p*.021).g-.5; vec3 nn=normalize(vec3(-gr*1.4*tip+vec2(grain,nz(p*.021+.4).g-.5)*.5,1.)); vec3 L=vec3(uL.x,-uL.y,uL.z); float nl=smoothstep(-.2,.95,dot(nn,L));
  vec3 base=mix(lin(vec3(.52,.62,.90)),lin(vec3(.86,.93,1.)),nl*.55+n*.5); base=mix(base,lin(vec3(.80,.78,.97)),smoothstep(.35,1.,ed)*.5); vec3 crys=mix(lin(vec3(.70,.80,.98)),vec3(1.,.99,.97),nl); vec3 col=mix(base,crys,tip*.85); col+=pow(max(dot(nn,normalize(L+vec3(0.,0.,1.))),0.),60.)*.35; vec2 gi=floor(p/3.); float tw=step(.988,nz(gi*.0131).b); col+=tw*(.5+.5*sin(uTime*7.+nz(gi*.02).b*40.))*.5;
  float front=tip*smoothstep(.10,.0,g-r-.02); col+=front*.35; float a=max(tip*smoothstep(0.,.06,uP),body); a=mix(a,1.,smoothstep(.93,1.,uP)); a*=smoothstep(0.,.03,uP); emit(vec4(col*a,a));
}`;
