# SNOW BIG DEAL — design bible

One kid, one yard, one day. Build the biggest, silliest, best-dressed snowman you can before the sun wins.

## The loop
1. **Read the snow.** Grab a handful. Powder will not stick, packing snow squeaks, slush is heavy mush.
2. **Roll.** The ball strips snow off the yard (real grass trails left behind). Roll one way only and you get a log; turn it to keep it round. Snow under the ball runs out, so you travel.
3. **Pack.** Mitten pats make it denser, stronger, a bit smaller and heavier. Powder cracks if you over-pat.
4. **Lift.** Under ~16 kg easy; up to ~38 kg is a strain that drains stamina; above that you cannot. Shave it down, or use the **plank ramp**.
5. **Stack.** Aim matters. Off-centre balls load the joint. Flatten the crown to seat the next one; smear handfuls into the joint as a collar.
6. **Dress up.** Decorations are found around the yard. They weigh something, tug on joints, shade or heat the snow.
7. **Survive.** Call the photo when you dare. The photo locks size and style. Then the afternoon runs as a timelapse and the snowman melts for real: how late it stands multiplies the score.

The dramatic arc comes from one real variable, liquid water content (LWC):
| LWC | Snow | Behaviour |
|---|---|---|
| < 1.2 % | powder | no glue; balls crumble; light |
| 1.2–6.5 % | packing | best near 3–5 % |
| 6.5–14 % | wet | sticks and grows fast, heavy, weak in compression, melts sooner |
| > 14 % | slush | will not hold a shape |
Sun raises wetness over the day, sunny patches first, shaded ones (house, pines) late. So on a powder morning you hunt for sun; on a thaw day you hunt for shade. Build in the shade and it lasts longer.

Real numbers behind it: loose snow 60–150 kg/m³, snowball snow ~300–400, packed up to 550. Classic 3:2:1 size ratio. Real failures to reproduce: base too small, round-on-round contact with no flat spot, no snow packed in the joints, balls too heavy to lift, stick arms ripping out, lean toward the sunny side as it melts, head slides off first.

## Tone
A modern animated feature about a snow day. Funny, warm, tactile; never twee, never clip-art. Copy is short, dry and kid-smart ("Too heavy. Shave it or ramp it."). Celebrate collapses with comedy, not punishment.

## Look
- **Stylised realism**: chunky simplified silhouettes, bevelled everything, no hard CG edges, rich physically based materials (knit wool, waxed cotton, glossy rubber, painted wood), soft subsurface snow. Compare: contemporary animated films, Astro Bot, Sackboy. NOT flat low-poly, NOT toon outlines.
- **Snow is never plain white.** Lit side is warm cream-peach, shadows are lilac to periwinkle, subsurface glow at thin edges, tiny view-dependent glints. Late in the day it goes gold and wet with glossy speculars.
- **Light tells time**: 8:00 rose and lilac long shadows → 11:00 crisp and clear → 14:00 warm, hazy, dripping → 16:00+ molten gold and plum.
- Keep the scene mid-key so highlights have room: average exposed snow around 70–80 % luminance, never blown out.

Palette (sRGB): snow `#FFF6EC`, snow shadow `#B7B4E6`, plum ink `#2B1B4A`, tomato `#F2442E`, marigold `#FFB000`, spruce `#0F5C55`, mint ice `#BDEBE0`, blush `#FFC3A8`, bark `#6B3F2E`.
The kid wears a marigold puffer with tomato mittens and hat and spruce trousers: the most saturated thing on screen, always readable on snow. The house is deep spruce green with cream trim and glowing amber windows.

## UI: "sewn, zipped and stitched"
Everything on screen is winter kit: quilted puffer panels with real puff shading and stitching, embroidered patches with satin-stitch thread direction, woven labels, enamel zip pulls, felt cut-outs. All drawn in WebGL with shaders and SDF text. No DOM, no flat translucent rounded rectangles, no generic icon-font look.
Type: **Chango** for the title and big numbers, **Grandstander** (600–800) for everything else.
Motion: things land with weight, squash and settle (spring physics). Transitions: a jacket **zipper** closing and opening over the screen; a **snowball** splatting the lens and sliding off; **frost** creeping in from the edges; an **iris** in the shape of a mitten.

## Controls
| | Keyboard + mouse | Gamepad | Touch |
|---|---|---|---|
| Move / look | WASD / mouse | sticks | left thumb anywhere on the left / swipe the rest, also with the thumb that holds a button |
| Run | Shift | L3 or LT | push the stick past its ring |
| Start ball, grab/push ball (hold), place, stick on | LMB | A | big red button; when dressing, tap the snow or drag and press it |
| Lift / set down | E | X | its own button, shown when it can be used |
| Pat (hold) | RMB | RT | its own button, shown when it can be used |
| Scoop snow / pack joint | F | Y | its own button, shown when it can be used |
| Flatten crown | Q | LB | its own button, shown when it can be used |
| Shave | C | D-pad down | its own button, shown when it can be used |
| Plank ramp | R | RB | its own button, shown when it can be used |
| Decorating bag | Tab | D-pad up | button at the top, or "Dress up" beside the snowman |
| Photo (finish) | P | View | its own button, shown when it can be used |
| Pause | Esc | Menu | button at the top |

## Engineering rules
- TypeScript, three 0.187 WebGLRenderer, rapier3d-compat, `postprocessing`, `n8ao`, `troika-three-text`. No new runtime dependency without a strong reason.
- `src/core/*` is shared and owned by the lead. Read all of it first. Message the lead rather than editing it. The types are the contract.
- Stay inside your own folders. Never edit another module's files.
- No DOM elements except the one `<canvas>`. Offscreen canvases for baking textures are fine.
- Everything runs offline from `public/`. No CDN, no network at runtime. Assets must be original or OFL/CC0. Asset URLs must respect `import.meta.env.BASE_URL`.
- Budget on an RTX 4060 at 1600×900: whole frame ≤ 10 ms on high. World ≤ 1.2 M triangles in view and ≤ 400 draw calls: instance and merge. No per-frame allocation in hot paths. Total `public/` ≤ 60 MB.
- three.js colour management on; author colours as sRGB hex. Output: ACES or AgX tone mapping inside the post chain, UI drawn after it.
- Each module has its own harness page `dev/<module>.html` + `dev/<module>.ts` that shows it off alone with fakes for the others. The shared dev server is `http://127.0.0.1:5173` (already running, HMR off; reload to see changes).
- **Look at your work.** `node tools/shot.mjs http://127.0.0.1:5173/dev/<module>.html shots/<module>` captures real GPU screenshots; it can press keys, evaluate JS and take several frames. Open the PNGs, criticise them hard against this document, fix, repeat.
- Blender 5.2: `blender -b --factory-startup -P script.py`. Keep generator scripts in `tools/blender/`. Export GLB, Y up, metres, −Z/+Z facing as stated in the task.
- Files ≤ ~600 lines each; split by responsibility. Comments only where the reason is not obvious.
- `npx tsc --noEmit` must be clean for your files. Do not run git commands. Stop only processes you started. The machine has 16 GB RAM shared by everyone: one Blender or one Chrome at a time per person.
