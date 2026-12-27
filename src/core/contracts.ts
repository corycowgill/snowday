/** The seams between modules. Change only additively, and only if you own the module that provides it. */
import type * as THREE from 'three';
import type { DayConfig, DayState, SnowKind } from './day';

export interface V3 { x: number; y: number; z: number }
export interface Q4 { x: number; y: number; z: number; w: number }

// ───────────────────────── events
export interface GameEvents {
  // sim
  ballCreated: { ball: number; pos: V3 };
  ballGrew: { ball: number; radius: number; mass: number; pos: V3 };
  ballBroke: { ball: number; pos: V3; radius: number; reason: 'crumble' | 'crush' | 'impact' | 'drop' };
  impact: { pos: V3; strength: number; surface: 'snow' | 'wood' | 'ice' };
  packed: { ball: number; pos: V3; normal: V3; quality: number };
  jointPacked: { ball: number; pos: V3; strength: number };
  crack: { ball: number; pos: V3; severity: number };       // 0..1, warns before failure
  stacked: { ball: number; index: number; pos: V3; offset: number };
  jointBroke: { ball: number; pos: V3 };
  collapse: { pos: V3; mass: number; ballsLost: number };
  decorFell: { decor: number; pos: V3 };
  drip: { pos: V3; size: number };                          // a melt drop leaves a surface
  slump: { ball: number; pos: V3 };                         // a wet slab slides off
  // game
  footstep: { pos: V3; foot: 'L' | 'R'; depth: number; speed: number; surface: 'snow' | 'ice' | 'bare' };
  scoop: { pos: V3 };
  liftStart: { mass: number; effort: number };
  liftFail: { mass: number };
  decorPicked: { id: string; pos: V3 };
  decorPlaced: { id: string; pos: V3; normal: V3; points: number };
  milestone: { title: string; detail: string };
  phase: { from: GamePhase; to: GamePhase };
  thawWarning: { level: 1 | 2 | 3 };
  photo: Record<string, never>;
  uiMove: Record<string, never>; uiSelect: Record<string, never>; uiBack: Record<string, never>;
  starSlam: { index: 1 | 2 | 3 };
  resultsShown: { stars: 0 | 1 | 2 | 3 };                   // right after phase -> results
  transition: { kind: TransitionKind; stage: 'cover' | 'reveal' };
}
export type TransitionKind = 'zipper' | 'snowball' | 'iris' | 'frost';
export type GamePhase = 'boot' | 'title' | 'daySelect' | 'intro' | 'build' | 'decorate' | 'paused' | 'photo' | 'survival' | 'results';

