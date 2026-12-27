/** Yard surface: snow, trail walls, frosty turf, trodden snow, meltwater and pond ice. Uses the shared snow lighting. */
import * as THREE from 'three';
import type { RenderApi } from '@/core/contracts';
import { FIELD_GLSL, fieldUniforms } from './fieldTexture';
import { CLIP_GLSL, clipUniforms } from './terrainMesh';
import { PRINT_GLSL, printUniforms } from './footprints';
import { SKY_GLSL, skyUniforms } from './sky';
import { patchSnowFragment, snowUniforms, SNOW_VERTEX_PARS } from './snowShading';
import { turfTexture } from './noiseTex';

/** Visual surface height above y=0, identical in vertex and fragment stages. */
const HEIGHT_GLSL = /* glsl */`
uniform sampler2D uSnowGrainF;
/** crumbs: broken lumps on trail walls and in trodden snow */
float snowTop(vec2 p, vec4 f, float fine){
  float w = clamp(f.w, 0., 1.), wall = w * (1. - w) * 4.;
  float lump = textureLod(uSnowGrainF, p * .41, 3.).b - .5, big = textureLod(uSnowSoftF, p * .35, 2.).a - .5;
  return f.x + fine * (wall * (lump * .045 + big * .07) + f.z * smoothstep(.05, .4, w) * lump * .042) * smoothstep(0., .06, f.x);
}
`;

const PARS = /* glsl */`
${FIELD_GLSL}
${HEIGHT_GLSL}
${SKY_GLSL}
${PRINT_GLSL}
uniform sampler2D uTurf; uniform vec2 uRelief;
varying vec2 vSlope;
float voro(vec2 p, out vec2 id){
  vec2 n = floor(p), f = fract(p); vec2 mr = vec2(0.); float md = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), o = snowHash3(n + g).xy * .8 + .1, r = g + o - f; float d = dot(r, r);
    if (d < md) { md = d; mr = r; id = n + g; }
  }
  md = 8.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = vec2(i, j), o = snowHash3(n + g).xy * .8 + .1, r = g + o - f;
    if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(.5 * (mr + r), normalize(r - mr)));
  }
  return md;
}
struct Ice { vec3 col; float rough; vec2 tilt; };
// No implicit derivatives below: they would force the compiler to run this branch on every pixel.
#define ICE_TEX(q, k) textureLod(uSnowSoft, (q) * (k), max(log2(px * (k) * 512.), 0.))
Ice pondIce(vec2 p, vec3 v, float pr, float px){
  Ice o; vec2 id, par = -v.xz / max(v.y, .22);
  float deep = 1. - smoothstep(.30, .97, pr);
  vec4 s = ICE_TEX(p, .16);
  vec3 body = mix(vec3(.20, .40, .43), vec3(.022, .105, .135), deep * (.70 + .30 * s.a));
  vec2 wob = (textureLod(uSnowSoft, p * .11, 4.).rg - .5) * 1.4;
  // fracture sheets: a bright line on the surface and the same crack sinking away under it
  float glow = 0.;
  for (int i = 0; i < 4; i++) {
    float c = voro((p + wob + par * float(i) * .028) * .42, id) / .42;
    float w = .006 + .011 * float(i);
    glow += smoothstep(w + px, 0., c) * min(1., w * 2. / (px + w)) * (i == 0 ? .8 : .34 / float(i));
  }
  float hair = voro((p + wob * .5) * 1.7 + 7., id) / 1.7;
  glow += smoothstep(.004 + px, 0., hair) * min(1., .01 / (px + .004)) * .30 * smoothstep(.45, .7, s.b);
  // strings of trapped bubbles
  float cluster = smoothstep(.52, .66, ICE_TEX(p + 3., .21).a);
  if (cluster > 0. && px < .02) for (int i = 1; i < 3; i++) {
    vec2 q = (p + par * .06 * float(i)) * (7. + 3. * float(i)), c = floor(q); vec3 r = snowHash3(c + float(i) * 57.);
    float R = .05 + .20 * r.z * r.z, d = length(fract(q) - .3 - .4 * r.xy);
    glow += (smoothstep(R + px * 10., R * .6, d) * .22 + smoothstep(.05, .0, abs(d - R)) * .10) * step(.45, r.y) * cluster * (1. - smoothstep(.008, .02, px));
  }
  // skate arcs: long carved loops, in pairs
  float skate = 0.;
  for (int i = 0; i < 10; i++) {
    vec3 r = snowHash3(vec2(float(i) * 3.7, 11.)), r2 = snowHash3(vec2(float(i) * 5.1, 3.));
    vec2 q = (p - vec2(12.5, 11.) - (r.xy - .5) * vec2(9., 6.5)) * vec2(1., .8 + .4 * r2.y);
    float R = 1.1 + 3. * r.z, seg = fract(atan(q.y, q.x) / 6.2831 + .5 + r2.x), l = abs(length(q) - R);
    skate += smoothstep(.007 + px, 0., l) * min(1., .012 / (px + .004)) * smoothstep(0., .1, seg) * smoothstep(.6 + .3 * r2.z, .35, seg);
  }
  skate = min(skate, 1.);
  o.col = body + vec3(.36, .55, .62) * min(glow, 1.2) + vec3(.55, .62, .68) * skate * .5;
  float frost = smoothstep(.50, .80, s.a + .25 * smoothstep(.6, 1., pr));
  o.col = mix(o.col, vec3(.55, .64, .70), frost * .5);
  o.rough = clamp(.06 + .32 * frost + .4 * skate + glow * .12, .05, .9);
  o.tilt = (ICE_TEX(p, .31).rg - .5) * .04;
  return o;
}
`;

