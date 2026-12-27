# Kid notes

`src/character/index.ts` exports `createKid`. Add `kid.root` to the scene and call `update(dt, frame)`; do not move or rotate the root.

## Files
- `tools/blender/kid/`: `sh tools/blender/kid/run.sh` rebuilds `public/models/kid.glb` and prints triangle counts. `lib.py` geometry, `skel.py` joints, `head/hat/jacket/limbs.py` parts, `build.py` AO, rig, export. `textures.py` (plain Python) writes `public/textures/kid/`.
- `channels.ts` pose channels and the follow-through filter. `clips.ts` every action, plus the gait overlay. `gait.ts` feet. `body.ts` reach, IK, twist bones. `secondary.ts` pom, hood, scarf, ties. `face.ts` expression and breath. `materials.ts` fabrics and the eye.
- Order each frame: clips, blend, follow filter, gait overlay, feet, body and hands, face, springs. Feet and hand contact skip the filter, so they are never late.

## Conventions
- Authored in game space: +Y up, +Z forward, +X is the kid's left. Every bone rests at identity, so rotations are plain character space.
- pitch + forward, yaw + left, roll + leans right, arm swing + forward and up, out + away from the body.

## What it expects from the game
- `pos.y` is the sole height, already sunk into the snow by the sim. `snowDepth` (how far) only raises the steps and goes out with `footstep`. Sinking again here buried the boots.
- `ball` must be set every frame for push, lift, carry, pat, place. Hands let go 0.45 s after it goes null.
- `lookAt` turns eyes and head. During `pat` it is the point being slapped.
- One pat stroke is 0.3 s (`PAT` in `clips.ts`), matching the sim. Lift follows the ball's real height, not a clock.
- A frame containing NaN is ignored, since one would stay in the springs for good.

## Harness
`/dev/kid.html`, parameters listed at the top of `dev/kid.ts`. `&sheet=8&cam=side,q` contact sheet, `&check=1` palm gap and sole drift, `&fuzz=1` hostile input, `&perf=1` update cost, `&rest=1&m=smile:1,open:.5` morphs.

## Known limits
- A carried ball of radius 0.25 or more hides much of the face from the front; the kid peeks round it.
- The palm offset assumes a true sphere. On lumpy balls a mitten can sink in or hover by the size of the lump.
- Pushing lifts each palm up to 28 mm as it re-grips. That is intended.
