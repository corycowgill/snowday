"""Built things in the yard, part 1: shed, doghouse, birdhouse, mailbox, stone wall, log pile, lamp post."""
import math

import numpy as np

from carp import CREAM, MARI, SPRUCE, TOMATO, Put, roof, siding, stones, window, wreath
from kit import TAU, Asset, Part, box, extrude, grid, lathe, rock, tube
from snow import clump, icicles, snow_on

IRON = '#3a303c'


def battens(W, x0, x1, z0, top, color, w=.2):
    """vertical board and batten; top(x) -> z"""
    n = round((x1 - x0) / w); w = (x1 - x0) / n
    for i in range(n):
        x = x0 + (i + .5) * w; h = top(x)
        W.add(box(w - .008, .03, h - z0, .006).move(x, -.01 + W.A.rng.uniform(-.004, .004), (z0 + h) / 2), 'paint', color, .12)
        if i:
            xx = x0 + i * w; h = top(xx)
            W.add(box(.045, .025, h - z0, .006).move(xx, -.03, (z0 + h) / 2), 'paint', color, .08)


def shovel(W, x, z, L=1.25, c=TOMATO):
    """hangs blade down against a wall"""
    W.add(tube([[x, -.1, z], [x + .01, -.1, z + L]], .017, 8), 'wood', '#c08a5c')
    W.add(tube([[x - .07, -.1, z + L + .07], [x + .07, -.1, z + L + .07]], .016, 8), 'gloss', c)
    for s in (-1, 1):
        W.add(tube([[x, -.1, z + L - .02], [x + s * .066, -.1, z + L + .07]], .012, 6), 'gloss', c)
    p = grid(lambda u, v: np.stack([x + (u - .5) * .4, -.10 - .05 * np.sin(v * 1.5) + .054 * (2 * u - 1) ** 2, z + .06 - v * .42], -1), 6, 5)
    q = p.copy(); q.V[:, 1] += .012; q.F = q.F[:, ::-1]; q.N = -q.N
    W.add(p, 'gloss', c); W.add(q, 'gloss', c)
    W.add(tube([[x - .2, -.12, z - .365], [x + .2, -.12, z - .365]], .009, 5), 'metal', '#b9b2bd')


def rake(W, x, z, L=1.5):
    W.add(tube([[x, -.09, z], [x - .02, -.09, z + L]], .015, 8), 'wood', '#b98256')
    W.add(tube([[x - .2, -.09, z - .02], [x + .2, -.09, z - .02]], .013, 6), 'metal', '#3f6d62')
    for i in range(9):
        a = x - .19 + i * .0475
        W.add(tube([[a, -.09, z - .02], [a, -.11, z - .08], [a, -.15, z - .12]], [.007, .006, .004], 5), 'metal', '#3f6d62')


def door_leaf(A, s, a, hy):
    D = Asset('d', 9)
    for i in range(4):
        D.add(box(.158, .035, 1.6, .007).move((i + .5) * .163, 0, .8), 'paint', '#d65638', .12)
    for z in (.12, 1.48):
        D.add(box(.65, .035, .12, .01).move(.326, -.032, z), 'paint', CREAM, .04)
        D.add(box(.3, .012, .045, .004).move(.16, -.056, z), 'metal', IRON)
    D.add(box(math.hypot(.55, 1.24), .03, .1, .01).rot('y', -math.atan2(1.24, .55)).move(.326, -.031, .8), 'paint', CREAM, .04)
    D.add(tube([[.58, -.05, .72], [.58, -.09, .74], [.58, -.09, .9], [.58, -.05, .92]], .011, 6), 'metal', IRON)
    for m, p, _ in D.parts:
        if s > 0:                                                          # mirror the right leaf
            p.V[:, 0] *= -1; p.N[:, 0] *= -1; p.F = p.F[:, ::-1]
        p.rot('z', a).move(-.25 + s * .66, -hy - .085, .22)
        A.parts.append([m, p, True])


