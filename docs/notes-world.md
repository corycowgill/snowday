# World (environment) notes

Owner paths: `tools/blender/env`, `public/models/env`, `public/textures/env`, `src/world` (not `decor`), `dev/world.*`.

## Rebuild
- `sh tools/blender/env/run.sh trees house yard yard2 dress` (add `textures needles` for the maps). One asset: `run.sh yard:birdhouse`. The house takes 2-3 min.
- Blender: Z up, front is -Y (becomes glTF +Z), metres, origin at ground centre. GLBs hold geometry, vertex colour and material *names* only.
- `kit.py` parts, AO, export; `carp.py` siding, roofs, windows; `snow.py` caps and drifts; the rest is one file per family.

## Conventions
- Materials by name: paint wood bark stone metal fabric gloss needles ice window bulb snowcap. `materials.ts` supplies the real ones.
- Vertex colour is linear tint x AO, alpha is wind sway. On `snowcap`, G is height above the support / 0.5 m; the shader uses it to thin caps by `uMelt`.
- GLB `extras.anchors`: smoke, lamp, bulbTop, drip, bough, perch, swing, seat.
- `snow_on` casts down from `zmax + 1`. Start it above the target but below any roof, or snow lands in steps.
- WebP drops colour where alpha is 0, so tint masks never go below 4/255.

## Runtime
- `library.ts` merges static things by region and material. Far pines are instanced. Yard pines are separate meshes.
- Shadow casters are limited on purpose: of the caps only the house's cast (plus falling clods); no ice, bulbs, windows or gloss; not the north fence or the northern far pines.
- See-through is a dithered tunnel from camera to player (`uSee`) in the world materials.
- The sled is tilted to the terrain normal; everything else stands upright.
- `decorModel` delegates to `src/world/decor`; plain stand-ins appear if that fails to load (a console warning says so).

## Checking
- `dev/world.html?view=hero&hour=16.5&day=2`; `window.world.go(view, hour)`, `.stats()`.
- `sh shots/sheet.sh <prefix> 3 hero house:17 pine` writes `shots/<prefix>-sheet.png`. The first load after a rebuild can exceed the 30 s limit and leave blank tiles; run it again.
- Triangles sit just under the 700k limit. Pines and the house are the places to save.
