"""Original tileable textures for the decoration props. System Python 3.12 + numpy + PIL.
   python tools/blender/decor/textures.py   ->  public/textures/decor/<set>_{c,n}.webp
   c = albedo multiplier (colour comes from vertex colours), alpha-free. n = OpenGL normal, blue channel kept."""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public/textures/decor')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

def noise(h, w, fx, fy, falloff=2.0):
    """periodic gaussian-spectrum noise, fx/fy = cycles per tile where energy peaks. ~N(0,1)"""
    f = np.fft.fft2(rng.standard_normal((h, w)))
    ky = np.fft.fftfreq(h) * h; kx = np.fft.fftfreq(w) * w
    k = np.sqrt((kx[None] / fx) ** 2 + (ky[:, None] / fy) ** 2)
    a = np.where(k > 0, np.minimum(1, k) / (1 + k ** falloff), 0)
    r = np.fft.ifft2(f * a).real
    return (r - r.mean()) / r.std()
def blur(a, s):
    h, w = a.shape
    ky = np.fft.fftfreq(h); kx = np.fft.fftfreq(w)
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * s) ** 2 * (kx[None] ** 2 + ky[:, None] ** 2))).real
def norm01(a): return (a - a.min()) / (a.max() - a.min())
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def cavity(h, s, k): return np.clip(1 + (h - blur(h, s)) * k, 0, 1.25)
def save_n(name, h, strength, q=88):
    """h in pixels of height * strength"""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5 * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5 * strength
    n = np.dstack([-dx, dy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    Image.fromarray(np.uint8(np.clip(n * .5 + .5, 0, 1) * 255 + .5)).save(f'{OUT}/{name}_n.webp', quality=q, method=6)
def save_c(name, a, q=86):
    if a.ndim == 2: a = np.dstack([a] * 3)
    Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255 + .5)).save(f'{OUT}/{name}_c.webp', quality=q, method=6)
def lerp(a, b, t): return np.asarray(a) * (1 - t[..., None]) + np.asarray(b) * t[..., None]

def knit():
    """stockinette: 4 wales x 4 courses. Every leg is a plied yarn bent into a V; upper ends lie over the next course."""
    S, N = 768, 4
    c = S / N
    y, x = np.mgrid[0:S, 0:S].astype(float)
    H = np.full((S, S), -1.0); fib = np.zeros((S, S)); ply = np.zeros((S, S))
    grain = noise(S, S, 90, 90)
    for r in range(N):
        for k in range(N):
            jx, jy, ja = rng.normal(0, .012, 3)
            for side in (-1, 1):
                cx, cy = (k + .5 + side * .235 + jx) * c, (r + .5 + jy) * c
                dx = (x - cx + S / 2) % S - S / 2; dy = -((y - cy + S / 2) % S - S / 2)      # dy up
                a = side * (.37 + ja * .6)
                s = (dx * np.sin(a) + dy * np.cos(a)) / c; t = (dx * np.cos(a) - dy * np.sin(a)) / c
                t = t + side * .10 * (s * s)                                           # bow of the loop
                wid = .232 * np.clip(1 - np.abs(s / .88) ** 2.3, 0, 1) ** .5 + 1e-6
                e = t / wid
                m = (np.abs(e) < 1) & (np.abs(s) < .88) & (side * (dx + side * .235 * c) > -.012 * c) & (side * (dx + side * .235 * c) < .50 * c)
                h = np.sqrt(np.clip(1 - e * e, 0, 1)) * (wid / .232) * .70 - s * .20
                p = np.abs(np.sin((s * 2.7 + side * .8 * np.arcsin(np.clip(e, -1, 1)) / 1.57 + .2) * np.pi))
                h = h + (p ** .55) * .20
                up = m & (h > H)
                H = np.where(up, h, H); ply = np.where(up, p, ply)
                fib = np.where(up, np.sin((s * 30 + side * e * 9) + grain * 1.3), fib)
    H = np.maximum(H, .16); H = blur(H, 1.0)
    fine = noise(S, S, 150, 150)
    H2 = H + fib * .030 + fine * .008
    save_n('knit', H2, 40)
    ao = np.clip((H - .0) / .95, 0, 1) ** .7
    a = (.22 + .78 * ao) * (.80 + .20 * ply ** .6) * (1 + .06 * fib + .02 * fine)
    save_c('knit', a)

