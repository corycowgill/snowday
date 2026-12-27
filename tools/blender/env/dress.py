"""Fence panels, shrubs, reeds, stepping stones, twigs, drifts, neighbour houses, the cardinal."""
import math

import numpy as np

from carp import CREAM, MARI, PLUM, SPRUCE, TOMATO, Put, bulbs, roof, siding, window
from kit import TAU, Asset, Part, box, extrude, grid, lathe, norm, rock, smooth_normals, tube
from snow import clump, icicles, snow_on

FENCE = '#f3e4c8'


def fence(name, seed, odd):
    """2 m panel along +X from its post at x=0. z=0 ground; the runtime shears it to follow the slope."""
    A = Asset(name, seed)
    r = A.rng
    A.add(box(.115, .115, 1.32, .018).move(0, 0, .5), 'paint', FENCE, .05)
    A.add(box(.16, .16, .035, .01).move(0, 0, 1.17), 'paint', FENCE, .05)
    A.add(extrude([(-.06, 0), (.06, 0), (0, .07)], .12, .008).move(0, 0, 1.187), 'paint', FENCE)
    for z in (.36, .84):
        A.add(box(2.0, .04, .085, .01, 2).move(1.0, .035, z + r.uniform(-.006, .006)), 'paint', FENCE, .06)
    n = 11
    shape = lambda h: [(-.046, 0), (.046, 0), (.046, h - .075), (0, h), (-.046, h - .075)]
    for i in range(n):
        x = .15 + i * (1.70 / (n - 1)); h = 1.06 + r.uniform(-.02, .02); a = r.uniform(-.012, .012)
        k = odd.get(i)
        if k == 'gone':
            continue
        if k == 'broken':
            h = .72
        if isinstance(k, float):
            a = k
        p = extrude(shape(h), .026, .006).move(0, -.005, 0)
        p.rot('y', a).move(x, 0, .04 if k != 'low' else -.06)
        A.add(p, 'paint', FENCE, .09)
        tip = np.array([x + math.sin(a) * h, -.004, h + (.04 if k != 'low' else -.06)])
        q = r.uniform(.85, 1.15)
        c = lathe([(.046 * q, -.022), (.056 * q, .008), (.034 * q, .040), (0, .050 * r.uniform(.95, 1.25))], 5)
        c.scale(1, .85, 1); c.C[:, 1] = np.clip((c.V[:, 2] + .02) / .5, 0, 1); c.C[:, 2] = 0
        A.add(c.move(*(tip + [0, 0, .004])), 'snowcap', support=False)
    A.add(clump(.2, .2, .12, seed, 4).move(0, 0, 1.2), 'snowcap', support=False)
    snow_on(A, .05, .022, 170, .6, region=(.05, .022, 1.98, .09), minz=.8, zmax=-.1, seed=seed, lump=.6)
    A.ao(.2, 12, .45)
    A.export()


def shrub_red():
    """red-twig dogwood under a load of snow"""
    A = Asset('shrub_red', 41)
    r = A.rng
    for i in range(30):
        a, t = r.uniform(0, TAU), r.uniform(.15, .75)
        h = r.uniform(.55, 1.05)
        d = np.array([math.cos(a) * t, math.sin(a) * t, 1])
        P = np.array([[0, 0, -.05] + d * h * k + np.array([math.cos(a), math.sin(a), 0]) * k * k * .16 for k in np.linspace(0, 1, 5)])
        P[:, :2] += r.uniform(-.09, .09, 2)
        A.add(tube(P, np.linspace(.013, .005, 5), 5, cap=False), 'gloss', '#b5301f', .25)
        for s in (2, 3):
            q = P[s]; e = q + norm(d + r.uniform(-.7, .7, 3)) * h * .3
            A.add(tube([q, (q + e) / 2 + [0, 0, .01], e], [.007, .005, .003], 4, cap=False), 'gloss', '#c93a24', .25)
        if r.random() < .5:
            A.add(clump(.13, .11, .07, i, 2).move(*(P[-1] - [0, 0, .02])), 'snowcap', support=False)
    for x, y, a, b, h in ((0, 0, .8, .75, .5), (.3, .18, .55, .5, .36), (-.28, -.12, .6, .5, .34)):
        A.add(clump(a, b, h, int(a * 50), 5).move(x, y, 0), 'snowcap', support=False)
    for i in range(6):
        a = i * 1.05
        A.add(clump(.24, .2, .11, i + 9, 3).move(math.cos(a) * .26, math.sin(a) * .24, .56 + .1 * math.sin(i * 3)), 'snowcap', support=False)
    A.ao(.3, 12)
    A.export()