const SURFACE = /* glsl */`
  vec2 p = vSnowW.xz;
  float px = max(length(fwidth(vSnowW)) * .7, 1e-4);
  float sl = max(log2(px * 380.), 0.);   // one mip choice for everything sampled inside branches
  vec4 fl = fieldLocal(p), f = snowFieldAt(p, fl);
  float fineK = 1. - smoothstep(24., 45., snowDist);
  float d = snowTop(p, f, fineK);
  float ep = max(.022, px);
  vec2 ex = vec2(ep, 0.);
  vec2 slope = vec2(
    snowTop(p + ex.xy, snowFieldAt(p + ex.xy, fl), fineK) - snowTop(p - ex.xy, snowFieldAt(p - ex.xy, fl), fineK),
    snowTop(p + ex.yx, snowFieldAt(p + ex.yx, fl), fineK) - snowTop(p - ex.yx, snowFieldAt(p - ex.yx, fl), fineK)) / (2. * ep);
  float steep = length(slope);
  // walls: slide the planar pattern down the face so it does not smear
  snowPos.xz += slope / max(steep, 1e-3) * f.x * smoothstep(.35, 1.1, steep);
  float whole = smoothstep(.55, .95, f.w) * (1. - f.z);
  // drifts and wind ripple on untouched snow; the large scales are what reads at 30 m
  vec2 wp = snowRot(.42) * p;
  float we = max(.05, px * 1.5);
  #define WIND(q) (texture2D(uSnowSoft, (q) * vec2(.055, .075)).b * .085 + texture2D(uSnowSoft, (q) * vec2(.21, .27) + .4).b * .017)
  vec2 wind = vec2(WIND(wp + vec2(we, 0.)) - WIND(wp - vec2(we, 0.)), WIND(wp + vec2(0., we)) - WIND(wp - vec2(0., we))) / (2. * we);
  wind = transpose(snowRot(.42)) * wind;
  vec2 swell = (texture2D(uSnowSoft, p * .031).rg - .5) * .26 + (texture2D(uSnowSoft, snowRot(1.9) * p * .0093).rg - .5) * .34;
  slope += (wind * .9 - swell) * (.25 + .75 * whole);
  // boot prints: parallax, relief normal and their own little shadow
  float printM = 0., printSun = 1., printK = 0., printH = 0.;
  if (uPrintWin.w > 0.) {
    vec2 pe = abs(p - uPrintWin.xy) * uPrintWin.z * 2.;
    printK = (1. - smoothstep(.86, .98, max(pe.x, pe.y))) * (1. - smoothstep(.012, .035, px)) * smoothstep(.01, .04, f.x);
  }
  if (printK > 0.) {
    float pl = max(log2(px * 146.), 0.), po = max(.0065, px);
    vec3 pv = normalize(cameraPosition - vSnowW); vec2 par = pv.xz / max(pv.y, .28);
    vec2 pp = p + par * min(printAt(p, pl).r, 0.); pp = p + par * min(printAt(pp, pl).r, 0.);
    vec2 h0 = printAt(pp, pl);
    if (abs(h0.r) + h0.g > 1e-4) {
      slope += printK * 1.15 * vec2(printAt(pp + vec2(po, 0.), pl).r - printAt(pp - vec2(po, 0.), pl).r, printAt(pp + vec2(0., po), pl).r - printAt(pp - vec2(0., po), pl).r) / (2. * po);
      vec2 sd = normalize(uSunDir.xz + 1e-5); float occ = 0.;
      for (int i = 1; i <= 5; i++) { float t = .011 * float(i); occ = max(occ, (printAt(pp + sd * t, pl).r - h0.r - t * uRelief.y - .001) / (.004 + t * .06)); }
      printSun = 1. - clamp(occ, 0., 1.) * printK * uRelief.x * step(.001, uRelief.y);
      printM = h0.g * printK; printH = h0.r * printK;
    }
  }
  vec2 tot = vSlope + slope;
  snowPN = normalize(vec3(-tot.x, 1., -tot.y));
  // neighbourhood depth: how sunk is this point
  float R = .20;
  float avg = .25 * (textureLod(uFieldTex, (p + vec2(R, R) + 24.) / 48., 0.).r + textureLod(uFieldTex, (p + vec2(-R, R) + 24.) / 48., 0.).r
    + textureLod(uFieldTex, (p + vec2(R, -R) + 24.) / 48., 0.).r + textureLod(uFieldTex, (p - vec2(R, R) + 24.) / 48., 0.).r);
  float inside = 1. - smoothstep(22.6, 23.6, max(abs(p.x), abs(p.y)));
  float sunk = clamp((avg - f.x) * 4.2, 0., 1.) * inside, crest = clamp((f.x - avg) * 9., 0., 1.) * inside;
  snow.cavity = max(sunk, (1. - smoothstep(0., .9, f.w)) * .35 * inside);
  snow.thin = crest * .55;
  // sun over the trail walls: march the depth field, so every trail in view keeps its shadow
  if (uRelief.y > 0. && inside > 0.) {
    float d0 = textureLod(uFieldTex, (p + 24.) / 48., 0.).r;
    float occ = 0., len = min(.5 / uRelief.y, 1.9);
    vec2 dir = normalize(uSunDir.xz);
    for (int i = 1; i <= RELIEF_STEPS; i++) {
      float t = len * pow((float(i) - .3) / float(RELIEF_STEPS), 1.35);
      float h = textureLod(uFieldTex, (p + dir * t + 24.) / 48., 0.).r + dot(vSlope, dir) * t * .6;
      occ = max(occ, (h - d0 - t * uRelief.y - .012) / (.018 + t * .055));
    }
    snow.sun = 1. - clamp(occ, 0., 1.) * uRelief.x * inside;
  }
  snow.sun *= printSun;
  snow.cavity = max(snow.cavity, printM * clamp(-printH * 22., 0., .8));
  snow.pack = clamp(max(f.z * .8, printM * .85), 0., 1.);
  snow.wet = smoothstep(.03, .15, f.y);
  snow.detail *= mix(1., 1.35, f.z) * (1. - .55 * printM);
  snow.albedo *= mix(vec3(1.), vec3(.90, .92, .97), f.z);
  float grit = texture2D(uSnowGrain, p * .93).b - .5;

  // bare ground
  float pr = pondR(p);
  float onIce = 1. - smoothstep(.905, .955, pr + grit * .05);
  float bare = 1. - smoothstep(.006, .042, f.x + grit * .035);
  if (bare > .001) {
    if (onIce > .001) {
      Ice ice = pondIce(p, normalize(cameraPosition - vSnowW), pr, px);
      snow.albedo = mix(snow.albedo, ice.col, bare * onIce);
      snow.rough = mix(snow.rough, ice.rough, bare * onIce);
      snowPN = normalize(mix(snowPN, vec3(ice.tilt.x, 1., ice.tilt.y), bare * onIce));
      snow.snow *= 1. - bare * onIce; snow.cavity *= 1. - bare * onIce;
    }
    float g0 = bare * (1. - onIce);
    if (g0 > .001) {
      vec3 t1 = textureLod(uTurf, p * .62, log2(px * 635.)).rgb, t2 = textureLod(uTurf, snowRot(2.2) * p * .47 + .31, log2(px * 481.)).rgb;
      float k = smoothstep(.42, .58, textureLod(uSnowSoft, p * .37, sl).a);
      vec3 turf = mix(t1, t2, k) * 1.15;
      float lum = dot(turf, vec3(.3, .6, .1));
      float mud = smoothstep(.56, .70, textureLod(uSnowSoft, p * .21 + .5, sl).a);
      turf = mix(turf, vec3(.085, .052, .034) * (.7 + 3. * lum), mud * .7);
      // rime sits on the blade tips and thaws away through the day
      float rime = smoothstep(.05, .20, lum + grit * .12) * (1. - uThaw * .85);
      turf = mix(turf, vec3(.55, .58, .66), rime * .42);
      turf *= mix(1., .62, uThaw * .6);
      float scraps = smoothstep(.60, .74, textureLod(uSnowGrain, p * 1.7 + .2, sl).b * .6 + textureLod(uSnowSoft, p * .8, sl).a * .42) * (1. - uThaw * .4);
      float gs = g0 * (1. - scraps * .85);
      snow.albedo = mix(snow.albedo, turf, gs);
      snow.rough = mix(snow.rough, mix(.95, .55, uThaw), gs);
      snow.snow *= 1. - gs;
      snowPN = normalize(snowPN + vec3(-grit, 0., grit) * .4 * gs);
    }
  }
  // meltwater: collects where snow is thin, trodden or saturated
  float low = textureLod(uSnowSoft, p * .19 + .77, sl).a + .25 * textureLod(uSnowSoft, p * .71, sl).a;
  float dip = clamp(sunk + f.z * .6 + (1. - clamp(f.w, 0., 1.)) * .8, 0., 1.);
  float pool = smoothstep(.135, .165, f.y * (.80 + .35 * dip) + (.60 - low) * .16 + dip * .030 * uThaw) * smoothstep(.15, .6, uThaw) * (1. - onIce) * inside;
  pool *= 1. - smoothstep(.10, .3, length(vSlope));
  if (pool > .001) {
    snow.albedo = mix(snow.albedo, snow.albedo * mix(vec3(.40, .56, .68), vec3(.50), bare), pool);
    snow.rough = mix(snow.rough, .06, pool); snow.snow *= 1. - pool;
    snowPN = normalize(mix(snowPN, vec3(0., 1., 0.), pool * .93));
  }
  // spindrift: thin veils sliding over the surface on cold days
  float gust = texture2D(uSnowSoft, wp * vec2(.035, .16) + vec2(-uTime * .055, uTime * .006)).b * texture2D(uSnowSoft, wp * vec2(.012, .03) - vec2(uTime * .02, 0.)).a;
  float drift = smoothstep(.30, .52, gust) * (1. - uThaw) * snow.snow * smoothstep(3., 14., snowDist);
  snow.albedo = min(snow.albedo * (1. + drift * .10), vec3(.96));
  snow.sparkle *= mix(1., .55, f.z) * (1. - drift * .5);
  normal = normalize(mat3(viewMatrix) * snowPN);
`;

