# UI notes

Entry: `src/ui/index.ts` exports `createUI`. No DOM elements. Everything is quads over the finished frame, already in sRGB, `autoClear` off.

## How it draws

- `kit/painter.ts` is immediate mode. Widgets call `p.puffer()`, `p.text()`, `p.sprite()` and so on each frame, in back to front order. A quad is 8 RGBA32F texels in one 256x64 data texture (2048 quads at most). Neighbouring quads that share a program merge into one draw.
- Seven programs, listed in `Prog`: cloth, stitch, text, sprite, scene, photo, puffer. `createUI` waits for the three the loading screen needs. The rest, and the four wipes, compile in the background.
- Design units: at least 1920x1080, y down, `scale = min(h/1080, w/1920)`. Corner widgets stay inside 21.5:9 with a 44 unit margin.
- Fonts are Chango and Grandstander (OFL, in `public/fonts`). troika is used only to parse them and build SDF atlases. Layout is our own (`kit/text.ts`) and synchronous. A `Label` made before the fonts load lays itself out on first draw.
- Icons and the three day scenes are embroidered into a canvas atlas a few cells per frame while loading. The logo is baked to distance and height fields. Decor icons come from `public/textures/ui-decor`; a missing one falls back to a felt letter.
- `setLight` moves the lamp on all cloth with the sun.

## Contract details worth knowing

- `resize(w, h, dpr)` takes CSS pixels. Pointer and marker positions are CSS pixels too.
- `input.ok`, `input.back` and `input.nav` are edge detected here, with key repeat. Pass held state.
- `update` returns true when the UI owns the pointer: hover or drag, any wipe, pause, and every menu except the title background.
- `onAction` is muted while a wipe runs.
- The UI does not emit `closeBag`. The game already leaves decorating on back.
- `stack.balls[].y` and `joints[].y` are read as metres above ground at the centre.
- Results photo: an 8-bit texture with no colour space is taken as display-ready. Anything else is taken as linear after sampling.
- Prompts: five at most. The row slides left and shrinks to stay clear of the ball card. While decorating they are a column above the left end of the bag.
- The `back` verb is drawn as Backspace in phase `build` and Esc everywhere else, matching `src/game/input.ts`.
- Edge markers slide along the edge to stay clear of the corner cards.

## Wipes

`transition(kind, cb)`: 0.72 s in, 0.72 s out. The callback runs only after a fully covered frame has been drawn. A call made during another wipe queues. If the screen is already covered it reuses that cover, so there is one `cover` cue and one `reveal` cue for the group. If the callback throws, the screen still opens and that promise rejects. If frames stop (hidden tab), a 200 ms timer finishes the job.

## Harness

`/dev/ui.html`, parameters are listed at the top of `dev/ui.ts`. Useful ones: `phase`, `bg=bright|dark`, `case=danger|null`, `device=gamepad`, `long=1`, `t=zipper&p=0.5&dir=-1` for a frozen wipe, `run=zipper` for a live one. In the console: `bench()`, `stats()`, `m` (the model, edit it live), `acts`.

`UIExtra` adds `stats` and `pose` to the API for the harness only.
