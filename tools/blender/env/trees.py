"""Spruces (needle cards + modelled snow pillows on every bough), the bare oak, the tire swing."""
import math

import numpy as np

from kit import TAU, Asset, Part, grid, lathe, lin, merge, norm, noise3, rock, smooth_normals, tube
from snow import clump, snow_on

UP = np.array([0, 0, 1.0])
OAK = '#8b6350'


def bough_path(L, rise, droop, n=9):
    """local: x out, z up. Loaded with snow: climbs a little, sags, tip flicks up."""
    t = np.linspace(0, 1, n)
    z = L * (rise * t - droop * t ** 2.1 + 0.10 * np.clip(t - .72, 0, 1) ** 1.5 * 3)
    return np.stack([t * L * (1 - .06 * t * t), np.zeros(n), z], 1)


def card(path, w0, u, v, fold, n, bend=0.0):
    """leaf-like strip along path: 3 verts across, centre is the ridge"""
    t = np.linspace(0, 1, n + 1)
    P = np.stack([np.interp(t, np.linspace(0, 1, len(path)), path[:, k]) for k in range(3)], 1)
    V, U = [], []
    for i, tt in enumerate(t):
        for s in (-1, 0, 1):
            V.append(P[i] + np.array([0, s * w0, -abs(s) * w0 * fold * (.6 + .4 * tt)]))
            U.append((u[0] + (u[1] - u[0]) * (s * .5 + .5), v[0] + (v[1] - v[0]) * tt))
    F = []
    for i in range(n):
        for s in (0, 1):
            a = i * 3 + s
            F += [(a, a + 3, a + 4), (a, a + 4, a + 1)]
    V = np.array(V)
    p = Part(V, smooth_normals(V, np.array(F)), U, F)
    p.t = np.repeat(t, 3)
    return p


def fringe(path, h, u, n=4, y=0.0, splay=0.25, t0=.16):
    """needle curtain under a bough; tapers at both ends so it never shows a cut edge"""
    s = np.linspace(0, 1, n + 1)
    t = t0 + (1 - t0) * s
    P = np.stack([np.interp(t, np.linspace(0, 1, len(path)), path[:, k]) for k in range(3)], 1)
    V, U, F = [], [], []
    for i in range(n + 1):
        k = h * (.02 + .98 * math.sin(math.pi * min(1, .10 + .90 * s[i])) ** .7)
        V += [P[i] + [0, y, .012], P[i] + [0, y + splay * k * np.sign(y or 1), -k]]
        uu = u[0] + (u[1] - u[0]) * s[i]
        U += [(uu, .99), (uu, .99 - .43 * (.3 + .7 * k / h))]
    for i in range(n):
        a = i * 2
        F += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
    V = np.array(V)
    p = Part(V, smooth_normals(V, np.array(F)), U, F)
    p.t = np.repeat(t, 2)
    return p


def pillow(path, w, th, seed, nl=8, na=5, t0=.2, t1=.97):
    """one soft roll of snow lying along a bough: round ends, wandering edges, sides that sag over the needles"""
    s = (1 - np.cos(np.linspace(.06, .94, nl + 1) * math.pi)) / 2
    s = (s - s[0]) / (s[-1] - s[0])
    t = t0 + (t1 - t0) * s
    P = np.stack([np.interp(t, np.linspace(0, 1, len(path)), path[:, k]) for k in range(3)], 1)
    env = np.clip(1 - np.abs(2 * s - .92) ** 2.6, 0, 1) ** .5
    env[0], env[-1] = .05, .03
    rng = np.random.default_rng(seed)
    f1, f2, a1, a2 = rng.uniform(5, 9), rng.uniform(5, 9), rng.uniform(0, 6, 2), rng.uniform(.12, .3)
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    O = np.stack([-T[:, 2], 0 * t, T[:, 0]], 1) * .75 + np.array([0, 0, .3])          # mostly square to the bough, so steep ones stay covered
    V, H = [], []
    a = np.linspace(-.35, math.pi + .35, na + 1)
    for i in range(nl + 1):
        lw, rw = w * env[i] * (1 + a2 * math.sin(s[i] * f1 + a1[0])), w * env[i] * (1 + a2 * math.sin(s[i] * f2 + a1[1]))
        hh = th * env[i] * (1 + .25 * math.sin(s[i] * f2 + a1[0] * 2))
        for q in a:
            c = math.cos(q); y = c * (rw if c > 0 else lw)
            z = (math.sin(q) if q > 0 and q < math.pi else math.sin(q) * .8) * hh - abs(c) ** 2.4 * abs(y) * .5
            V.append(P[i] + np.array([0, y, 0]) + O[i] * (z + th * .30)); H.append(max(0.0, math.sin(q) * hh))
    m = na + 1
    F = []
    for i in range(nl):
        for k in range(m):
            b = (k + 1) % m
            F += [(i * m + k, i * m + b, (i + 1) * m + b), (i * m + k, (i + 1) * m + b, (i + 1) * m + k)]
    for i, o in ((0, 1), (nl, -1)):
        F += [(i * m, i * m + k + (o < 0), i * m + k + (o > 0)) for k in range(1, m - 1)]
    V, F = np.array(V), np.array(F)
    N = smooth_normals(V, F)
    if np.mean(np.sum(N * (V - np.repeat(P, m, 0)), 1)) < 0:
        F = F[:, ::-1]; N = -N
    p = Part(V, N, V[:, :2], F)
    p.C[:, 1] = np.clip(np.array(H) / .5, 0, 1); p.C[:, 2] = 0
    p.t = np.repeat(t, m)
    return p