export function createGroundMaterial(u: RenderApi['uniforms']) {
  const mat = new THREE.MeshStandardMaterial({ metalness: 0, fog: false });
  mat.color.setRGB(0.90, 0.875, 0.845);
  mat.defines = { ...mat.defines, SNOW_PLANAR: '', RELIEF_STEPS: 9 };
  const relief = { value: new THREE.Vector2(1, 0) };
  const uniforms = snowUniforms(u, {
    uniforms: { ...fieldUniforms, ...clipUniforms, ...skyUniforms, ...printUniforms, uTurf: { value: turfTexture() }, uRelief: relief as THREE.IUniform },
  });
  uniforms.uSnowSoftF = uniforms.uSnowSoft; uniforms.uSnowGrainF = uniforms.uSnowGrain;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${SNOW_VERTEX_PARS}\n${FIELD_GLSL}\n${HEIGHT_GLSL}\n${CLIP_GLSL}\nvarying vec2 vSlope;`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vec2 gxz; float gcell; bool gkeep = clipVertex(gxz, gcell);
        float gy = groundH(gxz), ge = max(.12, gcell);
        vSlope = vec2(groundH(gxz + vec2(ge, 0.)) - groundH(gxz - vec2(ge, 0.)), groundH(gxz + vec2(0., ge)) - groundH(gxz - vec2(0., ge))) / (2. * ge);
        vec3 objectNormal = normalize(vec3(-vSlope.x, 1., -vSlope.y));`)
      .replace('#include <begin_vertex>', /* glsl */`
        vec4 gl = fieldLocal(gxz); float gfine = 1. - smoothstep(.06, .2, gcell), gtop;
        if (gcell < .04) gtop = snowTop(gxz, snowFieldAt(gxz, gl), gfine);
        else {
          // coarse rings average over their own cell; point samples would turn trail walls into saw teeth
          vec2 o = vec2(gcell * .45, -gcell * .45);
          gtop = .25 * (snowFieldAt(gxz + o.xx, gl).x + snowFieldAt(gxz + o.xy, gl).x + snowFieldAt(gxz + o.yx, gl).x + snowFieldAt(gxz + o.yy, gl).x);
        }
        vec3 transformed = vec3(gxz.x, gy + gtop, gxz.y);`)
      .replace('#include <fog_vertex>', /* glsl */`
        vSnowW = vSnowP = transformed; vSnowN = objectNormal;
        if (!gkeep) gl_Position = vec4(0., 0., 2., 1.);`);
    s.fragmentShader = patchSnowFragment(s.fragmentShader, PARS, SURFACE)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = aerial(gl_FragColor.rgb, vSnowW, cameraPosition);');
  };
  return {
    material: mat, uniforms,
    /** strength and tan(elevation) of the sun for trail-wall shadows */
    setSun(dir: THREE.Vector3) { relief.value.set(1, dir.y > 0.02 ? dir.y / Math.max(1e-3, Math.hypot(dir.x, dir.z)) : 0); },
    setQuality(steps: number) { if (mat.defines!.RELIEF_STEPS !== steps) { mat.defines!.RELIEF_STEPS = steps; mat.needsUpdate = true; } },
  };
}