def shed():
    A = Asset('shed', 7)
    hx, hy, H, RZ = 1.62, 1.35, 1.95, 3.0
    red, dark = '#c8472f', '#5b1f1c'
    A.add(box(hx * 2 - .06, hy * 2 - .06, H, .01).move(0, 0, H / 2), 'paint', dark)
    top = lambda x: H + (RZ - .16 - H) * (1 - abs(x) / hx)
    for yaw, y in ((0, -hy), (math.pi, hy)):
        A.add(extrude([(-hx, H - .1), (hx, H - .1), (0, RZ - .1)], .08, .01).move(0, y * .96, 0), 'paint', dark)
        battens(Put(A, 0, y, 0, yaw), -hx, hx, .12, top, red)
    for s in (-1, 1):
        battens(Put(A, s * hx, 0, 0, s * math.pi / 2), -hy, hy, .12, lambda x: H + .05, red)
        for y in (-hy, hy):
            A.add(box(.13, .13, H, .018).move(s * hx, y, H / 2 + .05), 'paint', CREAM, .04)
    F = Put(A, 0, -hy)
    stones(Put(A, -hx - .03, -hy - .02), 0, hx * 2 + .06, -.1, .22, (.4, .2), .2)
    stones(Put(A, hx + .02, -hy, 0, math.pi / 2), 0, hy * 2, -.1, .22, (.4, .2), .2)
    stones(Put(A, -hx - .02, hy, 0, -math.pi / 2), 0, hy * 2, -.1, .22, (.4, .2), .2)
    # double door, one leaf ajar with darkness behind
    A.add(box(1.34, .05, 1.62, .01).move(-.25, -hy - .035, 1.02), 'paint', '#150d14')
    door_leaf(A, -1, 0, hy)
    door_leaf(A, 1, .42, hy)
    for s in (-1, 1):
        F.add(box(.11, .08, 1.74, .014).move(-.25 + s * .72, -.05, 1.05), 'paint', CREAM, .04)
    F.add(box(1.66, .1, .13, .016).move(-.25, -.055, 1.94), 'paint', CREAM, .04)
    window(F, 0, 2.42, .42, .4, rows=2, crown=False)
    window(Put(A, hx, 0, 0, math.pi / 2), .3, 1.2, .62, .62, rows=2)
    window(Put(A, -hx, 0, 0, -math.pi / 2), 0, 1.2, .62, .62, rows=2)
    # tools
    F.add(box(.62, .04, .07, .01).move(1.14, -.05, 1.62), 'wood', '#a87450')
    shovel(F, .98, .55, 1.08, '#2f7fb8')
    rake(F, 1.34, .38, 1.35)
    F.add(tube([[-1.3, -.05, 1.62], [-1.3, -.13, 1.6]], .012, 6), 'metal', IRON)
    q = np.linspace(0, TAU * 3, 46)
    F.add(tube(np.stack([-1.3 + np.sin(q) * (.13 + .008 * q / 3), -.09 - .012 * q / 3, 1.45 + np.cos(q) * (.17 + .008 * q / 3)], 1), .015, 6), 'fabric', '#d9b982')
    F.add(lathe([(.10, 0), (.13, .02), (.15, .26), (.158, .26), (.158, .275), (.142, .275), (.12, .03), (0, .03)], 16, sharp=(1, 4, 5)).move(1.42, -.45, .2), 'metal', '#9fb0b8')
    roof(A, hy * 2 + .7, hx + .34, (hx + .34) * (RZ - H) / hx, (0, 0, RZ), math.pi / 2, course=.26)
    A.warp_all(lambda V: V + np.stack([.035 * np.sin(V[:, 2] * 1.1), 0 * V[:, 0], -.05 * np.exp(-(V[:, 1] / .7) ** 2) * np.clip((V[:, 2] - 2.1) / .9, 0, 1)], 1))
    snow_on(A, .27, .06, 3000, .4, minz=1.9, sag=.2, seed=9, lump=.45, jump=.2)
    for s in (-1, 1):
        icicles(A, (s * (hx + .3), -hy - .28, H - .30), (s * (hx + .3), hy + .2, H - .30), .13, .06, .34, 13 + s)
    for x, y, a, b, h in ((1.35, -1.55, 1.3, .8, .3), (-1.8, .2, .9, 2.8, .46), (1.85, .3, .8, 2.5, .4), (-1.5, -1.6, .9, .7, .28)):
        c = clump(a, b, h, int(x * 9 + 50), 7); c.C[:, 1] *= .6
        A.add(c.move(x, y, .02), 'snowcap', support=False)
    A.ao(.7, 16)
    A.export()


