"""Tileable surface textures. <name>_a.webp: albedo, alpha = how much the vertex tint applies (0 on chips, rust).
<name>_n.png: RG tangent normal, B roughness. Grain runs along U (image x). 1 tile = 1 m unless the runtime scales it."""
import os

import bpy
import numpy as np

from kit import OUT_TEX, lin

S = 1024


def spec(seed, beta=1.8, ax=1.0, ay=1.0, lo=1, hi=400, n=S):
    """tileable spectral noise, mean 0 std 1. ax>1 stretches along x."""
    r = np.random.default_rng(seed)
    f = np.fft.fft2(r.standard_normal((n, n)))
    ky, kx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n, indexing='ij')
    k = np.sqrt((kx * ax) ** 2 + (ky * ay) ** 2)
    f *= np.where((k >= lo) & (k <= hi), 1 / np.maximum(k, 1) ** beta, 0)
    g = np.real(np.fft.ifft2(f))
    return (g - g.mean()) / g.std()


def warp(img, dx, dy):
    n = img.shape[0]
    y, x = np.meshgrid(np.arange(n), np.arange(n), indexing='ij')
    fx, fy = (x + dx) % n, (y + dy) % n
    x0, y0 = np.floor(fx).astype(int) % n, np.floor(fy).astype(int) % n
    tx, ty = fx - np.floor(fx), fy - np.floor(fy)
    x1, y1 = (x0 + 1) % n, (y0 + 1) % n
    return (img[y0, x0] * (1 - tx) + img[y0, x1] * tx) * (1 - ty) + (img[y1, x0] * (1 - tx) + img[y1, x1] * tx) * ty


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def srgb(l):
    l = np.clip(l, 0, 1)
    return np.where(l <= 0.0031308, l * 12.92, 1.055 * l ** (1 / 2.4) - 0.055)


def save(name, arr, fmt='WEBP', q=88):
    arr = arr.copy()
    h, w = arr.shape[:2]
    if arr.shape[2] == 3:
        arr = np.concatenate([arr, np.ones((h, w, 1))], 2)
    if fmt == 'WEBP':
        arr[..., 3] = 4 / 255 + arr[..., 3] * 251 / 255      # libwebp throws away colour under alpha 0
    im = bpy.data.images.new(name, w, h, alpha=True)
    im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(np.clip(arr, 0, 1).astype(np.float32).reshape(-1))
    im.file_format = fmt
    os.makedirs(OUT_TEX, exist_ok=True)
    p = os.path.join(OUT_TEX, name + ('.webp' if fmt == 'WEBP' else '.png'))
    im.save(filepath=p, quality=q)
    print(f'[env] {name} {w}x{h} {os.path.getsize(p) // 1024} KB', flush=True)


def half(a):
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def emit(name, col, alpha, height, rough, bump):
    """col linear rgb, height in arbitrary units, bump = slope gain. Rows run upward (Blender) = +V."""
    save(name + '_a', np.concatenate([srgb(col), alpha[..., None]], 2))
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * bump
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * bump
    l = 1 / np.sqrt(1 + dx * dx + dy * dy)
    n = np.stack([-dx * l * .5 + .5, -dy * l * .5 + .5, np.clip(rough, 0.03, 1)], 2)
    save(name + '_n', half(n), 'PNG')


def g3(x):
    return np.repeat(x[..., None], 3, 2)


def woodgrain(seed):
    y = np.linspace(0, 1, S, endpoint=False)[:, None]
    w = spec(seed, 2.2, 9, 1, 1, 60)
    rings = np.sin((y * 14 + w * 0.42) * 2 * np.pi)
    fibre = spec(seed + 1, 0.55, 26, 1, 4, 512)
    return rings, fibre, w


def paint():
    rings, fibre, _ = woodgrain(3)
    brush = spec(8, 0.7, 40, 1, 6, 300)
    blot = spec(11, 1.7, 2.2, 1, 1, 50)
    chipn = spec(21, 1.15, 5, 1, 3, 260) + 0.45 * fibre
    chip = ss(2.45, 2.6, chipn)
    edge = ss(2.2, 2.45, chipn) * (1 - chip)
    lum = 0.88 + 0.035 * blot + 0.022 * brush + 0.012 * rings - 0.03 * edge
    crack = ss(1.9, 2.6, -fibre + rings * .25) * 0.5
    lum -= crack * 0.16
    wood = lin('#8a6a50')[None, None] * (0.8 + 0.12 * fibre + 0.15 * rings)[..., None]
    col = g3(lum) * (1 - chip[..., None]) + wood * chip[..., None]
    h = 0.10 * fibre + 0.10 * brush + 0.12 * rings - 1.3 * chip + 0.4 * edge - 0.8 * crack
    r = 0.52 + 0.05 * blot + 0.04 * brush + 0.3 * chip
    emit('paint', col, 1 - chip, h, r, 0.55)