def strokes(S, n, length, width, seed, curl=.6):
    """height of n random overlapping fibres, wrapped"""
    r = np.random.default_rng(seed); im = Image.new('L', (S * 2, S * 2), 0); d = ImageDraw.Draw(im)
    for i in range(n):
        x, y, a = r.random() * S, r.random() * S, r.random() * 6.283
        L, v = length * r.uniform(.5, 1.5), int(40 + 215 * i / n); pts = []; c = r.normal(0, curl)
        for j in range(7):
            pts.append((x, y)); x += np.cos(a) * L / 6; y += np.sin(a) * L / 6; a += c / 6
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                q = [(px * 2 + ox * 2, py * 2 + oy * 2) for px, py in pts]
                d.line(q, fill=v, width=width)
    return np.asarray(im.resize((S, S), Image.LANCZOS)).astype(float) / 255

def felt():
    S = 512; h = strokes(S, 5200, 46, 3, 3, 1.4); h = blur(h, .7); big = noise(S, S, 9, 9)
    save_n('felt', h + big * .05, 3.2); save_c('felt', np.clip(.74 + .26 * h + big * .025, 0, 1))
def weave():
    S, N = 512, 32; y, x = np.mgrid[0:S, 0:S] / S * N
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x % 1 - .5, y % 1 - .5
    over = ((ix + iy) % 4) < 2                                                       # 2/2 twill
    h = np.where(over, np.sqrt(np.clip(1 - (fx * 1.9) ** 2, 0, 1)) * (1 - .5 * fy * fy), np.sqrt(np.clip(1 - (fy * 1.9) ** 2, 0, 1)) * (1 - .5 * fx * fx) * .85)
    h = blur(h, 1.0) + noise(S, S, 120, 120) * .03
    save_n('weave', h, 5); save_c('weave', .72 + .28 * norm01(h) + noise(S, S, 5, 60) * .012)
def yarn():
    """u = along strand (1 tile = 4 twists), v = around"""
    H, W = 128, 512; y, x = np.mgrid[0:H, 0:W].astype(float)
    p = np.abs(np.sin((x / W * 4 + y / H) * np.pi * 2 / 2 * 2)); f = np.sin((x / W * 26 + y / H * 9) * 6.283 + noise(H, W, 20, 8))
    h = p ** .6 + f * .06
    save_n('yarn', h, 9); save_c('yarn', .55 + .45 * p ** .5 + f * .04)
def bark():
    S = 1024; u = noise(S, S, 11, 2.2); w = noise(S, S, 7, 5) * 7
    # ridges run along v; warp the sampling so plates break up
    yy, xx = np.mgrid[0:S, 0:S]
    base = noise(S, S, 15, 2.6, 2.6)[yy, (xx + w.astype(int)) % S]
    rid = 1 - np.abs(np.clip(base, -2, 2) / 2) ** .55                                # thin dark creases where base crosses 0
    plate = sstep(.18, .75, 1 - rid)
    cross = noise(S, S, 10, 22, 2.6); crack = sstep(.12, 0, np.abs(cross)) * sstep(.2, 1, u)
    fine = noise(S, S, 90, 26); h = plate * .9 - crack * .35 + fine * .06 + base * .05
    # lenticels: short pale horizontal dashes
    len_ = np.zeros((S, S)); r = np.random.default_rng(5)
    for _ in range(46):
        cx, cy, a, b = r.random() * S, r.random() * S, r.uniform(12, 30), r.uniform(3, 6)
        dx = (xx - cx + S / 2) % S - S / 2; dy = (yy - cy + S / 2) % S - S / 2
        len_ = np.maximum(len_, sstep(1.1, .7, np.sqrt((dx / a) ** 2 + (dy / b) ** 2)))
    h = h + len_ * .35
    save_n('bark', blur(h, .8), 11)
    t = norm01(blur(h, 1.2)); col = lerp([.46, .38, .36], [1, .94, .88], np.clip(t * 1.25 - .1, 0, 1))
    col = col * (1 - len_[..., None] * .5) + np.array([1, .9, .76]) * len_[..., None] * .5
    moss = sstep(.9, 2.0, noise(S, S, 4, 4)) * .35; col = col * (1 - moss[..., None]) + np.array([.72, .86, .6]) * moss[..., None]
    save_c('bark', col + noise(S, S, 60, 20)[..., None] * .02)
