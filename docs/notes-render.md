# Render notes

## Snow shading (`src/render/snowShading.ts`), stable API
```ts
import { applySnowShading } from '@/render/snowShading';
const mat = new THREE.MeshStandardMaterial();            // or MeshPhysicalMaterial
const h = applySnowShading(mat, render.uniforms, {
  space: 'object',      // 'object' pattern sticks to the mesh (balls) | 'world' triplanar (snow caps) | 'planar' world xz
  detail: 1, sparkle: 1, subsurface: 1,                  // 1 = same as the ground
  wetness: 0.03,        // liquid fraction 0..0.2, as in Ball.wetness
  packing: 0, dirt: 0,  // 0..1
});
h.uSnowWet.value = ball.wetness; h.uSnowPack.value = ball.packing; h.uSnowDirt.value = ball.dirt;   // live
```
- Set your own `onBeforeCompile` (displacement etc.) **before** calling it; it is chained. Edit `transformed` in/after
  `<begin_vertex>` and `objectNormal` in/after `<beginnormal_vertex>`; the pattern follows them. If the hook you set makes
  different programs from the same function source, set `customProgramCacheKey` first too.
- Leave the material colour white: it becomes the shared snow albedo. Roughness is overwritten, metalness stays 0.
- `opts.surface` is GLSL run before lighting. It can edit `snow` (`albedo wet pack dirt detail sparkle sss thin cavity sun rough snow`)
  and `normal` (view space). `thin` 0..1 makes an edge glow when back-lit; `cavity` 0..1 is deep blue occlusion (joints, dents);
  `snow` = 0 switches a pixel to an ordinary surface. `opts.pars` is file-scope GLSL (varyings, functions), `opts.uniforms` its uniforms.
- Object-space detail is in metres after uniform scale, so a unit sphere scaled by the radius keeps real-size grain.
- Helpers usable from `surface`: `snowHash1/3`, `snowRot`, textures `uSnowGrain` (RG normal, B grain, A lumps), `uSnowSoft` (RG normal, B wind ripple, A fbm).

## Using the renderer
- Per frame: `update(dt, day, field, focus)` then `render(dt, overlay)`. Move the camera before `update` (detail, flakes and grass follow it).
- `focus` drives the sharp 16 m shadow tile and the ground detail; pass the kid, or whatever a cinematic camera looks at.
- Set `castShadow` / `receiveShadow` on meshes. Closed solids that touch the snow should also use `material.shadowSide = THREE.FrontSide`,
  or a thin bright crescent shows at the contact (`applySnowShading` already does this).
- Shadow filter is patched into three's chunks when `createRenderer` runs, so create the renderer before compiling any lit material.
- `scene.environment` is one target refreshed in place, a slice per frame (11 frames a pass); do not dispose it. A new day or a jump over 1.5 h bakes it whole in one long frame: hide that behind a wipe. `scene.fog` is ours.
- `stampFootprint(x, z, yaw, foot, depth)`: call it on `footstep` when `surface === 'snow'`. Last 320 prints, drawn in a 14 m window around `focus` (6.8 mm texels);
  a print fades when the depth under it changes by 3-9 cm, all go on a new day or when the hour steps back by over 0.2. Shading only: the mesh is not displaced. Depth under 2 cm is ignored.
- The wide shadow tile is redrawn every 5th frame, or at once when the sun moves 1 degree. Things moving more than ~7 m from `focus` have shadows up to 4 frames late.
- Midday snow brightness: `exposure`, `contrast` and `white` (display gain with a soft knee) in the palette. Raise `white`, not `exposure`: more exposure flattens form on AgX's shoulder.
- Loops and branches in shaders: `textureLod`/`textureGrad` only, and no loop after an early `return` (D3D X3595).
- Snow sits visually at `groundHeight + depth`, with trail walls steepened between cells: expect up to ~3 cm difference on a wall, ~1 cm on flat snow.
- Pond ice shows wherever the field depth on the pond is under ~2 cm; the ice surface is `groundHeight`.
- `overlay` runs with the backbuffer bound, `autoClear` off, depth and stencil cleared. It must restore state it changes.
- `capture(w, h)` reallocates the post targets, so call it behind a flash or wipe. The texture is sRGB, normal UVs, no UI; the last 3 stay alive.
- Extras beyond the contract (`RenderExtras`): `setFrost(0..1)`, `enableGpuTimer()`, `gpuMs`.
- Light, sky and grade by hour are one table: `src/render/palette.ts`.

Harness: `dev/render.html?hour=16.5&day=thaw&cam=game|low|wide|pond|sun|top|east|west|macro&q=high&walk&run=0.5&capture&dof=1&frost=1`;
`H.bench()` in the console gives GPU-bound ms per frame (more reliable than `gpuMs`, which inflates when vsync idles or others use the GPU).