def wood():
    rings, fibre, w = woodgrain(31)
    y, x = np.meshgrid(np.arange(S) / S, np.arange(S) / S, indexing='ij')
    knot = np.zeros((S, S))
    swirl = np.zeros((S, S))
    for kx, ky, kr in ((.22, .31, .030), (.71, .66, .024), (.48, .9, .018)):
        dx, dy = (x - kx + .5) % 1 - .5, (y - ky + .5) % 1 - .5
        d = np.sqrt((dx / 1.7) ** 2 + dy ** 2)
        knot = np.maximum(knot, 1 - ss(kr * .7, kr, d))
        swirl += np.exp(-(d / (kr * 2.6)) ** 2) * np.sin(d / kr * 13)
    crack = ss(1.7, 2.4, -spec(35, 0.9, 30, 1, 3, 400))
    lum = 0.72 + 0.10 * rings + 0.085 * fibre + 0.05 * w + 0.10 * swirl - 0.34 * knot - 0.42 * crack
    warm = spec(40, 2, 3, 1, 1, 30)[..., None]
    col = np.clip(lum, 0.06, 1)[..., None] * (1 + warm * np.array([0.035, 0.0, -0.04]))
    h = 0.35 * rings + 0.35 * fibre - 2.2 * crack - 0.5 * knot + .3 * swirl
    emit('wood', col, np.ones((S, S)), h, 0.78 + 0.05 * fibre - .1 * knot, 0.5)


def bark():
    w1, w2 = spec(50, 2, 2, 1, 1, 30) * 14, spec(51, 2, 2, 1, 1, 30) * 14
    a = warp(spec(52, 1.25, 5, 1, 3, 200), w1, w2)
    ridge = 1 - np.clip(np.abs(a) * 1.05, 0, 1)            # crack lines at zero crossings
    b = warp(spec(53, 1.0, 1.2, 1, 6, 200), w2, w1)
    cross = 1 - np.clip(np.abs(b) * 3.2, 0, 1)
    crack = np.clip(ridge ** 1.5 * 1.1 + 0.6 * cross ** 3, 0, 1)
    fine = spec(54, 0.6, 3, 1, 10, 500)
    h = (1 - crack) * 5 + 0.25 * fine + .4 * a
    lum = 0.10 + 0.72 * (1 - crack) + 0.07 * fine
    tone = spec(55, 1.8, 1, 1, 1, 40)[..., None]
    lichen = .6 * ss(1.5, 2.2, spec(56, 1.3, 1, 1, 3, 200)) * (1 - crack)
    col = lum[..., None] * (1 + tone * np.array([.05, .0, -.04]))
    col = col * (1 - .35 * lichen[..., None]) + lin('#a9b59a')[None, None] * .35 * lichen[..., None]
    emit('bark', col, 1 - lichen * .7, h, 0.88 - .06 * fine * 0, 0.42)


def stone():
    big, mid, fine = spec(60, 1.7, 1, 1, 1, 60), spec(61, 1.1, 1, 1, 8, 300), spec(62, .4, 1, 1, 60, 512)
    pit = ss(1.7, 2.3, spec(63, .7, 1, 1, 20, 200))
    lum = 0.7 + .07 * big + .05 * mid + .05 * fine - .22 * pit
    tone = spec(64, 1.8, 1, 1, 1, 24)[..., None]
    col = lum[..., None] * (1 + tone * np.array([.05, .01, -.05]))
    emit('stone', col, np.ones((S, S)), .5 * big + .4 * mid + .22 * fine - 1.2 * pit, .82 + .05 * mid, .5)