// ───────────────────────── simulation (src/sim: createSim)
export interface SnowField {
  /** row-major [iz*FIELD_RES+ix], cell centre = (i+0.5)*FIELD_CELL-24 */
  depth: Float32Array;       // m of snow
  wetness: Float32Array;     // liquid fraction 0..0.2
  compaction: Float32Array;  // 0 fluffy .. 1 trodden
  /** half-open dirty cell rect since consumer last called clearDirty(); null = clean */
  dirty: { x0: number; z0: number; x1: number; z1: number } | null;
  clearDirty(): void;
  sample(x: number, z: number): { depth: number; wetness: number; compaction: number; kind: SnowKind };
}
export type BallState = 'free' | 'pushed' | 'ramp' | 'carried' | 'stacked';
export interface Ball {
  id: number; state: BallState;
  radius: number;            // mean radius m
  mass: number;              // kg
  density: number;           // kg/m3, 120 fluffy .. 550 packed
  wetness: number;           // 0..0.2
  packing: number;           // 0..1 how well it has been packed
  roundness: number;         // 0..1 (rolling in one direction only makes a log)
  integrity: number;         // 1 sound .. 0 falls apart
  crack: number;             // 0..1 visible cracking
  dirt: number;              // 0..1 grass and leaves picked up from bare ground
  pos: V3; quat: Q4;
  surface: Float32Array;     // see ballSurface.ts
  surfaceVersion: number;    // bumps when surface changes
  stack: number;             // stack id or -1
  index: number;             // 0 = base
  meltRate: number;          // 0..1 current melting, for visuals
  puddle: number;            // m, puddle radius under it
}
export interface JointInfo {
  ball: number;              // upper ball
  pos: V3;                   // world centre of contact
  contactRadius: number;
  strength: number;          // 0..1 bond quality
  load: number;              // stress / capacity; >1 fails
  offset: number;            // m, COM offset of everything above
  collar: number;            // 0..1 snow packed around the joint
}
export interface StackInfo {
  id: number; balls: number[]; joints: JointInfo[];   // joints[i] is between balls[i] and balls[i+1]
  height: number; mass: number; decorMass: number;
  stability: number;         // 0..1 = worst margin
  lean: V3;                  // horizontal lean direction * radians
  weakest: number;           // joint index or -1
  crush: number;             // base ball crush load, >1 fails
  shade: number;             // 0..1 current shade
}
export interface LiftInfo { kind: 'easy' | 'strain' | 'impossible'; effort: number; mass: number; max: number }
export interface PlacementPreview {
  valid: boolean; reason: '' | 'tooFar' | 'tooHigh' | 'tooBig';
  stack: number; pos: V3; offset: number; predictedStability: number; bond: number;
}
export interface DecorInstance {
  id: number; def: string; ball: number;            // -1 = loose
  localPos: V3; localQuat: Q4;                      // in ball space while attached. +Y of the model = out of the snow, +Z = up-ish
  pos: V3; quat: Q4;                                // world, always current
  grip: number;                                     // 1 firm .. 0 falls out as snow melts
}
export interface DebrisChunk { pos: V3; quat: Q4; radius: number; life: number; wetness: number }
export interface SimPlayer { pos: V3; vel: V3; yaw: number; grounded: boolean; snowDepth: number }
export interface SimApi {
  field: SnowField;
  balls: Map<number, Ball>;
  stacks: Map<number, StackInfo>;
  decor: Map<number, DecorInstance>;
  debris: DebrisChunk[];
  player: SimPlayer;         // yaw: facing dir = (sin yaw, cos yaw) in xz
  /** Fresh yard for this day. */
  reset(day: DayConfig): void;
  /** dt real seconds (sim sub-steps itself). Melt advances with day.hour, so a timelapse just moves the hour faster. */
  step(dt: number, day: DayState): void;
  /** Desired walk velocity (world XZ m/s), held until changed. Snow depth, slope, ice and any pushed/carried load slow the kid down. */
  movePlayer(vx: number, vz: number): void;
  teleportPlayer(x: number, z: number, yaw: number): void;
  /** Take a handful from the field. Returns kg actually gathered. */
  scoop(x: number, z: number, radius: number): number;
  /** Two-handed starter ball. A single ball resting on the ground is a potential base: a 1-ball stack. */
  startBall(x: number, z: number): { ball: Ball | null; reason: '' | 'noSnow' | 'tooDry' | 'slush' };
  beginPush(ball: number): boolean;
  /** dir = desired world XZ direction (0 = hold still), effort 0..1. Ball leads, kid follows behind it. */
  push(dirX: number, dirZ: number, effort: number): void;
  endPush(): void;
  liftInfo(ball: number, stamina: number): LiftInfo;
  /** Take hold of a ball; setLift(0..1) raises it from ground to chest; sim keeps it in front of the player */
  beginCarry(ball: number): void;
  setLift(progress: number): void;
  drop(gentle: boolean): void;
  /** Where the carried ball would seat if released with this aim point (world XZ). */
  preview(aimX: number, aimZ: number): PlacementPreview;
  place(p: PlacementPreview): boolean;
  /** Plank ramp: rolls a heavy ball up onto a stack. */
  beginRamp(ball: number, stack: number): boolean;
  /** drive -1..1. progress 1 = it plopped on top. Heavier = steeper fight; letting go rolls it back. */
  driveRamp(drive: number, dt: number): { progress: number; slipping: boolean; done: boolean; from: V3; to: V3 };
  cancelRamp(): void;
  /** Mitten pats. Raises packing/density/roundness locally, shrinks slightly. Over-packing powder cracks it. Returns quality 0..1 */
  pat(ball: number, worldPoint: V3, strength: number): number;
  /** Shave the crown flat so the next ball seats better. */
  flattenTop(ball: number, amount: number): void;
  /** Smear a handful of snow around a joint. Returns new collar 0..1 */
  packJoint(stack: number, joint: number, worldPoint: V3, kg: number): number;
  /** Carve snow off to make it lighter. */
  shave(ball: number, kg: number): void;
  raycastSnow(origin: V3, dir: V3, maxDist: number): { ball: number; point: V3; normal: V3; decor: number } | null;
  attachDecor(def: string, ball: number, point: V3, normal: V3, roll: number): DecorInstance;
  detachDecor(id: number): void;
  dispose(): void;
}