def wood():
    S = 512; y, x = np.mgrid[0:S, 0:S] / S
    g = noise(S, S, 5, .8, 3) * .35; rings = np.sin((x * 9 + g) * 6.283); pore = noise(S, S, 130, 5, 3)
    h = rings * .25 - sstep(1.2, 2.4, pore) * .8 + noise(S, S, 60, 4) * .1
    save_n('wood', h, 2.2); t = norm01(rings + pore * .22 + noise(S, S, 20, 2) * .4)
    save_c('wood', lerp([.66, .55, .46], [1, .97, .92], t) * (1 - sstep(1.3, 2.4, pore) * .3)[..., None])
def plastic():
    S = 512; f = noise(S, S, 110, 110); im = Image.new('L', (S * 2, S * 2), 0); d = ImageDraw.Draw(im); r = np.random.default_rng(4)
    for _ in range(90):
        x, y, a, L = r.random() * S * 2, r.random() * S * 2, r.normal(.5, .7), r.uniform(15, 150)
        d.line([(x, y), (x + np.cos(a) * L, y + np.sin(a) * L)], fill=int(r.uniform(50, 255)), width=1)
    s = np.asarray(im.resize((S, S), Image.LANCZOS)) / 255.
    save_n('plastic', f * .10 - s * .6 + noise(S, S, 7, 7) * .22, 1.0)
    save_c('plastic', np.clip(.62 + s * 1.2 + sstep(.5, 2, noise(S, S, 5, 5)) * .25 + f * .015, 0, 1))      # roughness (G)
def stone():
    S = 512; a, b, c = noise(S, S, 9, 9), noise(S, S, 45, 45), noise(S, S, 130, 130)
    pits = sstep(1.3, 2.2, noise(S, S, 38, 38)); h = a * .5 + b * .25 + c * .12 - pits * 1.1; save_n('stone', h, 2.0)
    col = np.full((S, S, 3), .84) + a[..., None] * .05 + c[..., None] * .03
    col = lerp(col, [1, .98, .95], sstep(1.2, 1.7, b) * .8); d = noise(S, S, 60, 60); col = lerp(col, [.42, .40, .44], sstep(1.2, 1.7, d) * .75)
    save_c('stone', col * (1 - pits * .35)[..., None])
def coal():
    """conchoidal chips: periodic voronoi cells, each a tilted shallow scoop"""
    S = 512; y, x = np.mgrid[0:S, 0:S] / S; r = np.random.default_rng(3); H = np.zeros((S, S)); R = np.zeros((S, S))
    for n, amp in ((14, 1.), (60, .45)):
        p = r.random((n, 2)); tl = r.normal(0, 1, (n, 2)); best = np.full((S, S), 9.); h = np.zeros((S, S)); g = np.zeros((S, S)); wx, wy = noise(S, S, 5, 5, 3) * .012, noise(S, S, 5, 5, 3) * .012
        for (px, py), (a, b) in zip(p, tl):
            dx = (x + wx - px + .5) % 1 - .5; dy = (y + wy - py + .5) % 1 - .5; d = dx * dx + dy * dy; m = d < best; ln = math.sqrt(n)
            h = np.where(m, (a * dx + b * dy) * ln * .55 + d * n * .5 + .10 * np.sin(np.sqrt(d) * ln * 26), h); g = np.where(m, a, g); best = np.where(m, d, best)
        H += h * amp * (60 / n) ** .5 * 14; R += g * amp
    save_n('coal', blur(H, .8) + noise(S, S, 100, 100) * .12, .42)
    save_c('coal', np.clip(.50 + R * .10 + noise(S, S, 60, 60) * .04, .15, 1))      # G doubles as roughness
def snow():
    S = 512; a, b = noise(S, S, 60, 60), noise(S, S, 16, 16); save_n('snow', a * .55 + b * .9, 1.5); save_c('snow', .95 + a * .02)
