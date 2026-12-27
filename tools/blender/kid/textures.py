"""python textures.py : tileable fabric detail (normal rgb) plus painted scarf and snowflake patch, written to public/textures/kid."""
import os, numpy as np
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public/textures/kid'); os.makedirs(OUT, exist_ok=True)
rng = np.random.RandomState(5)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def grid(n, m=None): m = m or n; return np.meshgrid((np.arange(m) + .5) / m, (np.arange(n) + .5) / n)
def fbm(n, beta=1.6, lo=1, hi=1e9, ax=1., ay=1.):
    """Tileable spectral noise in -1..1."""
    f = np.fft.fft2(rng.normal(size=(n, n))); k = np.fft.fftfreq(n) * n; X, Y = np.meshgrid(k * ax, k * ay); r = np.hypot(X, Y)
    a = np.where((r >= lo) & (r <= hi), 1 / np.maximum(r, 1) ** beta, 0); h = np.fft.ifft2(f * a).real; return h / np.abs(h).max()
def normal(h, k):
    """height (in texels) -> OpenGL normal map; v runs up while rows run down (glTF flipY=false: +v is down the image)."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5 * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5 * k
    n = np.stack([-dx, -dy, np.ones_like(h)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)
def save(name, a, q=90): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, name + '.webp'), quality=q, method=6)
def savn(name, n, q=92): save(name, n * .5 + .5, q)

def knit(n, cx, cy):
    """Stockinette: columns of V stitches, each leg a fat twisted yarn."""
    U, V = grid(n); u = U * cx; x = (u % 1) - .5; s = np.sign(x); y = V * cy + np.abs(x) * 1.15; c = np.abs(np.abs(x) - .25) / .25
    leg = np.sqrt(np.clip(1 - c ** 2 * .96, 0, 1)); t = (y % 1); lobe = np.sqrt(np.clip(1 - ((t - .5) / .54) ** 2, 0, 1))
    ply = .5 + .5 * np.sin((y * 3.0 + s * (np.abs(x) - .25) * 9) * 2 * np.pi); h = leg * (.55 + .45 * lobe) + .07 * ply * leg
    return h + .05 * fbm(n, .7, 20)
h = knit(512, 8, 8); savn('knit_n', normal(h, 11)); save('knit_a', .42 + .58 * ss(.15, .95, h))
# puffer nylon: v = one baffle per unit, tension wrinkles radiating from the seams, soft crumple, ripstop
n = 1024; U, V = grid(n); v2 = (V * 2) % 1; e = np.minimum(v2, 1 - v2)
def ridges(k, seed):
    ph = 2 * np.pi * (U * k + .35 * np.sin(2 * np.pi * (U * 3 + seed)) + .12 * np.sin(2 * np.pi * (U * 7 + seed * 2))); amp = .55 + .45 * np.sin(2 * np.pi * (U * 5 + seed * 1.7)); return np.maximum(0, np.sin(ph)) ** 1.6 * amp
row = np.floor(V * 2); near = np.exp(-(e / .16) ** 1.3)
h = near * np.where(row == 0, ridges(26, .1), ridges(29, .6)) * 5.0 + np.exp(-(e / .33) ** 2) * np.where(row == 0, ridges(13, .3), ridges(11, .8)) * 5.5
h += fbm(n, 1.9, 3, 60, 1, .7) * 9 - 6 * np.exp(-(e / .022) ** 2) + 1.2 * np.exp(-(e / .012) ** 2) * (np.sin(U * 2 * np.pi * 90) > -.2)
rip = np.maximum(np.cos(U * 2 * np.pi * 128) ** 24, np.cos(V * 2 * np.pi * 128) ** 24); savn('puffer_n', normal(h + rip * .28, .55), 94)
# waxed canvas twill
n = 512; U, V = grid(n); tw = np.sin(2 * np.pi * (U * 64 + V * 64)); th = np.sin(2 * np.pi * (U * 64 - V * 128)) ; h = tw * .5 + th * .18 + fbm(n, .6, 12) * .8 + fbm(n, 1.8, 2, 30) * 7; savn('canvas_n', normal(h, .55))
# leather grain
h = -np.abs(fbm(n, .9, 10, 60)) * 5 + fbm(n, 1.6, 2, 20) * 4; savn('leather_n', normal(h, .55))
# hair strands along v
h = fbm(256, .7, 6, 1e9, 1, 9) * 2.4; savn('hair_n', normal(h, 1.0))
# scarf: stripes along v, garter ribs across
n = 512; U, V = grid(n); h = knit(n, 10, 18); hexc = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)]) / 255
c = np.tile(hexc('#FFEBD0'), (n, n, 1)); teal, tom = hexc('#15877B'), hexc('#F0402A')
def stripe(a, b, col): m = (V > a) & (V < b); c[m] = col
stripe(0, 8 / 18, teal); stripe(10 / 18, 11 / 18, tom); stripe(15 / 18, 16 / 18, tom)
save('scarf_c', c * (.45 + .55 * ss(.15, .95, h))[..., None]); savn('scarf_n', normal(h, 9))
# embroidered snowflake patch: satin stitch with real thread direction
n = 512; U, V = grid(n); x, y = (U - .5) * 2, (V - .5) * 2; r = np.hypot(x, y); H = np.zeros((n, n)); col = np.tile(hexc('#0F5C55'), (n, n, 1))
felt = fbm(n, .5, 25); H += felt * .8; col *= (1 + felt * .25)[..., None]; cream = hexc('#FFF1DC')
def satin(d, w, ang, cl):
    global H, col
    m = d < w; dome = np.sqrt(np.clip(1 - (d / w) ** 2, 0, 1)); t = np.sin((x * np.cos(ang) + y * np.sin(ang)) * 210 + felt * 1.5); H = np.where(m, 3 + dome * 7 + t * 1.1 * dome, H); col = np.where(m[..., None], np.array(cl) * (.80 + .16 * t + .06 * dome)[..., None], col)
def seg(ax, ay, bx, by):
    px, py, dx, dy = x - ax, y - ay, bx - ax, by - ay; t = np.clip((px * dx + py * dy) / (dx * dx + dy * dy), 0, 1); return np.hypot(px - t * dx, py - t * dy)
for k in range(6):
    a = k * np.pi / 3 + np.pi / 2; ca, sa = np.cos(a), np.sin(a)
    for rr, l in ((.36, .17), (.55, .13)):
        for sg in (-1, 1): b = a + sg * np.pi / 3; satin(seg(ca * rr, sa * rr, ca * rr + np.cos(b) * l, sa * rr + np.sin(b) * l), .038, b, cream)
    satin(seg(ca * .10, sa * .10, ca * .70, sa * .70), .046, a, cream)
satin(r, .13, .6, hexc('#FFB000')); ang = np.arctan2(y, x); m = np.abs(r - .90) < .085; t = np.sin(ang * 150); dome = np.sqrt(np.clip(1 - ((r - .90) / .085) ** 2, 0, 1))
H = np.where(m, 4 + dome * 9 + t * 1.2 * dome, H); col = np.where(m[..., None], hexc('#F0402A') * (.80 + .17 * t + .05 * dome)[..., None], col); st = (np.abs(r - .77) < .012) & (np.sin(ang * 44) > 0); col[st] = hexc('#FFB000'); H[st] += 5
save('patch_c', col, 92); savn('patch_n', normal(H, .35), 92)
print({f: os.path.getsize(os.path.join(OUT, f)) // 1024 for f in os.listdir(OUT)})
# sherpa boucle: packed curls
n = 256; U, V = grid(n); m = 9; h = np.zeros((n, n)); pts = [((i + .5 + rng.uniform(-.3, .3) + .5 * (j % 2)) / m, (j + .5 + rng.uniform(-.3, .3)) / m, rng.uniform(.7, 1.15), rng.uniform(0, 6.28)) for i in range(m) for j in range(m)]
for x0, y0, k, ph in pts:
    dx, dy = (U - x0 + .5) % 1 - .5, (V - y0 + .5) % 1 - .5; r = np.hypot(dx, dy) * m / k; b = np.sqrt(np.clip(1 - (r / .82) ** 2, 0, 1)); swirl = .16 * np.sin(np.arctan2(dy, dx) * 1 + r * 9 + ph) * b; h = np.maximum(h, b * k + swirl)
savn('sherpa_n', normal(h + .03 * fbm(n, .5, 20), 9)); save('sherpa_a', .55 + .45 * ss(.1, .8, h))