def doghouse():
    A = Asset('doghouse', 8)
    hx, hy, H, RZ = .5, .62, .62, 1.06
    A.add(box(hx * 2 - .04, hy * 2 - .04, H, .01).move(0, 0, H / 2 + .1), 'paint', '#3a2430')
    F = Put(A, 0, -hy)
    tri = lambda z: (-9, 9) if z < H + .1 else (-hx * (RZ - z) / (RZ - H - .1), hx * (RZ - z) / (RZ - H - .1))
    blue = '#4c9aa8'
    siding(F, -hx, hx, .1, RZ - .03, blue, tri, row=.12, lens=(.5, 1.1), t=.024)
    siding(Put(A, 0, hy, 0, math.pi), -hx, hx, .1, RZ - .03, blue, tri, row=.12, lens=(.5, 1.1), t=.024)
    for s in (-1, 1):
        siding(Put(A, s * hx, 0, 0, s * math.pi / 2), -hy, hy, .1, H + .1, blue, row=.12, lens=(.6, 1.3), t=.024)
        for y in (-hy, hy):
            A.add(box(.075, .075, H, .012).move(s * hx, y, H / 2 + .1), 'paint', CREAM, .04)
    q = np.linspace(0, math.pi, 13)
    arch = lambda r, zb: [(-r, zb), (r, zb)] + [(math.cos(a) * r, .43 + math.sin(a) * r) for a in q]
    F.add(extrude(arch(.29, .1), .03, .01).move(0, -.03, 0), 'paint', CREAM)
    F.add(extrude(arch(.225, .1), .02, .003).move(0, -.042, 0), 'paint', '#1a1018')
    F.add(rock(.4, .12, .1, 4, .8, .2, 4).move(0, -.05, .28), 'fabric', TOMATO)
    # bone sign
    F.add(box(.2, .025, .055, .008).move(0, -.055, .80), 'paint', CREAM)
    for sx in (-1, 1):
        for sz in (-1, 1):
            F.add(rock(.06, .035, .06, 3, 1, 0).move(sx * .1, -.055, .80 + sz * .026), 'paint', CREAM)
    roof(A, hy * 2 + .3, hx + .15, (hx + .15) * (RZ - H - .1) / hx, (0, 0, RZ + .03), math.pi / 2, TOMATO, course=.17, t=.04, barge=.1, fh=.08)
    A.add(lathe([(.15, 0), (.17, .02), (.13, .1), (.115, .1), (.12, .05), (0, .045)], 18, sharp=(2, 3)).move(.42, -hy - .32, .24), 'gloss', MARI)
    snow_on(A, .15, .035, 1500, .4, minz=.6, sag=.2, seed=3, jump=.12)
    for x, y, a, b, h, k in ((-.5, -.35, .6, .5, .3, 3), (.6, .2, .5, 1.1, .36, 5), (.42, -hy - .32, .6, .6, .25, 6)):
        A.add(clump(a, b, h, k, 6).move(x, y, 0), 'snowcap', support=False)
    for s in (-1, 1):
        icicles(A, (s * (hx + .13), -hy - .1, .60), (s * (hx + .13), hy, .60), .09, .03, .13, 3 + s)
    A.ao(.45, 16)
    A.export()


