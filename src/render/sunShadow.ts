/**
 * Two world-anchored shadow tiles instead of view-frustum cascades: a sharp one around the focus and a wide one over
 * the yard. Both are texel-snapped, so turning the camera never makes shadows swim. The filter replaces three's 5-tap
 * PCF for every material in the scene and widens with blocker distance (soft canopy shadows, crisp contact).
 */
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';

const FILTER = /* glsl */`
vec2 sunDisk(int i, float n, float phi){ float r = sqrt((float(i) + .5) / n), t = float(i) * 2.399963 + phi; return vec2(cos(t), sin(t)) * r; }
// tile: atlas-space coords; m2uv: metres to atlas uv; zpm: depth units per metre
float sunTile(sampler2DShadow map, vec3 c, vec2 m2uv, float zpm, vec4 bounds, float phi, float minR){
  float near = 0., far = 0.;
  for (int i = 0; i < 6; i++) {
    vec2 o = sunDisk(i, 6., phi);
    near += textureLod(map, vec3(clamp(c.xy + o * .10 * m2uv, bounds.xy, bounds.zw), c.z - .30 * zpm), 0.);
    far += textureLod(map, vec3(clamp(c.xy + o * .30 * m2uv, bounds.xy, bounds.zw), c.z - 2.6 * zpm), 0.);
  }
  float here = textureLod(map, vec3(c.xy, c.z - minR * .6 * zpm), 0.);
  if (near + far + here > 12.99) return 1.;   // open sky: most of the yard ends here
  else {                                      // D3D warns about loops that follow an early return
  near = 1. - near / 6.; far = 1. - far / 6.;
  float r = minR + .035 * near + .15 * far;
  float s = 0.;
  for (int i = 0; i < SUN_TAPS; i++)
    s += textureLod(map, vec3(clamp(c.xy + sunDisk(i, float(SUN_TAPS), phi) * r * m2uv, bounds.xy, bounds.zw), c.z - r * .6 * zpm), 0.);
  return s / float(SUN_TAPS);
  }
}
float getSunShadow(sampler2DShadow shadowMap, SunLightShadow sl, int idx){
  vec3 n = vSunShadowWorldNormal * inversesqrt(max(dot(vSunShadowWorldNormal, vSunShadowWorldNormal), 1e-6));
  float phi = interleavedGradientNoise(gl_FragCoord.xy) * 1.1;   // a full turn shows as stipple on bright snow; this still hides the tap pattern
  vec4 d0 = sunShadowCascade[idx * 2], d1 = sunShadowCascade[idx * 2 + 1];   // x: metres to tile uv, y: depth per metre, z: normal bias, w: texel m
  vec3 c0 = (sunShadowMatrix[idx * 2] * vec4(vSunShadowWorldPosition.xyz + n * d0.z, 1.)).xyz;
  vec2 e0 = abs(vec2(c0.x * 2., c0.y) - .5) * 2.;
  float w0 = 1. - smoothstep(.86, .97, max(e0.x, e0.y));
  float s0 = 1., s1 = 1.;
  if (w0 > 0.) s0 = sunTile(shadowMap, c0, vec2(d0.x * .5, d0.x), d0.y, vec4(.0005, .0005, .4995, .9995), phi, d0.w * 1.3);
  if (w0 < 1.) {
    vec3 c1 = (sunShadowMatrix[idx * 2 + 1] * vec4(vSunShadowWorldPosition.xyz + n * d1.z, 1.)).xyz;
    vec2 e1 = abs(vec2(c1.x * 2. - 1., c1.y) - .5) * 2.;
    float w1 = 1. - smoothstep(.88, .98, max(e1.x, e1.y));
    if (w1 > 0.) s1 = mix(1., sunTile(shadowMap, c1, vec2(d1.x * .5, d1.x), d1.y, vec4(.5005, .0005, .9995, .9995), phi, d1.w * 1.3), w1);
  }
  return mix(1., mix(s1, s0, w0), sl.shadowIntensity);
}
`;

