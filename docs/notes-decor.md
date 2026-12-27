# Decorations

`loadDecor(render)` (src/world/decor/index.ts) loads `public/models/decor.glb` and returns `model(def, variant?)`: fresh clones, shared geometry and materials, shadows on.

## Axes and scale
- Metres, real size at scale 1. +Y points out of the snow, +Z is up along the surface. The buried part is already modelled below the origin: never offset by `DecorDef.embed`.
- `DECOR_META[def].frame` (src/world/decor/meta.ts) says how the origin sits:

| frame | origin | +Y | +Z | items |
|---|---|---|---|---|
| surface | contact point | snow normal | up | carrot, coal, button, pebble, stick, mitten, sunglasses, pipe, pinecone, broom, bowtie, boots |
| crown | top of the ball | world up | front | tophat, beanie, earmuffs, bucket |
| centre | ball centre | world up | front | scarf (head ball), lights (any ball) |
| upright | contact point | world up | outward | umbrella, birdie |

- `scales: true` items are built for a ball of `refRadius` metres (0.22 = head, lights 0.32). `decorScale(def, ballRadius)` = ballRadius / refRadius; hats that do not wrap are clamped to 0.7..2.2.
- `decorTransform(...)` gives a full pose from a pointed-at surface point. Boots stand level: toes along +Y, soles 0.062 below the origin.
- `rest` is a pose for lying loose on the ground.

## Hooks on the returned object
- birdie: `userData.update(dt)` every frame (head saccades, tail flicks, hops). Feet stay at the origin except in a hop.
- scarf: `userData.fitChest(lowerBallRadius, centreDistance)` in metres, after setting `scale`; the vertex shader drapes both tails over the ball below. Call again when the balls melt.
- stick: `userData.setGloved(true)` hides the finger twigs when a mitten is on `DECOR_META.stick.anchors.hand`.
- Wind, bubbles and fairy-light twinkle run off `render.uniforms.uTime`.

## Mesh data
Vertex colour = albedo tint. TEXCOORD_1 = (baked AO, mask); renamed `uv1x` at load. The mask means sway weight (scarf tails, canopy), snow cover (felt) or twinkle phase (bulbs). Material name picks the recipe in materials.ts.

## Rebuild
1. `python tools/blender/decor/textures.py [set ...]` (system Python, numpy + PIL)
2. `blender -b --factory-startup -P tools/blender/decor/build.py [-- item ...]` (named items reuse the cached .blend for the rest)
3. `node tools/blender/decor/icons.mjs` with the dev server up

Harness: `dev/decor.html`; left/right = turntable per prop, 0 = shelf, 9 = dressed snowman outfits.