def pine(name, H, R, z0, seed, whorl=.5, lod=0, chub=1.0):
    A = Asset(name, seed)
    r = A.rng
    zs, z = [], z0
    while z < H * .955:
        f = (z - z0) / (H - z0)
        zs.append((z, f)); z += whorl * (1 - .52 * f) * r.uniform(.88, 1.12)
    lean = np.array([r.uniform(-.1, .1), r.uniform(-.1, .1)])
    trunk = np.stack([lean[0] * np.linspace(0, 1, 9) ** 2, lean[1] * np.linspace(0, 1, 9) ** 2, np.linspace(-.25, H, 9)], 1)
    tr = np.linspace(1, .08, 9) ** .9 * H * .026
    tr[0] *= 1.5
    A.add(tube(trunk, tr, 6 if lod else 10, cap=False, lump=.15, seed=seed), 'bark', '#6b3f2e')
    # dark core so no daylight leaks through the middle
    core = lathe([(R * (.05 if lod else .10) * (1 - k) ** .8 + .01, z0 + .15 + (H * .9 - z0) * k) for k in np.linspace(0, 1, 5)], 7)
    A.add(core, 'bark', '#0a2a26')
    a0 = 0
    for wi, (z, f) in enumerate(zs):
        n = int(round((9.5 if not lod else 6.5) * (1 - .55 * f) * min(1, .8 + .1 * R)))
        a0 += 2.4
        # inner skirt of hanging needles: hides the trunk, gives the crown its depth
        Rk = R * ((1 - f) ** .82 * .97 + .055); m = 7 if lod else 9
        ph = r.uniform(0, 6)
        sk = grid(lambda u, v: np.stack([np.cos(u * TAU + ph) * Rk * (.08 + .52 * v), np.sin(u * TAU + ph) * Rk * (.08 + .52 * v), z + .12 + .05 * np.sin(u * TAU * 3) - Rk * (.02 + .34 * v * v) - v * .16], -1), m, 1)
        sk.UV = np.stack([.505 + .49 * (np.round(sk.UV[:, 0] * m) % 2), .99 - .42 * sk.UV[:, 1]], 1)
        sk.N = norm(norm(sk.V * [1, 1, 0]) * .8 + UP * .5)
        sk.C[:, :3] = (.20 + .34 * (np.linalg.norm(sk.V[:, :2], axis=1) > Rk * .3))[:, None] * np.array([1, 1.02, 1.05])
        sk.C[:, 3] = .04
        A.add(sk, 'needles')
        for k in range(n):
            L = R * chub * ((1 - f) ** .82 * .97 + .055) * r.uniform(.84, 1.1)
            if f < .06:
                L *= .86
            az = a0 + (k + r.uniform(-.28, .28)) / n * TAU
            zz = z + r.uniform(-.5, .5) * whorl * .55
            rise = .15 + .40 * f ** 2 + r.uniform(-.07, .07)
            droop = (.46 - .25 * f) * r.uniform(.8, 1.2)
            path = bough_path(L, rise, droop)
            wide = L * (.33 + .1 * f) + .05
            parts = []
            c = card(path, wide, (0.0, .5), (.01, .99), .34, 2 if lod else 4)
            parts.append((c, 'needles'))
            if not lod:
                for sd in (-1, 1):                                       # side sprays fill the fan
                    sp = path * np.array([.8, 1, .8])
                    q = card(sp, wide * .72, (0.02, .48), (.03, .99), .25, 3)
                    q.rot('x', sd * .22).rot('z', sd * r.uniform(.38, .55)).move(0, 0, -.05 - .02 * L)
                    parts.append((q, 'needles'))
            u0 = r.choice([0, .12]) + .5
            fr = fringe(path, (.17 + .18 * L), (u0, u0 + min(.38, .2 + L * .1)), 2 if lod else 5, 0.0, r.uniform(-.3, .3))
            parts.append((fr, 'needles'))
            if not lod and L > .8:
                for sd in (-1, 1):
                    parts.append((fringe(path * [.95, 1, 1] + [0, 0, -wide * .16], .12 + .13 * L, (.53, .92), 3, sd * wide * .5, .35), 'needles'))
            if r.random() < (.9 if not lod else .85):
                th = (.05 + .055 * L) * r.uniform(.8, 1.3)
                parts.append((pillow(path, wide * (.40 if not lod else .55), th, int(r.integers(1e9)), 6 if not lod else 2, 4 if not lod else 2, r.uniform(.12, .3), r.uniform(.84, .98)), 'snowcap'))
                if not lod and L > .7:
                    for sd in (-1, 1):
                        if r.random() < .55:
                            q = pillow(path * np.array([.72, 1, .76]), wide * .24, th * .75, int(r.integers(1e9)), 4, 4, .4, r.uniform(.85, 1))
                            q.rot('x', sd * .15).rot('z', sd * r.uniform(.36, .5)).move(0, 0, -.035)
                            parts.append((q, 'snowcap'))
            for p, m in parts:
                t = p.t
                p.rot('z', az).move(lean[0] * (zz / H) ** 2, lean[1] * (zz / H) ** 2, zz)
                rad = norm(p.V * [1, 1, 0])
                dist = np.linalg.norm(p.V[:, :2], axis=1)
                if m == 'needles':
                    p.N = norm(rad * .75 + UP * .55 + p.N * np.sign(p.N[:, 2:3] + .01) * .45)
                    shade = np.clip(.16 + .95 * (dist / (R * ((1 - f) ** .82 * .97 + .1))) ** 1.25, .12, 1.12) * (.8 + .2 * f)
                    tone = r.uniform(.82, 1.16)
                    p.C[:, :3] = np.clip(shade[:, None] * tone * np.array([1, 1, 1]) * (1 + r.uniform(-.08, .08, 3)), 0, 1)
                    p.C[:, 3] = np.clip(t ** 1.6 * L * .4, 0, 1)
                else:
                    p.C[:, 0] = np.clip(.45 + .6 * (dist / max(.2, L)), .4, 1)
                    p.C[:, 3] = np.clip(t ** 1.6 * L * .4, 0, 1)
                A.add(p, m)
            if not lod and L > R * .55 and r.random() < .35:
                tip = path[-3]
                A.anchor('bough', [math.cos(az) * tip[0], math.sin(az) * tip[0], zz + tip[2]])
    # crown: upright tufts and a dollop
    top = np.array([lean[0], lean[1], H * .93])
    for k in range(3 if lod else 6):
        p = card(np.array([[0, 0, 0], [.05, 0, .25], [.07, 0, .5]]) * H / 7, .16 * H / 7, (.53, .97), (.02, .47), .2, 1)
        p.rot('z', k * TAU / (3 if lod else 6) * 1.02).move(*top)
        p.N = norm(p.V * [1, 1, 0] * 3 + UP)
        p.C[:, 3] = .3
        A.add(p, 'needles')
    A.add(clump(.2 * H / 7, .2 * H / 7, .16 * H / 7, seed, 2 if lod else 4).move(top[0], top[1], H * .985), 'snowcap')
    # snow piled at the skirt
    A.export()