def carrot():
    """bespoke: u around, v along (0 = fat top end, image bottom)"""
    H, W = 1024, 1024; v, u = np.mgrid[0:H, 0:W].astype(float); v = 1 - v / H; u /= W
    h = noise(H, W, 5, 7) * .10; dirt = np.zeros((H, W)); pale = np.zeros((H, W)); r = np.random.default_rng(12)
    for i in range(52):                                                                     # growth creases: short arcs
        cv, cu, L, dp = r.random() ** .85, r.random(), r.uniform(.05, .22), r.uniform(.25, 1); wd = r.uniform(.0022, .0050)
        du = (u - cu + .5) % 1 - .5; bend = np.sin(du * 9 + i) * .006 + np.sin(du * 31 + i * 2) * .0012; dv = v - cv - bend
        f = np.clip(1 - (du / L) ** 2, 0, 1) ** .7
        h += (-np.exp(-(dv / wd) ** 2) * 1.0 + np.exp(-((dv - wd * 2.6) / (wd * 2.2)) ** 2) * .42 + np.exp(-((dv + wd * 2.6) / (wd * 2.2)) ** 2) * .3) * f * dp
        dirt = np.maximum(dirt, np.exp(-(dv / (wd * 1.25)) ** 2) * f * dp * .85); pale += np.exp(-((dv - wd * 2.6) / (wd * 1.8)) ** 2) * f * dp * .35
    root = np.zeros((H, W))
    for i in range(26):                                                                     # hair-root scars
        cv, cu = r.random(), r.random(); du = ((u - cu + .5) % 1 - .5); dv = v - cv
        root = np.maximum(root, np.exp(-((du / .016) ** 2 + (dv / .0032) ** 2)))
    h -= root * .8; dirt = np.maximum(dirt, root * .8)
    fl = sstep(1.6, 2.1, noise(H, W, 42, 46)) * sstep(-.3, 1.2, noise(H, W, 4, 5)); smear = sstep(.2, 2.2, noise(H, W, 5, 6)) * sstep(.55, 0, v) * .5
    fine = noise(H, W, 130, 40); h += fl * .5 + fine * .035
    save_n('carrot', blur(h, .9), 8)
    streak = noise(H, W, 60, 3, 3); col = lerp([.93, .30, .035], [1, .50, .09], norm01(noise(H, W, 5, 8) + streak * .35))
    col = lerp(col, [1, .66, .26], np.clip(pale, 0, 1) * .65); col = lerp(col, [.55, .62, .16], sstep(.09, 0, v) * .6)
    col = lerp(col, [.30, .155, .075], np.clip(dirt * .72 + fl * .9 + smear * .55, 0, .92)); save_c('carrot', col + fine[..., None] * .008)
def dots():
    """woven spots, 4x4 staggered"""
    S = 512; y, x = np.mgrid[0:S, 0:S] / S * 4; m = np.zeros((S, S))
    for ox, oy in ((0, 0), (.5, .5)):
        d = np.hypot((x + ox) % 1 - .5, (y + oy) % 1 - .5); m = np.maximum(m, sstep(.185, .165, d))
    w = np.asarray(Image.open(f'{OUT}/weave_c.webp').convert('L')) / 255.
    save_c('dots', lerp([1, 1, 1], [.17, .05, .16], m) * (w / w.max())[..., None])
def feather():
    """overlapping rounded feathers, tips down the image, barbs in V"""
    S, N = 512, 6; c = S / N; y, x = np.mgrid[0:S, 0:S].astype(float); H = np.full((S, S), -9.); B = np.zeros((S, S)); E = np.zeros((S, S))
    for r in range(N * 2):
        for k in range(N):
            j = rng.normal(0, .03, 2); cx, cy = (k + (r % 2) * .5 + j[0]) * c, (r * .5 + j[1]) * c
            dx = ((x - cx + S / 2) % S - S / 2) / c; dy = ((y - cy + S / 2) % S - S / 2) / c              # tip at dy = +.55
            w = .60 * np.sqrt(np.clip(1 - np.clip((dy + .1) / .72, 0, 1) ** 2.2, 0, 1)); e = np.abs(dx) / (w + 1e-6)
            m = (e < 1) & (dy > -.75); h = (dy * .8 - e ** 3 * .16 - np.abs(dx) * .12) + .05 * np.exp(-(dx / .02) ** 2); up = m & (h > H)
            H = np.where(up, h, H); B = np.where(up, np.sin((dy * 1.0 - np.abs(dx) * 1.3) * 62), B); E = np.where(up, np.clip(e ** 5 + sstep(.45, .62, dy), 0, 1), E)
    fine = noise(S, S, 90, 60); save_n('feather', blur(H, 1.0) + B * .012 + fine * .006, 26)
    save_c('feather', np.clip(.80 + B * .05 + E * .14 - sstep(-.05, -.35, H) * .3 + fine * .03, 0, 1))
def straw():
    S = 256; g = noise(S, S, 40, 1.5, 3); save_n('straw', g, 1.6); save_c('straw', .84 + g * .06)

if __name__ == '__main__':
    fs = [knit, felt, weave, yarn, bark, wood, plastic, stone, coal, snow, carrot, dots, feather, straw]
    for f in fs:
        if len(sys.argv) < 2 or f.__name__ in sys.argv[1:]: f(); print(f.__name__)