def birdhouse():
    A = Asset('birdhouse', 12)
    A.add(tube([[0, 0, -.2], [.012, 0, .7], [-.006, .004, 1.42]], [.055, .05, .046], 12, lump=.12), 'bark', '#8a5a42')
    for s in (-1, 1):
        for ax in 'xy':
            p = box(.028, .035, .24, .006).rot('y', s * .75).move(s * .08, 0, 1.36)
            A.add(p.rot('z', math.pi / 2) if ax == 'y' else p, 'wood', '#9a6a4c', .1)
    A.add(box(.36, .36, .03, .008).move(0, 0, 1.455), 'wood', '#a5714f', .05)
    z0 = 1.47
    A.add(extrude([(-.115, 0), (.115, 0), (.115, .21), (0, .335), (-.115, .21)], .24, .008).move(0, 0, z0), 'paint', MARI)
    for s in (-1, 1):
        for i in range(4):
            A.add(box(.012, .225, .05, .004).rot('y', s * .12).move(s * .12, 0, z0 + .03 + i * .052), 'paint', MARI, .12)
    F = Put(A, 0, -.12, z0)
    F.add(lathe([(.036, 0), (.052, 0), (.055, .008), (.05, .016), (.036, .016)], 18, sharp=(1, 3)).rot('x', math.pi / 2).move(0, 0, .165), 'paint', CREAM)
    F.add(rock(.075, .012, .075, 3, 1, 0).move(0, -.002, .165), 'paint', '#150d14')
    F.add(tube([[0, 0, .085], [0, -.085, .088]], .009, 7), 'wood', '#a5714f')
    for x, z in ((-.07, .06), (.07, .06)):                                    # painted hearts, CCW
        h = [(math.sin(t) ** 3 * .026, (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) * .0016) for t in np.linspace(0, TAU, 17)[:-1]]
        F.add(extrude(h[::-1], .008, .002).move(x, -.004, z), 'paint', TOMATO)
    roof(A, .37, .19, .205, (0, 0, z0 + .365), math.pi / 2, SPRUCE, course=.08, t=.018, barge=.04, fh=.035)
    p = snow_on(A, .07, .016, 900, .4, minz=1.6, sag=0, seed=3, jump=.07, lump=.4)
    for y in (-.172, -.125, .125, .172):                                                   # one soft lip along each gable edge
        lip = tube([[x, y, z0 + .365 + .030 - abs(x) * 1.079 + .024 * max(0, 1 - abs(x) / .12)] for x in (-.185, -.14, -.09, -.045, 0, .045, .09, .14, .185)], [.018, .030, .034, .035, .036, .035, .034, .030, .018], 9, lump=.12)
        lip.C[:, 1] = .1; lip.C[:, 2] = 0
        A.add(lip, 'snowcap', support=False)
    for x, w in ((-.09, .13), (.07, .17)):
        A.add(clump(w, .06, .025, int(x * 90 + 20), 3).move(x, -.152, 1.468), 'snowcap', support=False)
    top = p.V[np.abs(p.V[:, 0]) < .03][:, 2].max()
    A.anchor('perch', (0, 0, top - .012))
    for s in (-1, 1):
        icicles(A, (s * .185, -.16, z0 + .165), (s * .185, .16, z0 + .165), .05, .02, .07, 5 + s)
    A.add(clump(.42, .4, .3, 5, 5).move(0, 0, .06), 'snowcap', support=False)
    A.ao(.25, 18)
    A.export()


def mailbox():
    A = Asset('mailbox', 14)
    A.add(box(.12, .12, 1.25, .02).move(0, .06, .42), 'paint', CREAM, .05)
    A.add(box(.1, .56, .08, .016).move(0, -.1, .92), 'paint', CREAM, .05)
    A.add(box(.06, .4, .07, .012).rot('x', -.75).move(0, -.14, .75), 'paint', CREAM, .05)
    q = np.linspace(0, math.pi, 13)
    pr = [(-.13, 0), (.13, 0)] + [(math.cos(a) * .13, .15 + math.sin(a) * .13) for a in q]
    A.add(extrude(pr, .5, .012, 'x').move(0, -.12, .97), 'metal', '#2f7f78')
    A.add(extrude([(x * 1.07, z * 1.04 - .003) for x, z in pr], .035, .01, 'x').move(0, -.38, .968), 'metal', '#3a938a')
    A.add(tube([[0, -.40, 1.17], [0, -.43, 1.18], [0, -.43, 1.215]], .011, 6), 'metal', '#e0a63c')
    A.add(tube([[.142, -.2, 1.08], [.146, -.2, 1.34]], .009, 6), 'metal', TOMATO)
    A.add(box(.016, .12, .08, .005).move(.148, -.155, 1.31), 'metal', TOMATO)
    for i in range(3):                                                        # letters peeking out of a basket
        A.add(box(.012, .18, .12, .002).rot('z', .15 * i).move(-.17 - i * .016, -.1, 1.02 + i * .012), 'paint', [CREAM, '#f7c6ae', '#bdebe0'][i])
    A.add(box(.075, .24, .1, .01).move(-.175, -.1, .985), 'wood', '#a5714f')
    snow_on(A, .09, .022, 800, .45, minz=1.0, sag=0, seed=5, lump=.45)
    A.add(clump(.8, .7, .42, 4, 7).move(.03, .05, .02), 'snowcap', support=False)
    A.ao(.3, 16)
    A.export()