def limb(A, P, r, sides, sd):
    P = np.asarray(P, float)
    A.add(tube(P, r, sides, cap=sides > 4, lump=.12 if sides > 5 else 0, seed=sd), 'bark', OAK, .06)


def ridge(A, P, r, thick, seed, sides=5):
    """snow line along the top of a limb, only where it is flat enough"""
    P = np.asarray(P, float)
    T = norm(np.gradient(P, axis=0))
    flat = np.sqrt(np.clip(1 - T[:, 2] ** 2, 0, 1))
    rng = np.random.default_rng(seed)
    k = np.clip((flat - .5) / .35, 0, 1) * rng.uniform(.65, 1.2, len(P))
    k[0] *= .3; k[-1] *= .25
    if k.max() < .3:
        return
    side = norm(np.cross(T, UP))
    V, H, m = [], [], sides + 1
    r = np.full(len(P), r) if np.isscalar(r) else np.asarray(r)
    for i in range(len(P)):
        w = (r[i] * 1.02 + .012) * min(1, k[i] * 1.6) + .001
        h = (thick * .7 + r[i] * .55) * k[i]
        for q in np.linspace(-.12, math.pi + .12, m):
            z = max(-.3, math.sin(q)) * h + r[i] * .62
            V.append(P[i] + side[i] * math.cos(q) * w + UP * z); H.append(max(0, z - r[i] * .7))
    F = []
    for i in range(len(P) - 1):
        for j in range(m - 1):
            a = i * m + j
            F += [(a, a + 1, a + m + 1), (a, a + m + 1, a + m)]
    V, F = np.array(V), np.array(F)
    N = smooth_normals(V, F)
    if N[:, 2].mean() < 0:
        F, N = F[:, ::-1], -N
    p = Part(V, N, V[:, :2], F)
    p.C[:, 1] = np.clip(np.array(H) / .5, 0, 1); p.C[:, 2] = 0
    A.add(p, 'snowcap', support=False)


