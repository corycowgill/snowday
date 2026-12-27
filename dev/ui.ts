/**
 * UI harness. ?phase=build|decorate|title|daySelect|intro|paused|photo|survival|results|boot
 *  &bg=snow|bright|dark &hour=11 &day=0..2 &t=zipper&p=0.5&dir=1 (frozen wipe) &run=zipper (live) &device=gamepad
 *  &case=calm|danger|empty|null &toast=good|warn|bad &tut=1 &stam=0.4 &hand=1.2 &hold=0.6 &sel=6 &items=14 &stars=3 &speed=1 &cont=1 &long=1 (five prompts)
 */
import * as THREE from 'three';
import type { GamePhase, HudModel, Prompt, UIInput } from '../src/core/contracts';
import { DAYS, dayStateAt, snowKind } from '../src/core/day';
import { DECOR } from '../src/core/decor';
import { createUI, type UIExtra } from '../src/ui/index';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? +q.get(k)! : d), str = (k: string, d: string) => q.get(k) ?? d;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); r.autoClear = false;
const bgs: Record<string, string> = {
  snow: `vec3 c=mix(vec3(.62,.74,.97),vec3(1.,.86,.78),smoothstep(1.,.52,v.y)); float h=.52+.03*sin(v.x*5.)+.02*sin(v.x*13.+1.);
    c=mix(c,vec3(.12,.38,.35),step(v.y,.60+.035*abs(sin(v.x*46.))+.03*sin(v.x*9.)));
    c=mix(c,mix(vec3(.74,.72,.92),vec3(1.,.95,.90),smoothstep(-.3,1.,sin(v.x*7.+v.y*11.)*.4+.75-v.y*.5)),step(v.y,h));`,
  bright: 'vec3 c=vec3(1.,.985,.96)-.03*sin(v.x*30.)*sin(v.y*20.);', dark: 'vec3 c=mix(vec3(.10,.07,.2),vec3(.35,.18,.32),v.y);',
};
const bs = new THREE.Scene(), cam = new THREE.Camera();
const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 v; void main(){${bgs[str('bg', 'snow')]} gl_FragColor=vec4(c,1.);}` }));
bg.frustumCulled = false; bs.add(bg);

const phase = str('phase', 'build') as GamePhase, cs = str('case', 'calm'), bad = cs === 'danger', none = cs === 'null' || cs === 'empty', wet = num('wet', bad ? 0.11 : 0.034);
const day = dayStateAt(DAYS[num('day', 0)], num('hour', 11.2));
function photo() {
  const c = new OffscreenCanvas(960, 600), g = c.getContext('2d')!, k = g.createLinearGradient(0, 0, 0, 600); k.addColorStop(0, '#8fb8f0'); k.addColorStop(0.6, '#ffd9c2');
  g.fillStyle = k; g.fillRect(0, 0, 960, 600); g.fillStyle = '#f7efe8'; g.fillRect(0, 400, 960, 200);
  for (const [y, s] of [[430, 130], [270, 92], [150, 62]]) { g.beginPath(); g.arc(480, y, s, 0, 7); g.fillStyle = '#fffaf2'; g.fill(); g.strokeStyle = '#b7b4e6'; g.lineWidth = 6; g.stroke(); }
  const t = new THREE.CanvasTexture(c as unknown as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const prompts: Prompt[] = none ? [] : phase === 'photo' ? [{ verb: 'primary', label: 'Take it' }, { verb: 'back', label: 'Not yet' }]
  : phase === 'decorate' ? [{ verb: 'primary', label: 'Stick it on' }, { verb: 'rotate', label: 'Turn' }, { verb: 'remove', label: 'Pull it off' }, { verb: 'bag', label: 'Close bag' }]
  : [{ verb: 'primary', label: 'Push', hold: true, progress: num('hold', 0) }, { verb: 'pat', label: 'Pat', hold: true, progress: num('hold', 0.6) }, { verb: 'lift', label: 'Lift', disabled: bad }, { verb: 'shave', label: 'Shave' }, ...(q.has('long') ? [{ verb: 'flatten' as const, label: 'Flatten top' }] : [])];
const tone = str('toast', 'good') as 'good' | 'warn' | 'bad', T = { good: ['Taller than you', 'One metre forty and still going up.'], warn: ['It is getting warm', 'Find some shade or pack those joints.'], bad: ['Off with its head', 'It rolled away. Rude.'] }[tone];
const m: HudModel = {
  phase, device: str('device', 'keyboard') as 'keyboard', day, dayIndex: num('day', 0), prompts,
  ball: none ? null : { mass: bad ? 46.4 : 14.2, radius: bad ? 0.34 : 0.21, packing: 0.62, wetness: wet, roundness: 0.88, kind: snowKind(wet), lift: bad ? { kind: 'impossible', effort: 1, mass: 46, max: 38 } : { kind: 'easy', effort: 0.4, mass: 14.2, max: 38 }, stateLabel: bad ? 'Loose ball' : 'Rolling' },
  snow: { kind: snowKind(wet), wetness: wet, depth: 0.24, stick: 0.8 }, stamina: num('stam', bad ? 0.2 : 0.7), handful: num('hand', 0),
  stack: none ? null : { height: 1.42, mass: 61, stability: bad ? 0.2 : 0.82, weakest: bad ? 1 : 0, joints: [{ y: 0.68, load: bad ? 0.5 : 0.24, strength: 0.8 }, { y: 1.1, load: bad ? 0.92 : 0.4, strength: 0.6 }], balls: [{ y: 0.36, r: 0.38, melt: bad ? 0.7 : 0 }, { y: 0.9, r: 0.26, melt: bad ? 0.5 : 0 }, { y: 1.24, r: 0.18, melt: 0 }], lean: bad ? 0.16 : 0.02, shade: 0.2 },
  bag: DECOR.slice(0, num('items', 14)).map((d, i) => ({ id: d.id, count: i === 3 ? 0 : Math.min(d.maxUse, 1 + (i % 5)) })), bagIndex: num('sel', 6), score: { total: num('score', 3480), size: 2000, style: 900, build: 580 },
  toast: q.has('toast') ? { id: 1, title: T[0], detail: T[1], tone } : null,
  markers: none ? [] : [{ x: -300, y: 420, onScreen: false, kind: 'stack', label: 'Snowman', dist: 14, value: 1 }, { x: 3000, y: 500, onScreen: false, kind: 'decor', label: 'Top Hat', dist: 9, value: 0 },
    { x: innerWidth * 0.62, y: innerHeight * 0.44, onScreen: true, kind: 'decor', label: 'Twiggy Arm', dist: 3.2, value: 0 }, { x: innerWidth * 0.4, y: innerHeight * 0.52, onScreen: true, kind: 'joint', label: 'Pack the gap', dist: 1, value: 0.45 }],
  tutorial: q.has('tut') ? { step: 2, total: 7, title: 'Roll it', text: 'Hold and walk. Keep turning, or you get a log.', verb: 'primary' } : null,
  results: { name: 'Sir Melts-a-Lot', stars: num('stars', 3) as 3, total: 8420, newBest: true, height: 1.42, mass: 61, survivedUntil: 16.4, lines: [{ label: 'Height', value: '142 cm', points: 2840 }, { label: 'Dressed up', value: '9 pieces', points: 2160 }, { label: 'Sound build', value: '82%', points: 900 }, { label: 'Stood until', value: '4:24 PM', points: 2520 }], photo: q.has('nophoto') ? null : photo() },
  survival: { hour: num('hour', 14.6), health: num('hp', 0.72) }, settings: { music: 0.7, sfx: 0.9, quality: 'high', invertY: false, sensitivity: 1, shake: true }, bestScores: { packing: { score: 5210, stars: 2 } }, canContinue: q.has('cont'),
};
if (cs === 'null') Object.assign(m, { ball: null, stack: null, toast: null, tutorial: null, results: null, survival: null, markers: [], bag: [], prompts: [] });

const input: UIInput = { x: -1, y: -1, down: false, pressed: false, released: false, wheel: 0, nav: { x: 0, y: 0 }, ok: false, back: false, device: 'keyboard' }, keys = new Set<string>();
addEventListener('pointermove', (e) => { input.x = e.clientX; input.y = e.clientY; });
addEventListener('pointerdown', () => { input.down = true; input.pressed = true; }); addEventListener('pointerup', () => { input.down = false; input.released = true; });
addEventListener('keydown', (e) => keys.add(e.key)); addEventListener('keyup', (e) => keys.delete(e.key));

const boot0 = performance.now(), ui = (await createUI(r)) as UIExtra, created = performance.now() - boot0, w = window as unknown as Record<string, unknown>, acts: unknown[] = [];
ui.onAction = (a) => { acts.push(a); if (a.type === 'settings') Object.assign(m.settings, a.patch); if (a.type === 'bagSelect') m.bagIndex = a.index; };
if (phase === 'boot') ui.setLoading(num('load', 0.62), 'Stuffing the snowman');
const size = () => { const d = Math.min(2, devicePixelRatio); r.setPixelRatio(d); r.setSize(innerWidth, innerHeight, false); ui.resize(innerWidth, innerHeight, d); }; size(); addEventListener('resize', size);
if (q.has('t')) ui.pose(str('t', 'zipper') as 'zipper', num('p', 0.5), num('dir', 1));

let last = performance.now(), cpu = 0, n = 0, max = 0; const speed = num('speed', 1), gl = r.getContext() as WebGL2RenderingContext;
Object.assign(w, { ui, m, acts, stats: () => ({ created, ...ui.stats, cpu: cpu / n, max, calls: r.info.render.calls }) });
/** average GPU+CPU milliseconds per overlay frame, forced to finish */
w.bench = (k = 200) => {
  const px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const run = (f: () => void) => { f(); sync(); const t = performance.now(); for (let i = 0; i < k; i++) f(); sync(); return (performance.now() - t) / k; };
  const base = run(() => r.render(bs, cam)), full = run(() => { r.render(bs, cam); ui.update(1 / 60, m, input); ui.render(r); });
  return { base, full, ui: full - base, ...ui.stats };
};
const k = (a: string) => (keys.has(a) ? 1 : 0);
const loop = (now: number) => {
  requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000) * speed; last = now;
  input.nav.x = k('ArrowRight') - k('ArrowLeft'); input.nav.y = k('ArrowDown') - k('ArrowUp'); input.ok = keys.has('Enter'); input.back = keys.has('Escape');
  r.setRenderTarget(null); r.setViewport(0, 0, innerWidth, innerHeight); r.render(bs, cam); ui.update(dt, m, input); ui.render(r);
  cpu += ui.stats.cpu; n++; if (n > 60) max = Math.max(max, ui.stats.cpu); input.pressed = input.released = false; input.wheel = 0; w.ready = n;
};
requestAnimationFrame(loop);
if (q.has('run')) setTimeout(() => { console.log('[dev] go'); void ui.transition(str('run', 'zipper') as 'zipper', () => console.log('[dev] covered')).then(() => console.log('[dev] done')); }, 600);