def stone_wall():
    A = Asset('stone_wall', 16)
    L, D = 5.9, .56
    A.add(box(L - .3, D - .22, .74, .02).move(0, 0, .3), 'stone', '#4a4150')
    for yaw, y in ((0, -D / 2 + .08), (math.pi, D / 2 - .08)):
        stones(Put(A, 0, y, 0, yaw), -L / 2, L / 2, -.12, .68, (.38, .23), .3, 0, '#ada3a4', 3, .24)
    x = -L / 2 - .04
    while x < L / 2 - .1:                                                     # flat cap stones, one missing
        w = min(A.rng.uniform(.45, .85), L / 2 + .04 - x)
        if abs(x + .9) > .35:
            A.add(rock(w * 1.02, D + .12, .14, 4, .25, .07, int(x * 50 + 999)).rot('y', A.rng.uniform(-.04, .04)).move(x + w / 2, A.rng.uniform(-.02, .02), .73), 'stone', '#bcb2b2', .16)
        x += w
    for x, y, s in ((-3.2, -.35, .34), (3.15, .2, .4), (-.9, -.62, .42), (-.5, -.55, .2)):
        A.add(rock(s, s * .8, s * .75, 4, .5, .14, int(x * 31 + 200)).move(x, y, s * .24 + .08), 'stone', '#a59bac', .2)
    snow_on(A, .17, .045, 2600, .6, minz=.3, sag=.15, seed=6, lump=.55, jump=.14)
    for x, y, a, b, h in ((-1.8, -.45, 2.4, .8, .34), (1.7, -.42, 2.2, .7, .3), (.4, .45, 4.6, .8, .36)):
        A.add(clump(a, b, h, int(x * 9 + 77), 8).move(x, y, .02), 'snowcap', support=False)
    A.ao(.45, 16)
    A.export()


def endgrain(A, x, y, z, r, s, color='#dba873', jit=.12):
    """cut face of a log, facing s*Y: rings are a radial tint, slightly dished"""
    n = 12
    q = np.linspace(0, TAU, n + 1)[:-1]
    V, C, F = [(x, y, z)], [.8], []
    for j, f in enumerate((.35, .7, .94)):
        for a in q:
            V.append((x + math.cos(a) * r * f, y + s * .003 * (j % 2), z + math.sin(a) * r * f)); C.append((.84, 1.0, .70)[j])
    for k in range(n):
        F.append((0, 1 + k, 1 + (k + 1) % n))
        for j in (0, 1):
            a, b = 1 + j * n + k, 1 + j * n + (k + 1) % n
            F += [(a, a + n, b + n), (a, b + n, b)]
    V, F = np.array(V), np.array(F)
    if s > 0:
        F = F[:, ::-1]
    e = Part(V, np.repeat([[0, s, 0.]], len(V), 0), V[:, [0, 2]] * .5 + A.rng.random(2), F)
    e.C[:, :3] = np.array(C)[:, None]
    A.add(e, 'wood', color, jit)


def log_pile():
    A = Asset('log_pile', 18)
    r = A.rng
    W, H = 2.05, 1.02
    z, row = .12, 0
    while z < H:
        x = -W / 2 + .11 + (.07 if row % 2 else 0)
        while x < W / 2 - .06:
            rr = r.uniform(.072, .102)
            if not (z > .9 and r.random() < .35):
                L, y, zz = r.uniform(.68, .8), r.uniform(-.035, .035), z + r.uniform(-.012, .012)
                A.add(tube([[x, y - L / 2, zz], [x + .008, y, zz + .005], [x, y + L / 2, zz]], rr, 10, cap=False, lump=.12, seed=int(r.integers(1e6))), 'bark', '#7a4f3c', .18)
                for s in (-1, 1):
                    endgrain(A, x, y + s * (L / 2 - .004), zz, rr, s)
            x += rr * 2 + .008
        z += .152; row += 1
    for s in (-1, 1):
        for y in (-.24, .24):
            A.add(box(.075, .075, 1.3, .014).rot('y', s * .03).move(s * (W / 2 + .06), y, .5), 'wood', '#8d6147', .1)
        A.add(box(.06, .62, .07, .012).move(s * (W / 2 + .1), 0, .95), 'wood', '#8d6147', .1)
    # chopping block with an axe
    A.add(tube([[-1.55, -.35, -.05], [-1.55, -.35, .5]], .19, 16, lump=.07), 'bark', '#7a4f3c')
    A.add(lathe([(.17, 0), (.17, .012), (0, .014)], 16, sharp=(1,)).move(-1.55, -.35, .515), 'wood', '#dba873')
    A.add(tube([[-1.52, -.36, .60], [-1.36, -.40, .80], [-1.14, -.45, 1.0]], [.017, .015, .019], 7), 'wood', '#d1955f')
    A.add(extrude([(-.03, -.1), (.035, -.09), (.03, .06), (-.03, .06)], .035, .008).rot('y', .85).move(-1.54, -.355, .59), 'metal', TOMATO)
    snow_on(A, .19, .04, 2200, .3, region=(-1.12, -.34, 1.12, .34), minz=.7, sag=.35, seed=6, lump=.5, jump=.2)
    for x, y, a, b, h in ((0, -.55, 2.2, .6, .24), (-1.55, -.35, .8, .7, .32), (1.2, .1, .6, 1.1, .36)):
        A.add(clump(a, b, h, int(x * 9 + 37), 7).move(x, y, .02), 'snowcap', support=False)
    A.ao(.35, 16)
    A.export()