// ───────────────────────── rendering (src/render: createRenderer)
export interface RenderApi {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera;
  /** Shared by every snow/foliage material so all lighting agrees */
  uniforms: {
    uTime: { value: number }; uSunDir: { value: THREE.Vector3 }; uSunColor: { value: THREE.Color };
    uSkyColor: { value: THREE.Color }; uGroundBounce: { value: THREE.Color }; uThaw: { value: number };
    uFieldTex: { value: THREE.Texture };   // R depth m, G wetness, B compaction; uv = (xz + 24) / 48
  };
  update(dt: number, day: DayState, field: SnowField, focus: V3): void;
  /** Draws world + post. `overlay` is drawn after tone mapping (UI). */
  render(dt: number, overlay?: (r: THREE.WebGLRenderer) => void): void;
  /** Builds every shader a frame needs, a piece at a time; `pause` gets 0..1 and is awaited between pieces. */
  warm(pause: (done: number) => Promise<void>): Promise<void>;
  setQuality(q: 'high' | 'medium' | 'low'): void;
  setFocus(distance: number, strength: number): void;   // depth of field
  flash(strength: number): void;                        // camera flash / whiteout
  /** Crisp boot print; the game calls it from footstep events. yaw as SimPlayer.yaw, depth in m. */
  stampFootprint(x: number, z: number, yaw: number, foot: 'L' | 'R', depth: number): void;
  /** Render the current view without UI into a texture (photo). */
  capture(width: number, height: number): THREE.Texture;
  resize(w: number, h: number, dpr: number): void;
}

// ───────────────────────── views
export interface WorldView {                 // src/world: createWorld(render)
  update(dt: number, day: DayState, playerPos: V3): void;
  /** fresh clone, origin at the point that touches snow, +Y out of the snow */
  decorModel(def: string): THREE.Object3D;
  plank: THREE.Object3D;                     // ramp plank, origin at foot, +Z along its 2.2 m length
}
export interface SnowView {                  // src/snow: createSnowView(render, world, bus)
  /** Balls, joints, decorations, debris, plank, melt, puddles and every snow particle effect. */
  update(dt: number, sim: SimApi, day: DayState): void;
  setGhost(p: PlacementPreview | null, radius: number): void;
  highlight(ball: number | null): void;
}
export type KidAnim = 'idle' | 'move' | 'push' | 'lift' | 'carry' | 'place' | 'pat' | 'scoop' | 'decorate' | 'cheer' | 'sad' | 'wave' | 'slip' | 'shiver' | 'photo';
export interface KidFrame {
  anim: KidAnim; pos: V3; yaw: number; speed: number;
  effort: number;                            // 0..1 strain
  ball: { pos: V3; radius: number } | null;  // hands go here for push / lift / carry / pat
  lookAt: V3 | null; stamina: number; snowDepth: number;
}
export interface KidView {                   // src/character: createKid(render, bus)
  /** emits footstep events itself, from foot plants */
  root: THREE.Object3D; update(dt: number, f: KidFrame): void;
}

