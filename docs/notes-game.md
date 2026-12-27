# Game notes (`src/main.ts`, `src/game/`)

| file | job |
|---|---|
| `boot.ts` | loads the modules behind the UI loading screen, warms shaders, returns a running title |
| `game.ts` | phases, transitions, frame order, day clock, bag, sound state, `window.__game` |
| `input.ts` | keyboard, mouse, gamepad to verbs; 180 ms press buffer; pointer lock; `UIInput` |
| `player.ts` | the kid's state machine; `targeting.ts` picks ball / joint and wobbles the placement aim; `prompts.ts` the five prompts |
| `camera.ts`, `cameraCollide.ts` | one rig, each mode writes `rig.shot`; collision is a distance function over layout, ground, pines and balls |
| `decorator.ts`, `pickups.ts` | dressing camera, cursor and item ghost; things lying in the yard and the crate |
| `sequences.ts` | title drift, intro, photo, survival timelapse, results |
| `score.ts` | size, build, style, bonuses, names, stars |
| `tutorial.ts`, `narrator.ts`, `copy.ts` | lessons by doing, toasts, hints, all the text |
| `hud.ts`, `quality.ts`, `storage.ts`, `demo.ts` | HudModel, adaptive quality, localStorage, ready-made snowmen |

## Frame order
input → UI (with last frame's model) → phase logic and player intents → `sim.step` → kid → pickups → world → camera → snow view → `render.update` → audio → HudModel → render + UI overlay. dt is clamped to 50 ms. Paused: only UI, audio and render run.

## Rules worth knowing
- The clock runs at 0.25x until the first proper ball in the tutorial, 0.7x during the rest of it, 0.45x with the bag open.
- Strain lifts: holding works up to middling weights, steady taps (0.26-0.85 s apart) give extra heave. Out of stamina = comic drop.
- While carrying, E puts the ball down only after 0.4 s without a press, because people keep tapping once the ball is up. A click within 0.35 s of drifting out of reach of the stack is ignored.
- Placement aim: while carrying near a stack, look input moves the ball over the crown instead of turning the camera (35 %). Sway grows with effort and tiredness.
- `sim.attachDecor` turns crown items toward the kid; the decorator corrects the roll so they face the snowman's front.
- Losing pointer lock or focus pauses. If the browser refuses pointer lock, mouse look still works and the next press asks again.
- Score = (size + build + style) x survival (0.7 at noon or earlier, 1.5 at 20:00). Stars come from `DayConfig.goals`.
- Quality steps down after 4 s above 23.5 ms and tries going back up twice. The saved setting is the ceiling and is never changed.

## Touch
- `input.ts` gives every finger one job when it lands: UI, a verb button, stick, look, or aim (dressing). `ui.touchAt` says what is drawn there; the buttons are the prompts (`src/ui/hud/touch.ts`), each verb with a home spot.
- Screens under 500 px on the short side count as phones: HUD zoom 1.3, bigger menu buttons, Medium picture by default on touch.
- iPhones cannot filter 32-bit float textures (`SurfaceTex.half`), older ones lack OffscreenCanvas (`core/canvas.ts`) and Ogg (`audio/*.m4a`). `tools/touch.mjs` takes all three away from Chrome.

## Testing
`window.__game` exists in dev or with `?debug`: `sim state player model day stats game setHour spawn(x,z,r) buildDemo('good'|'sloppy'|'huge') decorateDemo(items?) gotoPhase(phase, day?)`.
- `node tools/playthrough.mjs [url] [--day=0] [--quick] [--headed]` plays a full day with real input and prints timings, fps, errors.
- `node tools/mechanics.mjs` checks heavy lift, shave, ramp, powder, ice, pause, focus loss, forced photo, gamepad, restart leaks.
- `node tools/balance.mjs` scores the ready-made snowmen on all three days. `node tools/boot-time.mjs` shows boot stages and late shader links. `node tools/gpu-check.mjs` tells whether WebGL works at all right now.
- `/dev/game.html?phase=survival&day=2&hour=12&demo=good&dress=14` drops into any situation.
- `node tools/lifts.mjs [url] [runs]` lifts and places a head with four key habits, near and far from the stack; also checks the kid is visible in every phase and that UI cues reach the bus.
- `node tools/moments.mjs` takes a close look at every hands-on state (`shots/mom-*.png`).

## Loading
- The studio intro is a `<video>` started by the inline script in `index.html`, the one DOM element besides the canvas: the browser keeps it moving while our thread is busy. Any key, click or pad button skips it; `?nointro` leaves it out, `?debug` too unless `?debug&intro`. The title waits for it.
- Every 2D canvas we bake textures on uses `willReadFrequently`, which keeps it on the CPU. On the GPU the 15,000 grass blades of the turf texture froze the whole browser for 7 s.
- `render.warm` draws the scene one material at a time, then each post pass, with a screen frame between. Check with `node tools/stalls.mjs` (gaps between our frames), `tools/first-links.mjs` (which shader blocks), `tools/gpu-trace.mjs` (GPU process) and `tools/intro-smooth.mjs` (what the screen really shows).
- A program's key includes the output colour space of the bound target and whether `scene.environment` exists. So boot runs `render.update` once (bakes the sky) and compiles with a linear target bound. Without either, every material compiles twice.
- Test browsers start with an empty shader cache, like a first-time player. Later visits are normally faster.

## Balance (ready-made snowmen finished at noon)
| | Packing | Powder | Thaw |
|---|---|---|---|
| good, 4 items | 5120, 2 stars | 5130, 2 | 3630, 1 |
| good, 14 items | 7470, 2 stars | 7490, 2 | 5070, 2 |
| huge, 14 items | 11510, 3 stars | 11520, 3 | 8100, 3 |

The playthrough bot (small balls, two of them unpatted, 11 items) gets 1 star, about 3790.
