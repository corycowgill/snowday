"""Built things in the yard, part 2: swing set, clothesline, sled, bench, decoration crate, ramp plank."""
import math

import numpy as np

from carp import CREAM, MARI, SPRUCE, TOMATO
from kit import TAU, Asset, Part, box, extrude, grid, lathe, lin, merge, plank, rock, tube
from snow import clump, icicles, snow_on
from yard import IRON

MINT, BLUSH = '#bdebe0', '#ffc3a8'


def swing():
    A = Asset('swing', 22)
    hx, H = 1.52, 2.05
    x = np.linspace(-hx - .22, hx + .22, 9)
    A.add(tube(np.stack([x, 0 * x, H + .02 * np.cos(x)], 1), .062, 12, lump=.08), 'paint', '#d8543a')
    for s in (-1, 1):
        for y in (-1, 1):
            A.add(tube([[s * (hx + .1), y * .5, -.15], [s * hx, y * .05, H + .02]], .05, 10, lump=.08), 'paint', '#d8543a', .06)
        A.add(tube([[s * (hx + .06), -.33, .72], [s * (hx + .06), .33, .72]], .035, 8), 'paint', CREAM, .05)
        q = np.linspace(0, TAU * 3, 34)
        A.add(tube(np.stack([s * hx + np.linspace(-.06, .06, 34), np.cos(q) * .085, H + np.sin(q) * .085], 1), .012, 5), 'fabric', '#d9b982')
    for x in (-.72, .72):
        A.anchor('seat', (x, 0, H - .06))
        for s in (-1, 1):
            A.add(lathe([(.02, -.03), (.03, 0), (.02, .03)], 8).rot('y', math.pi / 2).move(x + s * .22, 0, H - .062), 'metal', IRON)
    snow_on(A, .085, .024, 1500, .35, minz=1.8, sag=.2, seed=4, lump=.6)
    snow_on(A, .05, .02, 260, .3, minz=.65, zmax=-.1, seed=4)
    for x, y in ((-1.6, -.5), (-1.6, .5), (1.6, -.5), (1.6, .5)):
        A.add(clump(.5, .45, .34, int(x * 10 + y * 4 + 60), 5).move(x, y, .0), 'snowcap', support=False)
    A.ao(.3, 14)
    A.export()


def swing_seat():
    """origin = pivot on the beam"""
    A = Asset('swing_seat', 23)
    L = 1.5
    A.add(box(.52, .2, .035, .012, 1).move(0, 0, -L), 'paint', MARI)
    for s in (-1, 1):
        A.add(tube([[s * .22, 0, 0], [s * .222, 0, -L * .5], [s * .215, 0, -L + .015]], .011, 6, cap=False), 'fabric', '#d9b982')
        A.add(rock(.04, .04, .05, 3, 1, .1).move(s * .215, 0, -L - .035), 'fabric', '#d9b982')
        A.add(rock(.034, .034, .06, 3, 1, .1).move(s * .222, 0, -.03), 'fabric', '#d9b982')
    snow_on(A, .085, .018, 500, .5, minz=-L - .1, zmax=-L - .9, region=(-.3, -.12, .3, .12), seed=5, lump=.45, sag=.1)
    A.ao(.2, 14)
    A.export()


def cloth(L, R, ztop, H, nu, nv, seed, th=.012, fold=.02):
    """closed frozen-cloth panel hanging from ztop; L(v), R(v) = side x at depth v 0..1"""
    def side(s):
        def f(u, v):
            x = L(v) * (1 - u) + R(v) * u
            y = fold * np.sin(u * 9 + seed + 1.2 * v) * (.3 + .7 * v) + fold * 1.6 * np.sin(v * 3 + seed) * v
            e = np.minimum(np.minimum(u, 1 - u) * 6, np.minimum(v, 1 - v) * 9)
            return np.stack([x, y + s * th * np.clip(e, 0, 1) ** .5, ztop - v * H + 0 * u], -1)
        return f
    out = []
    for s in (-1, 1):
        p = grid(side(s), nu, nv, 1)
        if p.N[:, 1].mean() * s < 0:
            p.F = p.F[:, ::-1]; p.N = -p.N
        p.UV = np.stack([p.V[:, 2], p.V[:, 0]], 1)
        p.C[:, 3] = np.clip((ztop - p.V[:, 2]) * .35, 0, 1)
        out.append(p)
    return merge(out)