def shrub_fir():
    """low juniper cushion, mostly buried"""
    A = Asset('shrub_fir', 43)
    r = A.rng
    for i in range(46):
        a, e = i * 2.4, r.uniform(.05, 1.1)
        L, w = r.uniform(.32, .5), .15
        p = Part([(-w, 0, 0), (w, 0, 0), (w, 0, L), (-w, 0, L), (0, -.03, 0), (0, -.03, L)], [(0, -1, 0)] * 6,
                 [(.53, .01), (.97, .01), (.97, .46), (.53, .46), (.75, .01), (.75, .46)], [(0, 4, 5), (0, 5, 3), (4, 1, 2), (4, 2, 5)])
        p.rot('x', math.pi / 2 - e).rot('z', a).move(-math.sin(a) * -.12, math.cos(a) * -.12, .12 + .25 * math.sin(e))
        p.N = norm(p.V * [1, 1, .8] + [0, 0, .2])
        p.C[:, 3] = .15
        A.add(p, 'needles', '#ffffff', .2, support=False)
    for x, y, z, a, b, h in ((0, 0, .32, .62, .56, .26), (.26, .1, .22, .4, .36, .2), (-.24, .14, .2, .42, .34, .2), (0, -.25, .18, .46, .34, .17), (.02, .3, .2, .4, .3, .16)):
        A.add(clump(a, b, h, int((x + 1) * 70), 4).move(x, y, z), 'snowcap', support=False)
    for i in range(7):
        a = i * .9
        A.add(clump(.17, .14, .07, i + 30, 2).move(math.cos(a) * .42, math.sin(a) * .4, .24), 'snowcap', support=False)
    A.export()


def reeds():
    A = Asset('reeds', 45)
    r = A.rng
    for i in range(24):
        x, y, a = r.uniform(-.34, .34), r.uniform(-.24, .24), r.uniform(0, TAU)
        h, b = r.uniform(.7, 1.3), r.uniform(.03, .2)
        k = np.linspace(0, 1, 5)
        P = np.stack([x + math.cos(a) * b * k ** 2, y + math.sin(a) * b * k ** 2, -.2 + (h + .2) * k], 1)
        A.add(tube(P, np.linspace(.008, .004, 5), 5, cap=False), 'wood', '#d2a867', .18)
        if i % 2 == 0:
            d = P[-1] - P[-2]; d /= np.linalg.norm(d)
            A.add(tube([P[-1] - d * .17, P[-1] - d * .15, P[-1] - d * .02, P[-1]], [.004, .021, .021, .004], 8, cap=False), 'fabric', '#6b3f2e', .15)
            A.add(clump(.05, .05, .035, i, 1).move(*P[-1]), 'snowcap', support=False)
    for i in range(20):                                                        # bent blades
        x, y, a, h = r.uniform(-.36, .36), r.uniform(-.26, .26), r.uniform(0, TAU), r.uniform(.5, .95)
        dx, dy = math.cos(a), math.sin(a)
        p = grid(lambda u, v: np.stack([x + dx * v * v * h * .5 - dy * (u - .5) * .024 * (1 - v * .8), y + dy * v * v * h * .5 + dx * (u - .5) * .024 * (1 - v * .8), -.1 + h * np.sin(v * 1.9) * 1.0], -1), 1, 6)
        q = p.copy(); q.F = q.F[:, ::-1]; q.N = -q.N
        A.add(p, 'wood', '#dcb878', .2); A.add(q, 'wood', '#dcb878', .2)
    A.add(clump(.9, .6, .3, 4, 6).move(0, 0, 0), 'snowcap', support=False)
    A.export()