def grow(A, start, d, L, r, depth, rng, sd):
    n = 7 if depth < 3 else 5
    P, D = [np.array(start, float)], norm(d)
    for i in range(n):
        wob = .30 if depth else .10
        D = norm(D + rng.normal(0, wob, 3) * (.75, .75, .55) + UP * (.10 if depth < 2 else .03) * (1 - i / n))
        P.append(P[-1] + D * L / n)
    P = np.array(P)
    end = r * (.62 if depth < 3 else .25)
    R = np.linspace(r, end, n + 1)
    if depth == 1:                                                         # collar where a main limb leaves the trunk
        R = R * (1 + .75 * np.exp(-np.linspace(0, L, n + 1) / .26))
    limb(A, P, R, [14, 12, 7, 5, 3][min(4, depth)], sd)
    if depth:
        ridge(A, P, R, [0, .085, .06, .04, .026][min(4, depth)], sd, 5 if depth < 3 else 3)
    if depth == 4:
        return P
    kids = [5, 4, 4, 2][depth]
    for k in range(kids):
        t = 1.0 if k == 0 else rng.uniform(.42, .97)
        i = min(n - 1, int(t * n)); b = P[i] * (1 - (t * n - i)) + P[i + 1] * (t * n - i) if t < 1 else P[-1]
        rr = np.interp(t, np.linspace(0, 1, n + 1), R)
        T = norm(P[min(n, i + 1)] - P[i])
        x = norm(np.cross(T, UP + rng.normal(0, .1, 3)))
        a = k * 2.4 + rng.uniform(-.5, .5)
        o = x * math.cos(a) + np.cross(T, x) * math.sin(a)
        spread = .3 if k == 0 else rng.uniform(.75, 1.1)
        nd = norm(T * math.cos(spread) + o * math.sin(spread))
        if nd[2] < -.1:
            nd[2] *= -.4
        grow(A, b, nd, L * rng.uniform(.62, .8), rr * (.86 if k == 0 else rng.uniform(.5, .66)), depth + 1, rng, sd * 7 + k + 1)
    return P


def oak():
    A = Asset('oak_bare', 11)
    rng = np.random.default_rng(23)
    # trunk with flared roots
    n = 12
    zz = np.linspace(-.3, 2.15, n)
    P = np.stack([.10 * np.sin(zz * 1.1), .07 * np.cos(zz * .9) - .07, zz], 1)
    R = .27 + .17 * np.exp(-np.clip(zz, 0, 9) * 2.2) + .02 * np.sin(zz * 3) - .03 * np.clip(zz - 1.6, 0, 1)
    p = tube(P, R, 22, cap=False, lump=.06, seed=4)
    a = np.arctan2(p.V[:, 1], p.V[:, 0])
    fl = np.exp(-np.clip(p.V[:, 2] + .1, 0, 9) * 2.4)
    p.V[:, :2] *= (1 + (.34 * np.sin(a * 5 + .7) * fl + .05 * np.sin(a * 7 + p.V[:, 2] * 1.5)))[:, None]
    p.N = smooth_normals(p.V, p.F)
    A.add(p, 'bark', OAK)
    top = P[-1]
    A.add(rock(.52, .5, .5, 5, 1, .12, 9).move(top[0], top[1], top[2] - .02), 'bark', OAK)
    # knot hole
    A.add(rock(.2, .12, .26, 4, 1, .05, 2).move(-.02, -.30, 1.45), 'bark', '#1c0f0c')
    ring = np.array([[math.cos(q) * .13 - .02, -.325 - .012 * math.cos(q * 2), 1.45 + math.sin(q) * .165] for q in np.linspace(0, TAU, 15)])
    A.add(tube(ring, .036, 7, cap=False, lump=.2), 'bark', '#94705c')
    dirs = [((.95, -.12, .50), 2.5, .19), ((-.72, .35, .85), 2.2, .19), ((.15, .85, .95), 2.1, .17), ((-.28, -.75, 1.05), 2.0, .165), ((.15, .05, 1.5), 2.2, .2)]
    sw = None
    for i, (d, L, r) in enumerate(dirs):
        q = grow(A, top - UP * (.10 + .16 * (i % 2)), d, L, r, 1, rng, 100 + i)
        if i == 0:
            sw = q
    k = sw[4]
    A.anchor('swing', [k[0], k[1], k[2] - .1])
    # rope wound round the limb
    T = norm(sw[5] - sw[3])
    X = norm(np.cross(T, UP)); Y = np.cross(X, T)
    q = np.linspace(0, TAU * 3, 40)
    rr = .165
    A.add(tube(k + T * (np.linspace(-.05, .05, 40))[:, None] + (X * np.cos(q)[:, None] + Y * np.sin(q)[:, None]) * rr, .016, 6, cap=False), 'fabric', '#d9b982', support=False)
    tw = [1, 0, 0]
    A.add(clump(.42, .36, .12, 5, 5).move(top[0], top[1] + .02, top[2] + .22), 'snowcap', support=False)
    A.ao(.5, 10, .4)
    print('swing limb', k)
    A.export()
    return k