def clothesline():
    A = Asset('clothesline', 24)
    hx, H = 2.35, 1.72
    for s in (-1, 1):
        A.add(box(.11, .11, H + .25, .02).move(s * hx, 0, (H - .25) / 2 + .05), 'paint', CREAM, .05)
        A.add(box(.09, 1.0, .09, .016).move(s * hx, 0, H), 'paint', CREAM, .05)
        for y in (-1, 1):
            A.add(box(.05, .42, .05, .01).rot('x', y * .8).move(s * hx, y * .2, H - .2), 'paint', CREAM, .05)
            A.add(tube([[s * hx, y * .42, H + .04], [s * hx, y * .42, H + .08]], .012, 6), 'metal', IRON)
    line = lambda x: H + .07 - .11 * (1 - (x / hx) ** 2)
    xs = np.linspace(-hx, hx, 19)
    for y in (-.42, .42):
        A.add(tube(np.stack([xs, 0 * xs + y, line(xs)], 1), .008, 5, cap=False), 'fabric', '#e6dcc6', support=False)

    def hang(parts, x, y, color, stripes=None, pegs=(-.15, .15), hem=None):
        z = line(x)
        for p in parts:
            if stripes:
                c2, per = stripes
                m = (np.floor((p.V[:, 2] - p.V[:, 2].min()) / per) % 2)[:, None]
                p.C[:, :3] *= lin(color) * (1 - m) + lin(c2) * m
                A.add(p.move(x, y, z), 'fabric', support=False)
            else:
                A.add(p.move(x, y, z), 'fabric', color, support=False)
        for q in pegs:
            for s in (-1, 1):
                A.add(box(.012, .012, .085, .003).rot('x', s * .12).move(x + q, y + s * .015, line(x + q) - .012), 'wood', '#d9a56c', .1)
        for a, b, hz in hem or ():
            icicles(A, (x + a, y, z - hz), (x + b, y, z - hz), .05, .02, .1, int(x * 30 + 80), 5, .5)
    f = lambda k: (lambda v: 0 * v + k)
    y = -.42
    # long johns
    hang([cloth(lambda v: -.2 - .02 * v, lambda v: .2 + .02 * v, 0, .3, 8, 5, 1),
          cloth(lambda v: -.22 - .04 * v, lambda v: -.02 - .07 * v, -.27, .62, 5, 9, 2), cloth(lambda v: .02 + .07 * v, lambda v: .22 + .04 * v, -.27, .62, 5, 9, 4)],
         -1.5, y, TOMATO, None, (-.16, .16), [(-.25, -.1, .87), (.1, .25, .87)])
    for i in range(3):
        A.add(rock(.024, .012, .024, 2, 1, 0).move(-1.5, y - .02, line(-1.5) - .06 - i * .07), 'gloss', CREAM, support=False)
    # jumper with stripes, arms frozen straight out
    hang([cloth(f(-.24), f(.24), 0, .56, 9, 14, 5, .02), cloth(lambda v: -.62 + .06 * v, f(-.2), 0, .19, 7, 5, 7, .018), cloth(f(.2), lambda v: .62 - .06 * v, 0, .19, 7, 5, 9, .018)],
         -.35, y, SPRUCE, (CREAM, .08), (-.5, -.14, .14, .5), [(-.22, .22, .54)])
    # towel, socks
    hang([cloth(f(-.27), f(.27), 0, .78, 8, 12, 11, .008, .03)], .75, y, BLUSH, ('#f2856d', .13), (-.24, .24), [(-.25, .25, .76)])
    for i, (x, c, c2) in enumerate(((1.35, MARI, TOMATO), (1.62, MARI, TOMATO), (1.95, MINT, SPRUCE))):
        leg = cloth(f(-.055), f(.055), 0, .27, 4, 9, i, .016, .006)
        foot = cloth(f(-.055), lambda v: .15 - .05 * (2 * v - 1) ** 2, -.22, .105, 6, 4, i, .017, .006)
        hang([leg, foot], x, y, c, (c2, .055), (0,))
    # back line: sheet and a pillowcase
    hang([cloth(f(-.75), f(.75), 0, .95, 16, 9, 13, .008, .035)], -.7, .42, '#cfe3ee', None, (-.7, -.2, .3, .7), [(-.7, .7, .93)])
    hang([cloth(f(-.3), f(.3), 0, .5, 8, 10, 17, .008, .025)], 1.1, .42, MARI, (CREAM, .1), (-.26, .26))
    # wicker basket below
    A.add(lathe([(.2, .1), (.25, .14), (.29, .42), (.31, .43), (.31, .46), (.27, .46), (.22, .16), (0, .15)], 20, sharp=(3, 4, 5)).scale(1.25, .85, 1).move(.35, -.75, .05), 'wood', '#c98f58')
    for z in (.18, .25, .32, .39):
        q = np.linspace(0, TAU, 41)
        r = .245 + (z - .14) * .16
        A.add(tube(np.stack([np.cos(q) * r * 1.25 + .35, np.sin(q) * r * .85 - .75, z + .05 + .012 * np.sin(q * 14 + z * 45)], 1), .016, 5, cap=False), 'wood', '#dba66b', .1)
    A.add(rock(.52, .34, .2, 5, .9, .3, 3).move(.35, -.75, .44), 'fabric', '#e8dcc0')
    snow_on(A, .075, .02, 1100, .5, minz=1.5, sag=.15, seed=7, lump=.5)
    snow_on(A, .05, .025, 300, .4, minz=.35, zmax=-.3, region=(-.1, -1.1, .8, -.4), seed=8)
    for x in (-hx, hx):
        A.add(clump(.55, .55, .4, int(x * 5 + 40), 6).move(x, 0, 0), 'snowcap', support=False)
    A.add(clump(1.1, .9, .27, 9, 7).move(.35, -.75, 0), 'snowcap', support=False)
    A.ao(.25, 12)
    A.export()


