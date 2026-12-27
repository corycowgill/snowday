# Simulation notes (`src/sim`)

`createSim(bus)` runs headless (Rapier + maths only). Tuning lives in `src/sim/tuning.ts`. Debug page: `/dev/sim.html` (keys listed at the top of `dev/sim.ts`).

## Contract clarifications
- **Stacks.** Every ball resting on the ground is a one-ball stack. `stack id === base ball id`, always. Such a ball keeps `state: 'free'`, `index: 0`, `stack: own id`. `stacked` is only used when there are two or more. Filter on `balls.length > 1` for "a snowman". `stack` is -1 while pushed, carried, on the ramp, rolling or falling.
- **`stacks` / `balls` / `decor` / `field` arrays** keep their identity across `reset()`. Ball ids restart at 1 after a reset; balls and decor share one id counter.
- **`place()`** registers the ball in the stack at once; it visibly drops in over 0.24 s, then `stacked` and `impact` fire. Gentle `drop` and ground placement ease down the same way (0.26 s, then `impact`).
- **`preview()`** snaps to a stack when the aim is within about one crown radius of its axis; `offset` is the real aim error (capped at 0.72 of the lower radius). `predictedStability` and `bond` come from the same solver as the live stack. `pos` is the ball centre. Off a stack: `stack: -1`, set-down on the ground. `tooHigh` = seat over 1.45 m above the kid's footing, or already 5 balls. `tooBig` = more than 2.6 x the lower radius.
- **Carry** is not weight-limited by the sim. Gate on `liftInfo().kind`. `beginCarry` on the top ball of a stack takes it off; lower balls are refused. So is `beginPush` on any multi-ball stack.
- **`endPush()`** while moving lets the ball roll on. A ball released on the west slope rolls downhill, gathering snow.
- **Player.** `pos.y` is the sole of the boot, already sunk in. `snowDepth` is how far the boots are below the snow surface, not the field depth.
- **`stability`** = 1 - worst of (joint loads, tipping, crush). `crush` is the worst ball in the stack, not only the base. `lean` is a horizontal vector whose length is radians at the top ball. `load` includes jolts from bumping the stack.
- **Cracks.** `crack` fires at 5, 25, 45, 65, 85 % (severity = progress). At load just above 1 failure takes about 3 s, less when badly overloaded. `packJoint` takes 0.2-0.45 off the crack and adds strength, so the player can save it. Collars melt away.
- **`collapse`** fires when the joint lets go, once per failed joint; `ballsLost` = balls above it. Breakage follows as separate `ballBroke` (`impact`, `drop`, `crush`, `crumble`).
- **Debris** `life` is seconds left (5-9 at birth). Max 72 chunks.
- **`shave`** takes at most 25 % per call. **`flattenTop`** cuts up to 9 % of the radius per call, down to 0.76 r; ignored under another ball.
- **`driveRamp(drive, dt)`** integrates on its own; call it once per frame as well as `step`. `from`/`to` are the plank's foot and top end. The sim moves the kid during push and ramp and ignores `movePlayer`.
- **`detachDecor`** deletes the instance (back to the bag). Props that fall off stay in `decor` with `ball: -1`.
- **Clock.** Melt, wetness and bonding use elapsed `day.hour`, at most 1 h per `step`. A jump of more than 1 h in one step is truncated: ramp the hour instead.
- Optional extra, not in the contract: `spawnBall(x, z, radius, {packing, roundness, wetness, density})`.

## Decorations
Frames follow `DECOR_META` in `src/world/decor/meta.ts` (a test checks this).
- `pos`/`localPos` put the model origin exactly **on** the snow (`centre` models: at the ball centre). No embed is applied and views must not add one: the models already have a stub below the origin. `embed` only decides how long a prop holds on.
- Hats aimed at the upper part of the top ball snap to the crown, +Z facing the kid. Scarf goes to the ball above the nearest joint; bow tie to the front of that joint; boots to the front of the base; a mitten within 0.6 m of a free stick goes on its hand anchor and falls with it.
- `grip` drops as snow melts from under a prop or goes soggy; at 0 it falls (`decorFell`).
- **Game ghost:** `src/game/decorPose.ts` only does the `surface` frame and uses world +Z on crowns, so hats, scarf, lights, umbrella and cardinal preview differently from where they land. `decorTransform()` in `meta.ts` with `front` = direction to the kid matches the sim.

## Measured (vitest bot, packing day)
| | |
|---|---|
| r 0.21 / 0.30 / 0.42 | 12.9 / 26.0 / 45.8 s of pushing; r 0.45 within 36-54 s |
| masses unpacked | 11.6 / 30.5 / 77 kg |
| step, 4 stacked and dressed balls | 0.2-0.5 ms average |

Three-ball build finished about 13:20, then left alone:

| build | falls |
|---|---|
| bare, 5 cm off centre | 15.6 h |
| bare, centred | 16.0 h |
| 12 pats, 1 handful per joint, dressed | 16.6 h |
| 18 pats, flattened, 1 handful, dressed | 17.1 h |
| 18 pats, 2 handfuls, dressed | 17.9 h |
| 30 pats, flattened, 3 handfuls, dressed | lasts the night |
| Big Thaw, 20 pats, flattened, 2 handfuls, finished 10:26, sun / shade | 12.4 h / 14.9 h |