let patched = false;
export function patchShadowChunk(taps: number) {
  const chunk = THREE.ShaderChunk as unknown as Record<string, string>;
  if (!patched) {
    patched = true;
    const src = chunk.shadowmap_pars_fragment;
    const a = src.indexOf('float getSunShadow('), b = src.indexOf('#endif', src.indexOf('return shadow;', a));
    if (a < 0 || b < 0) throw new Error('three shadow chunk changed; sunShadow.ts needs updating');
    chunk.shadowmap_pars_fragment = `${src.slice(0, a)}\n/*SUN*/${FILTER}/*SUN*/\n${src.slice(b)}`;
  }
  chunk.shadowmap_pars_fragment = chunk.shadowmap_pars_fragment
    .replace(/#define SUN_TAPS \d+\n/, '').replace('/*SUN*/', `/*SUN*/`).replace('vec2 sunDisk(', `#define SUN_TAPS ${taps}\nvec2 sunDisk(`);
}

const FAR_EVERY = 5, AHEAD = 90, UP = new THREE.Vector3(0, 1, 0);

class FocusSunShadow extends THREE.LightShadow<THREE.OrthographicCamera> {
  readonly isSunLightShadow = true;
  readonly focus = new THREE.Vector3();
  /** half extents of the two tiles, metres */
  readonly half = [8, 34];
  private readonly cams = [new THREE.OrthographicCamera(), new THREE.OrthographicCamera()];
  private readonly mats = [new THREE.Matrix4(), new THREE.Matrix4()];
  private readonly frusta = [new THREE.Frustum(), new THREE.Frustum()];
  readonly _cascadeData = [new THREE.Vector4(), new THREE.Vector4()];
  private readonly basis = new THREE.Matrix4();
  private readonly dir = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly inv = new THREE.Matrix4();

  /** the wide tile is redrawn every few frames only; in between its texels and matrix stay as they were */
  private age = 99; private readonly farDir = new THREE.Vector3(); private farSize = 0; private viewports = 2;

  constructor() {
    super(new THREE.OrthographicCamera(-5, 5, 5, -5, 0.5, 500));
    const self = this as unknown as { _viewportCount: number; _frameExtents: THREE.Vector2; _viewports: THREE.Vector4[] };
    self._viewportCount = 2; self._frameExtents.set(2, 1);
    self._viewports = [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(1, 0, 1, 1)];
  }
  getCamera(i = 0) { return this.cams[i]; }
  getMatrix(i = 0) { return this.mats[i]; }
  override getFrustum(i = 0) { return this.frusta[i]; }
  override getViewportCount() { return this.viewports; }
  /** Call once per frame before the scene is drawn. */
  plan(dir: THREE.Vector3) {
    const both = ++this.age >= FAR_EVERY || !this.map || this.farSize !== this.mapSize.x || dir.dot(this.farDir) < 0.99985;
    this.viewports = both ? 2 : 1;
    if (both) { this.age = 0; this.farDir.copy(dir); this.farSize = this.mapSize.x; }
    if (this.map) { this.map.scissorTest = !both; this.map.scissor.set(0, 0, this.mapSize.x, this.mapSize.y); }   // keeps the clear off the wide tile
  }
  override updateMatrices(light: THREE.Light) {
    this.dir.setFromMatrixPosition(light.matrixWorld).normalize();
    this.basis.lookAt(this.dir, this.c.set(0, 0, 0), UP);
    this.inv.copy(this.basis).transpose();
    for (let i = 0; i < this.viewports; i++) {
      const h = this.half[i], texel = (2 * h) / this.mapSize.x, cam = this.cams[i];
      this.c.copy(i === 0 ? this.focus : ORIGIN).applyMatrix4(this.inv);
      this.c.x = Math.round(this.c.x / texel) * texel; this.c.y = Math.round(this.c.y / texel) * texel;
      this.c.z += AHEAD; this.c.applyMatrix4(this.basis);
      cam.position.copy(this.c); cam.quaternion.setFromRotationMatrix(this.basis);
      cam.left = cam.bottom = -h; cam.right = cam.top = h; cam.near = 1; cam.far = AHEAD + 60;
      cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      const m = this.mats[i];
      // clip to its half of the atlas
      m.set(0.25, 0, 0, 0.25 + i * 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      m.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      PS.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      this.frusta[i].setFromProjectionMatrix(PS, cam.coordinateSystem);
      this._cascadeData[i].set(1 / (2 * h), 1 / (cam.far - cam.near), texel * 1.6, texel);
    }
    this.viewports = 2;   // the pass already read its count; the light uniforms always need both
  }
}
const ORIGIN = new THREE.Vector3(), PS = new THREE.Matrix4();

export function createSun() {
  const light = new SunLight(0xffffff, 3);
  const shadow = new FocusSunShadow();
  (light as unknown as { shadow: FocusSunShadow }).shadow = shadow;
  light.castShadow = true;
  light.name = 'sun';
  shadow.mapSize.set(2048, 2048);
  return { light, shadow };
}
