/** Fragment shaders of the post chain (post.ts). */
export const BRIGHT = /* glsl */`
uniform sampler2D tIn; uniform vec2 uTexel; uniform float uExp;
vec3 s(vec2 o){ vec3 c = max(texture2D(tIn, vUv + o * uTexel).rgb, 0.) * uExp; float l = max(c.r, max(c.g, c.b)); c *= max(l - 1.15, 0.) / max(l, 1e-4); return min(c, 6.) / (1. + .25 * l); }
void main(){ gl_FragColor = vec4((s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1))) * .25, 1.); }`;

export const SHAFTS = /* glsl */`
uniform sampler2D tIn, tDepth; uniform vec2 uSun; uniform float uAspect, uStep; uniform vec3 uCol;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main(){
  vec2 d = uSun - vUv; vec3 acc = vec3(0.);
  if (uStep < .5) {
    float w = 0.; d = d * min(1., .62 / max(length(d * vec2(uAspect, 1.)), 1e-3)) / 18.;
    vec2 p = vUv + d * ign(gl_FragCoord.xy);
    float a = 0.;
    for (int i = 0; i < 18; i++) {
      vec2 q = p + d * float(i); vec2 e = (uSun - q) * vec2(uAspect, 1.);
      float sky = step(.99999, textureLod(tDepth, clamp(q, .001, .999), 0.).r) * step(0., q.y) * step(q.y, 1.);
      float k = 1. - float(i) / 22.; a += sky * exp(-dot(e, e) * 5.) * k; w += k;
    }
    acc = uCol * a / w;
  } else {
    d /= 60.;
    for (int i = -3; i <= 3; i++) acc += textureLod(tIn, vUv + d * float(i), 0.).rgb;
    acc /= 7.;
  }
  gl_FragColor = vec4(acc, 1.);
}`;

export const FINAL = /* glsl */`
uniform sampler2D tIn, tBloom, tShafts, tNoise; uniform vec3 uShadowTint, uHighTint;
uniform float uWhite, uExp, uTint, uSat, uContrast, uVig, uFlash, uFrost, uAspect, uBloom, uShaftK;
vec3 agxCurve(vec3 x){ vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232; }
/** AgX (Troy Sobotka's base transform, Wrensch fit) with a firmer, more saturated look so the marigold coat stays marigold */
vec3 agx(vec3 c){
  const mat3 IN = mat3(.856627153315983, .137318972929847, .11189821299995, .0951212405381588, .761241990602591, .0767994186031903, .0482516061458583, .101439036467562, .811302368396859);
  const mat3 OUT = mat3(1.1271005818144368, -.1413297634984383, -.14132976349843826, -.11060664309660323, 1.157823702216272, -.11060664309660294, -.016493938717834573, -.016493938717834257, 1.2519364065950405);
  const mat3 TO2020 = mat3(.6274, .0691, .0164, .3293, .9195, .0880, .0433, .0113, .8956);
  const mat3 FROM2020 = mat3(1.6605, -.1246, -.0182, -.5876, 1.1329, -.1006, -.0728, -.0083, 1.1187);
  c = IN * (TO2020 * max(c, 0.));
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.);
  c = agxCurve(c);
  float l = dot(c, vec3(.2126, .7152, .0722));
  c = pow(max(c, 0.), vec3(1.20 * uContrast));
  c = max(mix(vec3(l), c, 1.12 * uSat), 0.);
  c = OUT * c;
  return clamp(FROM2020 * pow(max(c, 0.), vec3(2.2)), 0., 1.);
}
void main(){
  vec3 c = texture2D(tIn, vUv).rgb * uExp;
  c += texture2D(tBloom, vUv).rgb * uBloom;
  if (uShaftK > 0.) c += texture2D(tShafts, vUv).rgb * uShaftK * uExp;
  vec2 q = (vUv - .5) * vec2(mix(1., uAspect, .55), 1.);
  float v = smoothstep(.25, 1.05, length(q));
  c *= mix(vec3(1.), vec3(.62, .58, .74), v * uVig);
  c = agx(c) * uWhite;
  c = mix(c, .62 + .33 * (1. - exp((.62 - c) / .33)), step(.62, c));   // shoulder: sunlit snow settles near 245, never 255
  // split tone in display-linear light: cool plum in the darks, sun colour in the lights
  float l = sqrt(max(dot(c, vec3(.2126, .7152, .0722)), 0.));
  vec3 st = uShadowTint / max(dot(uShadowTint, vec3(.2126, .7152, .0722)), .02), ht = uHighTint / max(dot(uHighTint, vec3(.2126, .7152, .0722)), .02);
  c *= mix(vec3(1.), mix(min(st, 2.2), vec3(1.), smoothstep(0., .55, l)), uTint * .12);
  c *= mix(vec3(1.), mix(vec3(1.), ht, smoothstep(.35, .95, l)), uTint * .55);
  c += uShadowTint * .012 * uTint * (1. - l);
  if (uFrost > 0.) {
    vec2 p = vUv * vec2(uAspect, 1.); float e = 1. - 2. * min(min(vUv.x, 1. - vUv.x) * uAspect * .8, min(vUv.y, 1. - vUv.y));
    float n = texture2D(tNoise, p * .9).a * .6 + texture2D(tNoise, p.yx * 2.7 + .3).a * .5;
    float f = smoothstep(1.50 - uFrost * .55, 1.75 - uFrost * .35, e + n * .75) * uFrost;
    c = mix(c, vec3(.80, .88, .98) * (.72 + .4 * n), f * .82);
  }
  c = mix(c, vec3(1., .985, .96), clamp(uFlash, 0., 1.));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  float r = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  gl_FragColor.rgb += r / 255.;
}`;