def sled():
    """toboggan at rest on its own drift, nose up"""
    A = Asset('sled', 26)
    B = Asset('b', 27)
    W, n = .42, 25
    q = np.linspace(0, 1, n + 1)
    ang = np.clip((q - .68) / .32, 0, 1) * 2.6
    st = np.concatenate([[0], np.diff(q) * 1.45])
    py, pz = -np.cumsum(st * np.cos(ang)), .17 + np.cumsum(st * np.sin(ang))
    T = np.stack([0 * py, np.gradient(py), np.gradient(pz)], 1); T /= np.linalg.norm(T, axis=1)[:, None]
    N = np.stack([0 * py, T[:, 2], -T[:, 1]], 1)
    for i in range(6):                                                          # bent boards
        b = plank(1, .072, .016, .005, n)
        k = np.clip(np.round((b.V[:, 0] + .5) * n).astype(int), 0, n)
        b.V = np.stack([(i - 2.5) * .078 + b.V[:, 1], py[k] + N[k, 1] * b.V[:, 2], pz[k] + N[k, 2] * b.V[:, 2]], 1)
        m = b.N
        b.N = np.stack([m[:, 1], T[k, 1] * m[:, 0] + N[k, 1] * m[:, 2], T[k, 2] * m[:, 0] + N[k, 2] * m[:, 2]], 1)
        fc = np.cross(b.V[b.F[:, 1]] - b.V[b.F[:, 0]], b.V[b.F[:, 2]] - b.V[b.F[:, 0]])
        if np.sum(fc * b.N[b.F].mean(1)) < 0:
            b.F = b.F[:, ::-1]
        b.UV *= 1.45
        B.add(b, 'paint' if i in (0, 5) else 'wood', TOMATO if i in (0, 5) else '#d79a5e', .08)
    for y in (-.12, -.5, -.9):
        B.add(box(W + .06, .06, .03, .008).move(0, y, .14), 'paint', TOMATO, .05)
    for s in (-1, 1):
        B.add(tube(np.stack([0 * py + s * .17, py, pz - .11 + ang * .02], 1)[:19], .014, 7), 'metal', '#c7c2cc')
        for y in (-.12, -.5, -.9):
            B.add(tube([[s * .17, y, .06], [s * .17, y, .14]], .012, 6), 'metal', '#c7c2cc')
    k = 23
    R = np.array([[-.17, py[k], pz[k]], [-.2, py[k] - .16, pz[k] - .2], [-.1, py[k] - .32, .10], [.12, py[k] - .36, .09], [.2, py[k] - .16, pz[k] - .22], [.17, py[k], pz[k]]])
    t = np.linspace(0, 5, 30)
    R = np.stack([np.interp(t, range(6), R[:, j]) for j in range(3)], 1)
    for _ in range(9):
        R[1:-1] = (R[:-2] + R[2:]) * .25 + R[1:-1] * .5
    R[1:-1, 0] += .03 * np.sin(t[1:-1] * 5)
    B.add(tube(R, .009, 6, cap=False), 'fabric', '#c99a5a')
    for m, p, su in B.parts:
        p.move(0, .5, 0).rot('x', -.13).rot('z', .1).move(0, 0, .215)
        A.parts.append([m, p, su])
    snow_on(A, .032, .016, 700, .6, region=(-.26, -.35, .26, .52), minz=.2, zmax=-.1, seed=4, lump=.8)
    A.add(clump(1.3, 2.0, .41, 12, 9).move(.05, .05, 0), 'snowcap', support=False)
    A.ao(.25, 16)
    A.export()


