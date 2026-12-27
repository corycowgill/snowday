# Snow Big Deal

Build the biggest, best-dressed snowman you can before the sun wins. three.js + Rapier + Blender, all in one WebGL canvas.

**Play it now: https://corycowgill.github.io/snowday/** (desktop, iPhone, iPad, Android; keyboard and mouse, touch, or an Xbox controller)

![Title screen](docs/screens/title.png)

- **Play locally:** double-click `play.bat`, or `npm run build && npm run preview`. Needs a real GPU; Chrome recommended.
- **On an iPhone:** hold it sideways. Share > Add to Home Screen makes it full screen.
- **Xbox controller:** plug in or pair it and press any button. It rumbles in Chrome and Edge.
- **Develop:** `npm run dev`, then http://127.0.0.1:5173/ (`?debug` exposes `window.__game` in builds).
- **Check:** `npm test`, `node tools/playthrough.mjs`, `node tools/mechanics.mjs`, `node tools/touch.mjs` (fingers), `node tools/pad.mjs` (Xbox pad), `node tools/iphone.mjs` (Safari's engine); all take a URL.
- `docs/DESIGN.md` is the design bible (controls included); `docs/notes-*.md` covers each module.
- `dist/` is static and can be hosted anywhere.