def torus(R, r, n=28, m=12, sq=1.0):
    a, b = np.linspace(0, TAU, n + 1), np.linspace(0, TAU, m + 1)
    c, s = np.cos(b), np.sin(b)
    q = (np.abs(c) ** 4 + np.abs(s) ** 4) ** -.25 * sq + (1 - sq)
    pr = np.stack([R + r * c * q, r * 1.15 * s * q], 1)
    V = np.stack([pr[None, :, 0] * np.cos(a)[:, None], pr[None, :, 0] * np.sin(a)[:, None], np.repeat(pr[None, :, 1], n + 1, 0)], -1).reshape(-1, 3)
    idx = np.arange((n + 1) * (m + 1)).reshape(n + 1, m + 1)
    f = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4)
    F = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    U = np.stack(np.meshgrid(a / TAU * 5, b / TAU, indexing='ij'), -1).reshape(-1, 2)
    return Part(V, smooth_normals(V, F), U, F)


def tire_swing(limb_z=3.4):
    """origin = pivot on the limb; hangs down. Tire hangs vertical, faces Y."""
    A = Asset('tire_swing', 5)
    drop = limb_z - .95
    k = np.linspace(0, 1, 9)
    zt = -drop + .36
    A.add(tube(np.stack([.004 * np.sin(k * 9), 0 * k, zt * k], 1), .019, 7, cap=False), 'fabric', '#d9b982')
    A.add(rock(.075, .07, .09, 3, 1, .1).move(0, 0, zt + .05), 'fabric', '#cfae76')
    q = np.linspace(0, TAU, 17)
    A.add(tube(np.stack([0 * q, .125 * np.cos(q), zt - .105 + .125 * np.sin(q)], 1), .019, 7, cap=False), 'fabric', '#d9b982')
    t = torus(.275, .098, 32, 14, .7).rot('x', math.pi / 2).move(0, 0, -drop)
    A.add(t, 'gloss', '#2c2733')
    for i in range(30):                                                    # tread lugs
        a = i / 30 * TAU
        for s in (-1, 1):
            from kit import box
            b = box(.05, .075, .02, .006).rot('z', s * .35).rot('y', math.pi / 2).move(.371, s * .045, 0).rot('y', a + s * .05)
            A.add(b.move(0, 0, -drop), 'gloss', '#241f2b')
    for s in (-1, 1):
        A.add(torus(.262, .009, 28, 5, 0).rot('x', math.pi / 2).move(0, s * .108, -drop), 'gloss', '#e9e0cf')
    snow_on(A, .075, .016, 700, .35, zmax=0, minz=-drop - .3, region=(-.4, -.2, .4, .2), lump=.4)
    A.ao(.3, 14)
    A.export()


def build(only=None):
    j = {
        'pine_big': lambda: pine('pine_big', 7.4, 2.45, .62, 3, .56),
        'pine_big_b': lambda: pine('pine_big_b', 7.0, 2.35, .55, 17, .6),
        'pine_small': lambda: pine('pine_small', 3.7, 1.4, .3, 8, .4, chub=1.0),
        'pine_far': lambda: pine('pine_far', 7.4, 2.4, .5, 21, .78, lod=1),
        'oak_bare': oak, 'tire_swing': tire_swing,
    }
    for k, f in j.items():
        if not only or k in only:
            f()