def bench():
    A = Asset('bench', 28)
    L = 1.55
    for i in range(4):
        A.add(box(L, .092, .03, .009, 4).move(0, -.18 + i * .108, .43 + .006 * (i % 2)), 'paint', '#3e9187', .1)
        A.add(box(L, .028, .085, .009, 4).rot('x', -.2).move(0, .235 + i * .022, .55 + i * .107), 'paint', '#3e9187', .1)
    for s in (-1, 1):
        x = s * (L / 2 - .1)
        for P, r in (([[x, -.2, -.1], [x, -.235, .1], [x, -.2, .28], [x, -.215, .42]], .022), ([[x, .3, -.1], [x, .26, .12], [x, .2, .3], [x, .2, .44], [x, .25, .65], [x, .325, .95]], .022),
                     ([[x, -.21, .415], [x, .21, .415]], .02), ([[x, .235, .68], [x, .05, .69], [x, -.18, .68], [x, -.27, .64], [x, -.255, .59], [x, -.215, .6]], .02),
                     ([[x, -.215, .42], [x, -.2, .55], [x, -.2, .68]], .017)):
            P = np.array(P, float); t = np.linspace(0, len(P) - 1, 4 * len(P))
            Q = np.stack([np.interp(t, range(len(P)), P[:, j]) for j in range(3)], 1)
            for _ in range(4):
                Q[1:-1] = (Q[:-2] + Q[2:]) * .25 + Q[1:-1] * .5
            A.add(tube(Q, r, 8), 'metal', IRON)
    snow_on(A, .15, .03, 1300, .5, region=(-.85, -.32, .85, .22), minz=.35, zmax=-.42, seed=4, lump=.55, sag=.15)
    snow_on(A, .07, .02, 500, .15, region=(-.85, .18, .85, .42), minz=.85, seed=5, lump=.5)
    A.add(clump(1.9, .8, .3, 12, 8).move(0, .1, 0), 'snowcap', support=False)
    A.ao(.3, 16)
    A.export()


