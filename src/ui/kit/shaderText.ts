import { HEAD } from './glsl';
/** Troika's SDF atlas (exponent 9), drawn in our own batch. */
export const TEXT = HEAD + /* glsl */ `
uniform sampler2D uSmall; uniform sampler2D uBig;
float raw(vec2 g){
  float sz=qp.y>.5?128.:64.; vec2 ts=qp.y>.5?vec2(textureSize(uBig,0)):vec2(textureSize(uSmall,0)); float sq=floor(qp.x/4.),cols=floor(ts.x/sz+.5);
  vec2 uv=(vec2(mod(sq,cols),floor(sq/cols))+clamp(g,vec2(.5/sz),vec2(1.-.5/sz)))*sz/ts;
  vec4 t=qp.y>.5?texture(uBig,uv):texture(uSmall,uv); int c=int(mod(qp.x,4.)+.5); return c==0?t.r:c==1?t.g:c==2?t.b:t.a;
}
float dist(vec2 p){
  vec2 b=q1.zw,g=vec2(p.x/(2.*b.x)+.5,.5-p.y/(2.*b.y)); float a=raw(g),m=2.*max(b.x,b.y);
  float d=(1.-pow(2.*(a>.5?1.-a:a),1./9.))*m*(a>.5?-1.:1.); vec2 e=max(abs(p)-b,0.); return d+length(e);
}
void main(){
  clipIt(); int t=int(qb.a+.5); float d=dist(vP)-qp.z; float so=qp.w; float a=so>0.?1.-smoothstep(-so,so*1.6,d):clamp(.5-d/(px()*1.05)+.06,0.,1.); if(a<=.002) discard;
  vec3 c=qa.rgb; float size=qr.z;
  if(t>0){
    float e=max(size*.018,px()*.75); float d0=dist(vP); vec2 g=vec2(dist(vP+vec2(e,0.))-d0,dist(vP+vec2(0.,e))-d0)/e; vec2 gp=vec2(qr.x,qr.y)+vP;
    if(t==1){ float pt=max(2.6,size*.055); vec2 T=normalize(vec2(1.,-.42)),N=vec2(-T.y,T.x); float amp=clamp((pt/px()-1.4)*.5,0.,1.); float f=fract(dot(gp,N)/pt)*2.-1.; float w=smoothstep(-size*.07,0.,d0);
      vec3 n=normalize(vec3(g*w*1.1+N*f*.28*amp,1.)); float id=floor(dot(gp,N)/pt); vec3 alb=lin(c)*(1.+(fract(sin(id*12.98)*43758.5)-.5)*.08*amp); c=enc(light(alb,n,.18,1.-.12*amp*f*f*abs(f))*1.06); }
    else { float w=smoothstep(-size*.13,0.,d0); vec3 n=normalize(vec3(g*w*1.25,1.)); vec3 l=light(lin(c),n,.7,.75+.25*smoothstep(0.,size*.05,-d0)); c=enc(l*1.05); }
  }
  outC=vec4(c*a,a)*qa.a;
}`;
export const SPRITE = HEAD + /* glsl */ `
uniform sampler2D uIcons; uniform sampler2D uDecor;
vec4 tx(vec2 uv,float lod){ return qb.a<.5?textureLod(uIcons,uv,lod):textureLod(uDecor,uv,lod); }
void main(){
  clipIt(); vec2 u=vP/q1.zw*.5+.5; vec2 span=qr.xy; vec2 cell=(qp.xy+u*span)/8.; vec2 ts=qb.a<.5?vec2(textureSize(uIcons,0)):vec2(textureSize(uDecor,0));
  float upx=span.x/8./(2.*q1.z); float lod=max(0.,log2(ts.x*upx*px())-.35);
  vec4 t=tx(vec2(cell.x,1.-cell.y),lod); vec4 c=vec4(0.);
  if(qp.z>0.){ vec2 o=cell-vec2(-uL.x*.045,.05)*span/8.; vec2 lo=(qp.xy+.02*span)/8.,hi=(qp.xy+span*.98)/8.; float s=(o.x<lo.x||o.y<lo.y||o.x>hi.x||o.y>hi.y)?0.:tx(vec2(o.x,1.-o.y),lod+3.).a; c=vec4(vec3(.09,.05,.17),1.)*s*qp.z; }
  vec3 rgb=t.rgb*qa.rgb; float g=dot(rgb,vec3(.3,.59,.11)); rgb=mix(rgb,vec3(g*.62,g*.58,g*.78)+t.a*.05,qp.w);
  rgb=min(rgb*1.26*mix(vec3(1.),uLC*.55+uAmb*.62,.55),vec3(t.a)); c=vec4(rgb,t.a)+c*(1.-t.a); if(qr.z>0.){ vec3 e=rbox(vP,q1.zw,qr.z); c*=cover(e.x); c.rgb*=1.-.4*smoothstep(-16.,0.,e.x); } outC=c*qa.a;
}`;
export const PHOTO = HEAD + /* glsl */ `
uniform sampler2D uPhoto; uniform float uPhotoMode;
void main(){
  clipIt(); vec2 b=q1.zw; vec3 s=rbox(vP,b,qp.x); vec2 u=vP/b*.5+.5; vec3 c;
  if(uPhotoMode<.5){ float h=u.y+sin(u.x*5.)*.04; c=mix(vec3(.62,.72,.95),vec3(1.,.86,.76),smoothstep(0.,.55,h)); c=mix(c,vec3(.94,.92,.98),smoothstep(.6,.62,h)); }
  else { float ta=qp.y,ba=b.x/b.y; vec2 k=ta>ba?vec2(ba/ta,1.):vec2(1.,ta/ba); vec2 v=(u-.5)*k+.5; c=texture(uPhoto,vec2(v.x,1.-v.y)).rgb; if(uPhotoMode>1.5) c=mix(12.92*c,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c)); }
  float e=smoothstep(26.,0.,-s.x); c*=1.-.22*e; float gl=smoothstep(.12,0.,abs(u.x*.8+u.y*.5-qp.z)); c+=gl*.16; float a=cover(s.x); outC=vec4(c,1.)*a*qa.a;
}`;
