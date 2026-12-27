# Snow view (src/snow)

`createSnowView(render, world, bus)` draws balls, debris, water, particles, decorations, ghost and plank. It reads the sim and never writes it.

## How a snowman is drawn
- One implicit surface: smooth-min of each ball's heightmap, its neighbours and the ground (`glslField.ts`). Each ball mesh solves that field along its own radii, so neighbours meet in the fillet. The slumped skirt is undercut, so a polar "apron" in the same mesh is solved upward from the ground.
- Ball meshes are world-axis aligned (translation only); rotation goes in through `uRot`.
- `shapeR` (squash + sag) and the large relief exist twice, in GLSL and in `ballView.ts`. **Change both**, or props float off the snow.
- Ground height comes from the renderer's own `snowField` GLSL (`DEPTH_GLSL`), cut out of `FIELD_GLSL` up to `float sm(`. If that file is reorganised, check this slice.
- Melt look is driven by `wetness`, `meltRate` and radius lost since the ball's peak. Sag never recovers.
- The base is lowered to the *drawn* snow (`settle`) when the yard melts faster than the sim lowers the ball.

## Particles
Stateless ring buffers: 2400 sprites + 1500 mesh crumbs, written once at birth, integrated in the vertex shader. The oldest are overwritten.

## Decorations
Poses come from the sim and are moved onto the drawn surface. Coal, buttons, pebbles and pinecones are instanced (16 per kind); others are clones. The hooks in notes-decor.md (`update`, `fitChest`, `setGloved`) are called here. At most 20 sockets per ball.

## Harness: dev/snow.html
- Fake sim: `?scenario=roll|stack|crack|collapse|melt|decor|ghost|step|ramp`, with `t`, `hour`, `day`, `cam`, `yaw`, `dist`, `freeze`, `world` (real yard and props). Console: `H.go(t)`, `H.cam(name, yaw, dist)`.
- Real sim, played by the sim's test bot: `?scenario=real&world&freeze` plus `until=<hour>` (timelapse), `at=<seconds>`, `stop=place|ramp`, `r=<base radius>` (0.48 reaches the ramp). `H.tick(frames, hoursPerFrame)` steps it.

## Cost
- `render.gpuMs` sticks near the vsync interval under light load. Time blocks of frames with a `readPixels` flush, balls on and off, instead.
- RTX 4060, 1600x900, shared machine, so treat as rough: three balls close up +1.6 ms; a tighter close-up +3.2 ms; cracks about +1.1 ms more.
- The X3595 "gradient in loop" shader warnings are harmless.