def bauble(A, x, y, z, r, c, tilt=0):
    A.add(rock(r * 2, r * 2, r * 2, 5, 1, 0).move(x, y, z), 'gloss', c)
    A.add(lathe([(r * .28, 0), (r * .28, r * .3), (0, r * .32)], 9, sharp=(1,)).move(0, 0, r * .9).rot('x', tilt).move(x, y, z), 'metal', '#e0b04c')


def decor_crate():
    A = Asset('decor_crate', 30)
    hx, hy, H, z0 = .5, .355, .56, .1
    c1 = '#e39a2b'
    for i in range(6):
        A.add(box(hx * 2 - .02, .11, .025, .006).move(0, -hy + .06 + i * .118, z0 + .02), 'wood', '#a5714f', .1)
    for s in (-1, 1):
        for i in range(4):
            z = z0 + .075 + i * .138
            A.add(box(hx * 2, .024, .122, .008, 2).rot('y', A.rng.uniform(-.008, .008)).move(0, s * hy, z), 'paint', c1, .09)
            A.add(box(.024, hy * 2 - .03, .122, .008).move(s * hx, 0, z), 'paint', c1, .09)
        for t in (-1, 1):
            A.add(box(.06, .06, H, .012).move(s * (hx - .045), t * (hy - .045), z0 + H / 2), 'wood', '#b47a50', .06)
            A.add(box(.075, .026, H + .01, .009).move(s * (hx - .04), t * (hy + .023), z0 + H / 2), 'paint', CREAM, .05)
        q = np.linspace(0, math.pi, 11)                                          # rope handles
        A.add(tube(np.stack([s * (hx + .02 + np.sin(q) * .06), np.cos(q) * .12, z0 + .42 - np.sin(q) * .07], 1), .013, 7), 'fabric', '#d9b982')
    st = [(math.sin(a) * r, math.cos(a) * r) for a, r in ((-i * TAU / 10, (.135 if i % 2 == 0 else .062)) for i in range(10))]
    A.add(extrude(st, .012, .003).move(0, -hy - .015, z0 + .29), 'paint', TOMATO)
    # lid leaning on the right
    tilt = math.pi / 2 - .3
    for i in range(4):
        A.add(box(.8, .165, .022, .007).move(0, (i - 1.5) * .17, 0).rot('y', tilt).move(hx + .17, 0, .40), 'paint', c1, .1)
    for t in (-.24, .24):
        A.add(box(.06, .64, .022, .007).move(t, 0, .02).rot('y', tilt).move(hx + .17, 0, .40), 'paint', CREAM, .05)
    # contents, dropped one by one so they rest on each other
    A.add(box(hx * 2 - .05, hy * 2 - .05, .3, .02).move(0, 0, z0 + .17), 'fabric', '#6a2a30')
    r = np.random.default_rng(4)
    cols = [TOMATO, MARI, SPRUCE, MINT, BLUSH, TOMATO, '#e8dcc0', MARI]
    pts = []
    for i in range(26):
        x, y, rr = r.uniform(-.38, .38), r.uniform(-.24, .24), r.uniform(.05, .085)
        z = z0 + .36 + rr
        for (a, b, c, d) in pts:
            g = (d + rr) ** 2 - (x - a) ** 2 - (y - b) ** 2
            if g > 0:
                z = max(z, c + math.sqrt(g))
        if z > z0 + .72:
            continue
        pts.append((x, y, z, rr)); bauble(A, x, y, z, rr, cols[i % 8], r.uniform(-1.4, 1.4))
    # garland pouring over the front lip, a few baubles on the snow
    pth = np.array([[-.3, 0, z0 + .62], [-.27, -.2, z0 + .66], [-.25, -hy - .02, z0 + .60], [-.27, -hy - .07, z0 + .4], [-.33, -hy - .12, .33], [-.45, -hy - .28, .27], [-.2, -hy - .42, .27], [.1, -hy - .36, .27]])
    t = np.linspace(0, 7, 60); G = np.stack([np.interp(t, range(8), pth[:, j]) for j in range(3)], 1)
    for i, g in enumerate(G):
        for k in range(2):
            p = Part([(-.05, 0, 0), (.05, 0, 0), (.05, 0, .11), (-.05, 0, .11)], [(0, -.6, .8)] * 4, [(.53, .02), (.97, .02), (.97, .46), (.53, .46)], [(0, 1, 2), (0, 2, 3)])
            A.add(p.rot('x', r.uniform(-.9, .9)).rot('z', r.uniform(0, 6.3)).move(*(g - [0, 0, .02])), 'needles', '#ffffff', .2, support=False)
        if i % 6 == 3:
            A.add(rock(.034, .034, .034, 2, 1, 0).move(*(g + [0, -.03, .03])), 'gloss', TOMATO, support=False)
    for x, y, rr, c in ((.22, -.56, .07, TOMATO), (.4, -.66, .055, MARI), (-.62, -.5, .06, MINT)):
        bauble(A, x, y, .26 + rr * .7, rr, c, 1.2)
    A.add(clump(1.7, 1.25, .29, 21, 9).move(.05, -.2, 0), 'snowcap', support=False)
    for x, y, a, b, h in ((-.44, -.34, .2, .1, .05), (.38, -.36, .3, .07, .035), (-.5, .1, .07, .4, .04), (.1, .355, .7, .07, .045), (.5, .2, .08, .3, .04)):
        A.add(clump(a, b, h, int(x * 50 + 60), 4).move(x, y, z0 + H - .004), 'snowcap', support=False)
    A.ao(.28, 18)
    A.export()