def small():
    A = Asset('step_stone', 47)
    A.add(rock(.62, .5, .3, 5, .55, .10, 4).move(0, 0, .135), 'stone', '#a79dae')
    A.ao(.2, 12); A.export()
    A = Asset('twig', 48)
    r = A.rng
    P = np.array([[-.3, 0, .02], [-.1, .03, .035], [.12, -.01, .03], [.34, .05, .05]])
    A.add(tube(P, [.012, .011, .008, .004], 6), 'bark', '#75493a')
    for i, (a, L) in enumerate(((.7, .18), (-.8, .2), (.6, .13))):
        q = P[1] * (1 - i * .4) + P[2] * i * .4
        A.add(tube([q, q + [math.cos(a) * L * .5, math.sin(a) * L * .5, .02], q + [math.cos(a) * L, math.sin(a) * L, .015]], [.007, .005, .003], 5), 'bark', '#75493a')
    A.export()
    A = Asset('drift', 49)
    c = clump(3.2, 1.3, .5, 3, 10); c.C[:, 1] *= .5
    A.add(c, 'snowcap', support=False); A.export()


def neighbour(name, seed, wall, roofc, L, D, H, RZ, wing):
    """seen from 20 m or more"""
    A = Asset(name, seed)
    hx, hy = L / 2, D / 2
    A.add(box(L - .04, D - .04, H, .02).move(0, 0, H / 2), 'paint', wall)
    for s in (0, 1):
        siding(Put(A, 0, -hy if s == 0 else hy, 0, s * math.pi), -hx, hx, .3, H, wall, row=.34, lens=(4, 8), t=.05)
        W = Put(A, -hx if s == 0 else hx, 0, 0, (-1 if s == 0 else 1) * math.pi / 2)
        top = lambda z: (-9, 9) if z < H else (-hy * (RZ - z) / (RZ - H), hy * (RZ - z) / (RZ - H))
        siding(W, -hy, hy, .3, RZ - .2, wall, top, row=.34, lens=(4, 8), t=.05)
        window(W, 0, 1.9, .9, 1.2, sill=False); window(W, 0, H + (RZ - H) * .36, .7, .8, rows=2, sill=False)
        F = Put(A, 0, -hy if s == 0 else hy, 0, s * math.pi)
        for x in (-hx * .62, -hx * .2, hx * .62):
            window(F, x, 1.9, .95, 1.25, sill=False)
            for q in (-1, 1):
                F.add(box(.4, .05, 1.35, .015).move(x + q * .8, -.05, 1.9), 'paint', PLUM)
        F.add(box(.95, .08, 2.0, .02).move(hx * .22, -.06, 1.3), 'paint', TOMATO if wall != '#b8402c' else CREAM)
        F.add(box(1.2, .06, 2.15, .02).move(hx * .22, -.04, 1.32), 'paint', CREAM)
    for x in (-hx, hx):
        for y in (-hy, hy):
            A.add(box(.18, .18, H, .02).move(x, y, H / 2), 'paint', CREAM)
    half = hy + .5
    roof(A, L + .9, half, half * (RZ - H) / hy, (0, 0, RZ + .1), 0, roofc, course=.6)
    if wing:
        A.add(box(2.2, 1.6, H - .5, .02).move(-hx * .4, -hy - .7, (H - .5) / 2), 'paint', wall)
        roof(A, 2.6, 1.5, 1.3, (-hx * .4, -hy - .5, H + .7), math.pi / 2, roofc, course=.6, ends=(1, 0))
        window(Put(A, -hx * .4, -hy - 1.5), 0, 1.7, 1.1, 1.3, sill=False)
    cx = hx * .55
    A.add(box(.8, .7, 2.2, .03).move(cx, .5, RZ + .1), 'stone', '#b0726a')
    A.add(box(1.0, .9, .16, .03).move(cx, .5, RZ + 1.2), 'stone', '#c9b8bc')
    A.anchor('smoke', (cx, .5, RZ + 1.35))
    snow_on(A, .36, .16, 1500, .42, minz=2.0, sag=.2, seed=seed, jump=.5, edge=.35)
    A.add(clump(L + 2, D + 2, .5, seed, 6).move(0, 0, 0), 'snowcap', support=False)
    A.ao(1.4, 10, .35)
    A.export()