// ───────────────────────── input (src/game) and UI (src/ui: createUI)
export type Device = 'keyboard' | 'gamepad' | 'touch';
export type Verb = 'move' | 'look' | 'primary' | 'lift' | 'pat' | 'scoop' | 'flatten' | 'shave' | 'ramp' | 'bag' | 'photo' | 'pause' | 'run' | 'back' | 'next' | 'prev' | 'rotate' | 'remove';
export interface Prompt { verb: Verb; label: string; hold?: boolean; progress?: number; disabled?: boolean }
export interface UIInput {
  x: number; y: number;                      // pointer, CSS px
  down: boolean; pressed: boolean; released: boolean; wheel: number;
  nav: { x: number; y: number }; ok: boolean; back: boolean; device: Device;
  /** unit: virtual units per CSS px, filled in by the UI. Stick origin in CSS px, dx and dy in stick radii. */
  touch?: { stick: { on: boolean; x: number; y: number; dx: number; dy: number }; verbs: ReadonlySet<Verb>; unit: number };
}
export interface HudModel {
  phase: GamePhase; device: Device; day: DayState; dayIndex: number;
  prompts: Prompt[];                         // max 5, most important first
  ball: { mass: number; radius: number; packing: number; wetness: number; roundness: number; kind: SnowKind; lift: LiftInfo; stateLabel: string } | null;
  snow: { kind: SnowKind; wetness: number; depth: number; stick: number };   // under the kid
  stamina: number; handful: number;          // 0..1, kg held
  stack: { height: number; mass: number; stability: number; weakest: number; joints: { y: number; load: number; strength: number }[]; balls: { y: number; r: number; melt: number }[]; lean: number; shade: number } | null;
  bag: { id: string; count: number }[]; bagIndex: number;
  score: { total: number; size: number; style: number; build: number };
  toast: { id: number; title: string; detail: string; tone: 'good' | 'warn' | 'bad' } | null;
  /** world things to point at, already projected to CSS px */
  markers: { x: number; y: number; onScreen: boolean; kind: 'decor' | 'stack' | 'ball' | 'joint'; label: string; dist: number; value: number }[];
  tutorial: { step: number; total: number; title: string; text: string; verb: Verb | null } | null;
  results: ResultsModel | null;
  survival: { hour: number; health: number } | null;
  settings: Settings; bestScores: Record<string, { score: number; stars: number }>;
  canContinue: boolean;
}
export interface ResultsModel {
  name: string; stars: 0 | 1 | 2 | 3; total: number; newBest: boolean;
  height: number; mass: number; survivedUntil: number;   // hour
  lines: { label: string; value: string; points: number }[];
  photo: THREE.Texture | null;
}
export interface Settings { music: number; sfx: number; quality: 'high' | 'medium' | 'low'; invertY: boolean; sensitivity: number; shake: boolean }
export type UIAction =
  | { type: 'start' } | { type: 'pickDay'; index: number } | { type: 'back' } | { type: 'resume' } | { type: 'restart' } | { type: 'quit' }
  | { type: 'bagSelect'; index: number } | { type: 'closeBag' } | { type: 'finish' } | { type: 'nextDay' }
  | { type: 'settings'; patch: Partial<Settings> };
export type UICue =
  | { type: 'uiMove' } | { type: 'uiSelect' } | { type: 'uiBack' } | { type: 'starSlam'; index: 1 | 2 | 3 }
  | { type: 'transition'; kind: TransitionKind; stage: 'cover' | 'reveal' };
export interface UIApi {
  /** Returns true when the pointer is over interactive UI (game must ignore the click). */
  update(dt: number, m: HudModel, input: UIInput): boolean;
  render(r: THREE.WebGLRenderer): void;
  onAction: (a: UIAction) => void;
  /** Moments the UI alone knows the timing of. The game forwards them to the bus under the same names. */
  onCue: (c: UICue) => void;
  /** Full-screen wipe. cb runs while the screen is fully covered. */
  transition(kind: TransitionKind, cb: () => void | Promise<void>): Promise<void>;
  setLoading(progress: number, label: string): void;
  /** What a finger at this point (CSS px) would press: a verb, some other widget, or nothing. */
  touchAt(x: number, y: number): Verb | 'ui' | null;
  resize(w: number, h: number, dpr: number): void;
}

// ───────────────────────── audio (src/audio: createAudio)
export interface AudioApi {
  unlock(): void;                            // first user gesture
  update(dt: number, s: { day: DayState; phase: GamePhase; listener: V3; listenerYaw?: number; rolling: { speed: number; mass: number; wetness: number } | null; effort: number; stability: number; settings: Settings }): void;
}

/** Factories; every module's index.ts exports exactly one of these. */
export type CreateSim = (bus: Bus) => Promise<SimApi>;
export type CreateRenderer = (canvas: HTMLCanvasElement) => Promise<RenderApi>;
export type CreateWorld = (r: RenderApi) => Promise<WorldView>;
export type CreateSnowView = (r: RenderApi, w: WorldView, bus: Bus) => Promise<SnowView>;
export type CreateKid = (r: RenderApi, bus: Bus) => Promise<KidView>;
export type CreateUI = (r: THREE.WebGLRenderer) => Promise<UIApi>;
export type CreateAudio = (bus: Bus) => AudioApi;

export interface Bus {
  on<K extends keyof GameEvents>(k: K, f: (e: GameEvents[K]) => void): () => void;
  emit<K extends keyof GameEvents>(k: K, e: GameEvents[K]): void;
}
export function createBus(): Bus {
  const m = new Map<string, Set<(e: unknown) => void>>();
  return {
    on(k, f) {
      const s = m.get(k) ?? new Set(); m.set(k, s); s.add(f as (e: unknown) => void);
      return () => { s.delete(f as (e: unknown) => void); };
    },
    emit(k, e) { m.get(k)?.forEach((f) => f(e)); },
  };
}