def lamp_post():
    A = Asset('lamp_post', 20)
    prof = [(.17, -.1), (.17, .1), (.15, .14), (.12, .16), (.115, .34), (.13, .38), (.085, .44), (.06, .56), (.048, 1.2), (.042, 2.1), (.066, 2.13), (.066, 2.17), (.04, 2.2), (.036, 2.34), (.1, 2.42), (.13, 2.44)]
    A.add(lathe(prof, 16, sharp=(1, 5, 10, 11)), 'metal', IRON)
    for i in range(8):                                                         # fluting
        a = i / 8 * TAU
        A.add(tube([[math.cos(a) * .058, math.sin(a) * .058, .58], [math.cos(a) * .044, math.sin(a) * .044, 2.08]], .011, 5, cap=False), 'metal', IRON)
    A.add(tube([[-.24, 0, 2.08], [.24, 0, 2.08]], .016, 7), 'metal', IRON)
    for s in (-1, 1):
        A.add(rock(.05, .05, .05, 3, 1, 0).move(s * .25, 0, 2.08), 'metal', IRON)
    z0, z1, r0, r1 = 2.46, 2.86, .11, .17                                      # six-pane lantern
    A.add(lathe([(r0 - .02, z0 + .01), (r1 - .025, z1)], 6).tint('#ffd48a').sway(.31), 'bulb')
    for i in range(6):
        a = i / 6 * TAU; c, s = math.cos(a), math.sin(a)
        A.add(tube([[c * r0, s * r0, z0], [c * r1, s * r1, z1]], .012, 5), 'metal', IRON)
    A.add(lathe([(r0 + .02, z0 - .02), (r0 + .025, z0 + .02), (.02, z0 + .03)], 6), 'metal', IRON)
    A.add(lathe([(r1 + .05, z1 - .015), (r1 + .055, z1 + .015), (.1, z1 + .14), (.05, z1 + .17), (.05, z1 + .2), (.02, z1 + .23), (.03, z1 + .27), (0, z1 + .31)], 12, sharp=(1, 3)), 'metal', IRON)
    A.anchor('bulbTop', (0, 0, 2.7))
    wreath(A, (0, -.05, 1.72), .2, 5)
    q = np.linspace(0, TAU * 5, 90)                                            # fir garland up the post
    zz = np.linspace(.6, 1.5, 90)
    for i in range(0, 90, 2):
        p = Part([(-.07, 0, 0), (.07, 0, 0), (.07, 0, .15), (-.07, 0, .15)], [(0, -1, .2)] * 4, [(.53, .02), (.97, .02), (.97, .46), (.53, .46)], [(0, 1, 2), (0, 2, 3)])
        A.add(p.rot('x', .7).rot('z', q[i] + math.pi / 2).move(math.cos(q[i]) * .075, math.sin(q[i]) * .075, zz[i] - .05), 'needles', '#ffffff', .2, support=False)
    snow_on(A, .12, .022, 800, .3, minz=2.8, sag=.2, seed=5)
    snow_on(A, .035, .012, 300, .2, region=(-.3, -.06, .3, .06), minz=2.0, zmax=1.3, seed=5)
    A.add(clump(.8, .75, .45, 4, 7).move(0, 0, .0), 'snowcap', support=False)
    A.ao(.3, 16)
    A.export()


def build(only=None):
    j = dict(shed=shed, doghouse=doghouse, birdhouse=birdhouse, mailbox=mailbox, stone_wall=stone_wall, log_pile=log_pile, lamp_post=lamp_post)
    for k, f in j.items():
        if not only or k in only:
            f()