def cardinal():
    """front = -Y, feet at the origin, 0.2 m tall"""
    A = Asset('cardinal', 60)
    red, deep, blk = '#e3301f', '#a81e1a', '#1d1216'
    n = 15
    t = np.linspace(0, 1, n)
    # one loft from rump to crown, spine leaning forward and up
    py = np.interp(t, [0, .25, .5, .68, .82, 1], [.062, .040, .002, -.024, -.034, -.022])
    pz = np.interp(t, [0, .25, .5, .68, .82, 1], [.052, .062, .092, .128, .152, .182])
    rr = np.interp(t, [0, .12, .3, .5, .66, .76, .88, 1], [.006, .030, .047, .050, .037, .034, .032, .008])
    for _ in range(2):
        py[1:-1] = (py[:-2] + 2 * py[1:-1] + py[2:]) / 4; pz[1:-1] = (pz[:-2] + 2 * pz[1:-1] + pz[2:]) / 4; rr[1:-1] = (rr[:-2] + 2 * rr[1:-1] + rr[2:]) / 4
    b = tube(np.stack([0 * t, py, pz], 1), rr, 16, cap=False)
    b.shade(lambda V: np.where(((V[:, 1] < -.046) & (V[:, 2] > .122) & (V[:, 2] < .160) & (np.abs(V[:, 0]) < .022))[:, None], np.array([.05, .03, .04]) / np.maximum(.05, 1), 1.0 - .28 * np.clip((V[:, 1:2] - 0) / .05, 0, 1)))
    A.add(b, 'fabric', red)
    A.add(extrude([(-.036, .155), (-.012, .150), (.022, .168), (.046, .222), (.012, .200), (-.022, .184)], .017, .007).rot('z', math.pi / 2).move(0, 0, 0), 'fabric', red)
    A.add(tube([[0, -.052, .143], [0, -.068, .140], [0, -.082, .133]], [.0125, .009, .001], 9), 'gloss', '#ff8a2a')
    for s in (-1, 1):
        A.add(rock(.0095, .0095, .0095, 3, 1, 0).move(s * .0245, -.052, .152), 'gloss', blk)
        A.add(rock(.0028, .0028, .0028, 2, 1, 0).move(s * .0275, -.0555, .1545), 'bulb', '#ffffff', support=False)
        w = rock(.016, .104, .058, 5, .9, .05, 3)
        w.V[:, 2] -= np.clip(w.V[:, 1], 0, 1) * .25
        A.add(w.rot('x', -.52).rot('z', s * .10).move(s * .043, .018, .088), 'fabric', deep)
        for k in range(3):
            A.add(rock(.006, .075, .013, 3, .9, 0).rot('x', -.62 - k * .05).rot('z', s * .10).move(s * (.050 - k * .003), .042 + k * .006, .084 - k * .012), 'fabric', '#7f1717')
        A.add(tube([[s * .017, .004, .05], [s * .018, .0, .024], [s * .018, -.002, .002]], .0032, 5), 'gloss', '#6d3b2a')
        for a in (-.5, 0, .5):
            A.add(tube([[s * .018, -.002, .003], [s * .018 + math.sin(a) * .02, -.002 - math.cos(a) * .02, .002]], .0026, 5), 'gloss', '#6d3b2a')
        A.add(tube([[s * .018, -.002, .003], [s * .018, .015, .002]], .0026, 5), 'gloss', '#6d3b2a')
    for x in (-.011, 0, .011):
        A.add(box(.019, .10, .006, .0025).rot('x', -.55).rot('z', x * 5).move(x, .096, .034), 'fabric', deep, .12)
    A.ao(.05, 14, .45)
    A.export()


def build(only=None):
    j = dict(
        fence_a=lambda: fence('fence_a', 1, {}), fence_b=lambda: fence('fence_b', 2, {3: .07, 8: -.05}), fence_c=lambda: fence('fence_c', 3, {5: 'low', 6: .13, 9: 'broken'}),
        shrub_red=shrub_red, shrub_fir=shrub_fir, reeds=reeds, small=small, cardinal=cardinal,
        neighbour_a=lambda: neighbour('neighbour_a', 51, '#b8402c', '#4d3f58', 9, 6.4, 3.1, 6.6, True),
        neighbour_b=lambda: neighbour('neighbour_b', 53, '#e0a040', '#5a3f4e', 8, 6, 4.4, 7.6, False),
    )
    for k, f in j.items():
        if not only or k in only:
            f()