def metal():
    scr = spec(70, .5, 30, 1, 6, 512)
    big = spec(71, 1.6, 1, 1, 1, 60)
    rn = spec(72, 1.25, 1, 1, 2, 300)
    rust = ss(1.35, 1.8, rn)
    lum = .82 + .05 * big + .03 * scr
    rc = lin('#8f4a26')[None, None] * (0.8 + .25 * spec(73, .8, 1, 1, 8, 400))[..., None]
    col = g3(lum) * (1 - rust[..., None]) + rc * rust[..., None]
    emit('metal', col, 1 - rust, .15 * scr + .25 * big + .9 * rust + .2 * rust * spec(74, .5, 1, 1, 20, 400), .42 + .05 * scr + .06 * big + .4 * rust, .35)


def fabric():
    """stockinette knit, 16 x 16 stitches a tile, columns along U"""
    n = 16
    y, x = np.meshgrid(np.arange(S) / S * n, np.arange(S) / S * n, indexing='ij')
    w1 = spec(80, 2, 1, 1, 1, 12) * .06
    y, x = y + w1, x + np.roll(w1, 300, 0)
    v = (y % 1) - .5
    leg = np.abs(v)
    u = (x + leg * 1.15) % 1 - .5
    across = np.clip(1 - ((leg - .25) / .25) ** 2, 0, 1) ** .5
    along = np.clip(1 - (np.abs(u) / .5) ** 2.4, 0, 1)
    h = across * (.55 + .45 * along)
    fuzz = spec(81, .35, 1, 1, 60, 512)
    ply = np.sin((u * 2.2 + leg * 5) * 2 * np.pi) * across
    lum = .42 + .5 * h + .04 * fuzz + .05 * ply + .03 * spec(82, 1.6, 1, 1, 1, 30)
    emit('fabric', g3(lum), np.ones((S, S)), h * 5 + .35 * ply + .25 * fuzz, .92 - .06 * h, .32)


def gloss():
    big = spec(90, 1.8, 1, 1, 1, 40)
    peel = spec(91, .4, 1, 1, 30, 120)
    scuff = ss(1.8, 2.6, spec(92, .9, 8, 1, 4, 400))
    emit('gloss', g3(.9 + .03 * big - .08 * scuff), np.ones((S, S)), .05 * peel + .1 * big - .2 * scuff, .26 + .05 * big + .3 * scuff, .3)


def snow():
    big, mid, fine = spec(95, 1.9, 1, 1, 2, 30), spec(96, 1.2, 1, 1, 10, 120), spec(97, .15, 1, 1, 60, 512)
    n = .8 * big + .25 * mid + .16 * fine
    emit('snow', np.clip(.95 + .015 * mid + .012 * fine, 0, 1)[..., None] * np.array([1, .985, .965]), np.ones((S, S)), n, .62 + .05 * fine, .28)