def ramp_plank():
    """origin at the foot, 2.2 m along -Y here (+Z in glTF), 0.55 wide"""
    A = Asset('plank', 32)
    L, W = 2.2, .55
    for i in range(3):
        w = W / 3
        p = plank(L, w - .006, .042, .009, 8).rot('z', -math.pi / 2)
        p.V[:, 2] += .006 * np.sin(p.V[:, 1] * 2.2 + i)
        A.add(p.move((i - 1) * w, -L / 2, .021), 'paint', ['#3f978c', '#47a094', '#3b8f85'][i], .06)
    for i in range(8):
        y = -.17 - i * .265
        A.add(box(W - .03, .045, .02, .006).rot('z', A.rng.uniform(-.015, .015)).move(0, y, .054), 'wood', '#d19a63', .1)
        for x in (-.2, 0, .2):
            A.add(rock(.014, .014, .008, 2, 1, 0).move(x, y, .066), 'metal', '#8c8490')
    for y in (-.3, -1.1, -1.9):
        A.add(box(W - .05, .07, .035, .008).move(0, y, -.014), 'wood', '#a5714f', .1)
    for s in (-1, 1):
        A.add(box(.02, L - .02, .05, .005).move(s * (W / 2 - .003), -L / 2, .024), 'paint', TOMATO, .06)
    for y in (-L + .03, -.03):
        A.add(box(W - .02, .05, .012, .004).move(0, y, .047), 'metal', '#a9a2ad')
    rng = np.random.default_rng(3)
    for i in range(12):
        x, y = rng.choice([-1, 1]) * rng.uniform(.1, .24), -rng.uniform(.08, 2.1)
        A.add(clump(rng.uniform(.05, .14), rng.uniform(.06, .2), rng.uniform(.012, .025), i, 3).move(x, y, .042), 'snowcap', support=False)
    A.ao(.12, 16, .4)
    A.export()


def build(only=None):
    j = dict(swing=swing, swing_seat=swing_seat, clothesline=clothesline, sled=sled, bench=bench, decor_crate=decor_crate, plank=ramp_plank)
    for k, f in j.items():
        if not only or k in only:
            f()