def window():
    """A lit room seen through a window: curtains, wall, lamp, picture frames, a soft tree with lights. 512 x 512, v up."""
    n = 512
    y, x = np.meshgrid((np.arange(n) + .5) / n, (np.arange(n) + .5) / n, indexing='ij')
    r = np.random.default_rng(5)
    glow = np.exp(-(((x - .66) / .5) ** 2 + ((y - .56) / .5) ** 2))
    col = lin('#e8902e')[None, None] * (.42 + .95 * glow)[..., None]
    col = col * (1 + .05 * np.sin(x * 90))[..., None]                         # wallpaper stripe
    col = np.where((y < .24)[..., None], lin('#8c3f17') * (.55 + .7 * glow)[..., None], col)
    fr = (np.abs(x - .36) < .085) & (np.abs(y - .64) < .1)
    fi = (np.abs(x - .36) < .068) & (np.abs(y - .64) < .083)
    col = np.where(fr[..., None], lin('#5b2712') * 1.0, col)
    col = np.where(fi[..., None], lin('#e9b765') * (.5 + .4 * np.sin(x * 40 + y * 30))[..., None], col)
    # lamp
    sh = (np.abs(x - .68) < .045 + (.62 - y) * .42) & (y > .5) & (y < .62)
    st = (np.abs(x - .68) < .008) & (y < .5) & (y > .24)
    col = np.where(st[..., None], lin('#4a2010'), col)
    col = np.where(sh[..., None], lin('#fff0b8') * 1.6, col)
    # tree
    t = (y > .12) & (y < .6)
    ww = (.6 - y) * .36 * (1 + .18 * np.sin(y * 85))
    tree = t & (np.abs(x - .2) < ww)
    col = np.where(tree[..., None], lin('#1d4a2c') * (.6 + .4 * glow)[..., None], col)
    for i in range(26):
        ty = r.uniform(.15, .56)
        tx = .2 + r.uniform(-.9, .9) * (.6 - ty) * .33
        d = np.exp(-(((x - tx) ** 2 + (y - ty) ** 2) / .0066 ** 2))
        col += d[..., None] * lin(['#ffd36b', '#ff5a3c', '#8fe3c8', '#ffb000'][i % 4]) * 2.2
    # soft focus
    f = np.exp(-((np.fft.fftfreq(n)[:, None] ** 2 + np.fft.fftfreq(n)[None] ** 2) * n * n) / (2 * 38 ** 2))
    col = np.stack([np.real(np.fft.ifft2(np.fft.fft2(col[..., k]) * f)) for k in range(3)], 2)
    # curtains in front, sharp
    for side in (0, 1):
        cx = x if side == 0 else 1 - x
        ed = .2 + .06 * np.sin(np.clip(y, 0, 1) * 2.6 + .4) + .05 * (y > .4) * (y - .4)
        fold = .62 + .38 * np.sin(cx * 120 + 3 * np.sin(y * 5)) * (1 - cx)
        m = ss(.012, 0, cx - ed)[..., None]
        c = np.stack([.95 * fold ** .55, .50 * fold ** .95, .20 * fold ** 1.5], 2) * (.62 + .38 * y)[..., None]
        col = col * (1 - m) + c * m
    val = ss(.86, .87, y + .012 * np.sin(x * 50))
    col = col * (1 - val[..., None]) + lin('#f2b45c') * (.75 + .25 * np.sin(x * 130))[..., None] * val[..., None]
    save('window_a', srgb(np.clip(col, 0, 1)), 'WEBP', 90)


def smoke():
    """2x2 atlas of soft puffs, alpha in A"""
    n = 256
    out = np.zeros((512, 512, 4))
    y, x = np.meshgrid((np.arange(n) + .5) / n * 2 - 1, (np.arange(n) + .5) / n * 2 - 1, indexing='ij')
    for k in range(4):
        nz = spec(110 + k, 1.5, 1, 1, 1, 60, n)
        d = np.sqrt(x * x + y * y)
        a = ss(.98, .15, d + nz * .13) * (.75 + .12 * nz)
        light = np.clip(.8 + .12 * nz + .25 * y, 0, 1)
        oy, ox = (k // 2) * n, (k % 2) * n
        out[oy:oy + n, ox:ox + n, :3] = light[..., None]
        out[oy:oy + n, ox:ox + n, 3] = np.clip(a, 0, 1) * ss(1, .85, d)
    save('smoke', out, 'WEBP', 85)


def tracks():
    """2 x 1 atlas: rabbit group, bird foot. A = depth."""
    n = 256
    y, x = np.meshgrid((np.arange(n) + .5) / n * 2 - 1, (np.arange(n) + .5) / n * 2 - 1, indexing='ij')
    def el(cx, cy, rx, ry, a=0):
        c, s = np.cos(a), np.sin(a)
        dx, dy = x - cx, y - cy
        return ss(1.15, .7, np.sqrt(((dx * c + dy * s) / rx) ** 2 + ((-dx * s + dy * c) / ry) ** 2))
    rab = np.maximum.reduce([el(-.38, .42, .16, .34, .08), el(.38, .42, .16, .34, -.08), el(-.08, -.32, .12, .17), el(.1, -.72, .12, .17)])
    def seg(x0, y0, x1, y1, w):
        dx, dy = x1 - x0, y1 - y0
        t = np.clip(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy), 0, 1)
        return ss(w, w * .4, np.hypot(x - x0 - t * dx, y - y0 - t * dy))
    bird = np.maximum.reduce([seg(0, -.1, 0, .75, .1), seg(0, -.1, .5, .55, .1), seg(0, -.1, -.5, .55, .1), seg(0, -.1, 0, -.75, .09)])
    a = np.concatenate([rab, bird], 1)
    save('tracks', np.stack([a * 0 + .55, a * 0 + .52, a * 0 + .8, a], 2), 'WEBP', 85)


def build():
    for f in (paint, wood, bark, stone, metal, fabric, gloss, snow, window, smoke, tracks):
        f()
