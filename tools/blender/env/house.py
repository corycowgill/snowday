"""The house: storybook cottage, sagging ridge, front gable, porch with steps at x=0, y=-3.6..-4.4 (front = -Y)."""
import math

import numpy as np

from carp import (BARK, CREAM, MARI, PLUM, ROOF, SPRUCE, TOMATO, Put, box, bracket, bulbs, extrude, lathe, plank, post, rail, rock, roof,
                  scales, siding, stones, tube, window, wreath)
from kit import TAU, Asset, Part, grid, lin
from snow import clump, icicles, snow_on

XL, XR, YF, YB = -6.0, 5.65, -1.9, 3.2         # main body
FL, WT = .56, 3.35                              # floor, wall top
RY, RZ = .65, 6.75                              # main ridge
GX0, GX1, GY = -5.9, -2.65, -3.25               # front gable wing
GC = (GX0 + GX1) / 2
DARK = '#0f4f47'


def chimney(A):
    x0, x1, y0, y1 = 5.52, 6.46, .1, 1.35
    A.add(box(x1 - x0 - .16, y1 - y0 - .16, 7.7, .02).move((x0 + x1) / 2, (y0 + y1) / 2, 3.85), 'stone', '#6d6070')
    for lo, hi, gx, gy in ((0, 2.7, .0, .16), (2.7, 7.55, 0, 0)):
        xa, ya, yb = x0, y0 - gy, y1 + gy
        for (px, py, yaw, L) in ((xa, ya, 0, x1 - xa), (x1, ya, math.pi / 2, yb - ya), (x1, yb, math.pi, x1 - xa), (xa, yb, -math.pi / 2, yb - ya)):
            if yaw == -math.pi / 2 and lo < 3:
                continue
            stones(Put(A, px, py, 0, yaw), 0, L, lo if yaw != -math.pi / 2 else 5.2, hi, (.42, .25), .17, .05, '#b3a4ac', 2, .25)
    A.add(box(x1 - x0 + .22, y1 - y0 + .22, .14, .03).move((x0 + x1) / 2, (y0 + y1) / 2, 7.6), 'stone', '#c4b8bc')
    A.add(box(x1 - x0 + .08, y1 - y0 + .08, .1, .03).move((x0 + x1) / 2, (y0 + y1) / 2, 7.71), 'stone', '#a99ba4')
    for dy, h in ((-.27, .5), (.27, .38)):
        p = lathe([(.17, 0), (.18, .05), (.145, .1), (.135, h - .1), (.17, h - .06), (.17, h), (.12, h), (.11, .1)], 14, sharp=(5, 6))
        A.add(p.move((x0 + x1) / 2, (y0 + y1) / 2 + dy, 7.74), 'stone', '#c8694a', .06)
        A.anchor('smoke', ((x0 + x1) / 2, (y0 + y1) / 2 + dy, 7.74 + h))


def door(A):
    W = Put(A, 0, YF)
    y = -.05
    W.add(box(1.0, .06, 2.12, .01).move(0, y + .02, FL + 1.06), 'paint', TOMATO)
    for s in (-1, 1):
        W.add(box(.13, .07, 2.12, .012).move(s * .435, y - .012, FL + 1.06), 'paint', TOMATO, .04)
    for z, h in ((.12, .24), (.98, .12), (2.05, .14)):
        W.add(box(1.0, .066, h, .012).move(0, y - .01, FL + z), 'paint', TOMATO, .04)
    for s in (-1, 1):
        W.add(box(.31, .05, .62, .03).move(s * .19, y - .008, FL + .58), 'paint', '#c23623', .03)
    W.add(box(.06, .066, .95, .01).move(0, y - .01, FL + 1.5), 'paint', TOMATO)
    g = Part([(-.37, y - .012, FL + 1.04), (.37, y - .012, FL + 1.04), (.37, y - .012, FL + 1.98), (-.37, y - .012, FL + 1.98)], [(0, -1, 0)] * 4,
             [(.3, .4), (.62, .4), (.62, .8), (.3, .8)], [(0, 1, 2), (0, 2, 3)])
    W.add(g, 'window')
    for z in (1.35, 1.67):
        W.add(box(.74, .03, .028, .006).move(0, y - .02, FL + z), 'paint', TOMATO)
    wreath(A, (0, YF + y - .045, FL + 1.52), .25, 3)
    W.add(rock(.075, .06, .075, 3, 1, 0).move(.43, y - .10, FL + .98), 'metal', '#e0a63c')
    W.add(tube([[.43, y - .03, FL + .98], [.43, y - .09, FL + .98]], .016, 8), 'metal', '#e0a63c')
    for s in (-1, 1):
        W.add(box(.14, .12, 2.3, .018).move(s * .58, y, FL + 1.13), 'paint', CREAM, .03)
    W.add(box(1.46, .14, .18, .02).move(0, y, FL + 2.3), 'paint', CREAM, .03)
    W.add(box(1.6, .2, .06, .016).move(0, y - .02, FL + 2.42), 'paint', CREAM, .03)
    W.add(box(.95, .52, .035, .012).move(0, -.45, FL + .02), 'fabric', '#a33a2c')
    W.add(box(.8, .38, .04, .012).move(0, -.45, FL + .022), 'fabric', '#e2b266')
    # lantern
    lx = .86
    W.add(box(.1, .03, .2, .01).move(lx, -.05, FL + 1.75), 'metal', '#2e2630')
    W.add(tube([[lx, -.05, FL + 1.8], [lx, -.14, FL + 1.9], [lx, -.2, FL + 1.86]], .012, 6), 'metal', '#2e2630')
    W.add(lathe([(.05, 0), (.075, .02), (.085, .05), (.07, .06)], 8, sharp=(3,)).move(lx, -.2, FL + 1.55), 'metal', '#2e2630')
    W.add(lathe([(.062, 0), (.075, .2)], 8).move(lx, -.2, FL + 1.61).tint('#ffcf7a').sway(.4), 'bulb')
    W.add(lathe([(.1, 0), (.09, .02), (.03, .08), (.012, .1)], 8).move(lx, -.2, FL + 1.8), 'metal', '#2e2630')
    A.anchor('lamp', (lx, YF - .55, FL + 1.65))


def rocking_chair(A, x, y, yaw):
    W = Put(A, x, y, FL, yaw)
    c = '#c65a34'
    for s in (-1, 1):
        q = np.linspace(-.45, .45, 9)
        W.add(tube(np.stack([0 * q + s * .27, q, .02 + q * q * .42], 1), .02, 6), 'paint', c)
        W.add(tube([[s * .27, -.24, .04], [s * .27, -.25, .62]], .021, 6), 'paint', c)
        W.add(tube([[s * .25, .2, .03], [s * .26, .25, .45], [s * .25, .4, 1.15]], .022, 6), 'paint', c)
        W.add(box(.075, .56, .03, .01).move(s * .28, .0, .64), 'paint', c, .05)
    for i in range(5):
        W.add(box(.5, .09, .025, .008).move(0, -.24 + i * .1, .40 - i * .008), 'paint', c, .1)
    for i in range(5):
        W.add(box(.07, .02, .66, .008).rot('x', -.2).move(-.19 + i * .095, .32, .82), 'paint', c, .1)
    W.add(box(.56, .04, .12, .02).rot('x', -.2).move(0, .4, 1.14), 'paint', c)
    p = grid(lambda u, v: np.stack([(u - .5) * .56, .30 - .06 * np.sin(v * 3) - .02 + (v - .5) * -.17 - .035 * np.sin(u * 9) * .2, .5 + v * .66], -1), 8, 8, 1)
    W.add(p, 'fabric', MARI)
    p = grid(lambda u, v: np.stack([(u - .5) * .54, .28 - v * .5, .45 + .03 * np.sin(v * 7) - .05 * v], -1), 6, 6, 1)
    W.add(p, 'fabric', '#e8dcc0')


def porch(A):
    W = Put(A)
    x0, x1, y0, y1 = GX1 + .02, 4.95, -3.62, YF
    n = int((x1 - x0) / .145)
    for i in range(n):
        W.add(box((x1 - x0) / n - .008, y1 - y0, .05, .008).move(x0 + (i + .5) * (x1 - x0) / n, (y0 + y1) / 2, FL - .025), 'wood', '#a5714f', .16)
    W.add(box(x1 - x0, .05, .2, .012).move((x0 + x1) / 2, y0 + .05, FL - .15), 'paint', CREAM, .03)
    k = int((x1 - x0) / .1)
    for i in range(k):                                                       # skirt lattice
        x = x0 + (i + .5) * (x1 - x0) / k
        if abs(x) < .95:
            continue
        W.add(box(.045, .02, .42, .005).move(x, y0 + .09, .16), 'paint', CREAM, .08)
    stones(Put(A, x1 - .02, y0 + .1, 0, math.pi / 2), 0, y1 - y0 - .1, -.1, FL - .06, (.4, .22), .2, 0, '#a99fae')
    for i, z in enumerate((.14, .28, .42)):                                  # steps
        yy = y0 - .72 + i * .24
        for q in range(2):
            W.add(box(1.76, .135, .045, .012).move(0, yy + q * .14 - .02, z), 'wood', '#a5714f', .14)
        W.add(box(1.66, .025, .13, .006).move(0, yy + .04 - .05, z - .08), 'paint', CREAM, .04)
    for s in (-1, 1):
        W.add(extrude([(0, -.1), (.82, -.1), (.82, FL - .02), (.60, FL - .02), (0, .10)], .07, .012, 'x').rot('z', math.pi / 2).move(s * .9, y0 - .8, 0), 'paint', CREAM, .03)
        # newel and sloping handrail
        W.add(box(.12, .12, .92, .022).move(s * .9, y0 - .72, .46), 'paint', CREAM, .03)
        W.add(rock(.15, .15, .15, 3, 1, 0).move(s * .9, y0 - .72, 1.0), 'paint', CREAM)
        W.add(box(.075, .78, .05, .014).rot('x', .50).move(s * .9, y0 - .36, 1.09), 'paint', CREAM, .03)
        for q in range(4):
            W.add(tube([[s * .9, y0 - .58 + q * .15, .2 + q * .08], [s * .9, y0 - .58 + q * .15, .98 + q * .08]], .015, 6), 'paint', CREAM)
    zt = 2.92
    posts = (x0 + .1, -.98, .98, 2.95, x1 - .1)
    for x in posts:
        post(W, x, y0 + .13, FL, zt)
        for s in (-1, 1):
            if (s < 0 and x == posts[0]) or (s > 0 and x == posts[-1]):
                continue
            bracket(W, x + s * .07, y0 + .13, zt - .06, s, .34)
    W.add(box(x1 - x0, .13, .17, .02).move((x0 + x1) / 2, y0 + .13, zt + .03), 'paint', CREAM, .03)
    W.add(box(.13, y1 - y0, .17, .02).move(x1 - .1, (y0 + y1) / 2, zt + .03), 'paint', CREAM, .03)
    for a, b in ((posts[0], posts[1]), (posts[2], posts[3]), (posts[3], posts[4])):
        rail(W, a + .08, b - .08, y0 + .13, FL)
    rail(Put(A, x1 - .1, 0, 0, math.pi / 2), y0 + .2, y1, 0, FL)
    # porch roof: single slope with courses
    yr, zr, ye, ze = YF + .05, 3.72, y0 - .28, 2.98
    S, th = math.hypot(yr - ye, zr - ze), math.atan2(zr - ze, yr - ye)
    L, cx = x1 - x0 + .28, (x0 + x1) / 2 + .14
    W.add(plank(L, S, .09, .012).rot('x', th).move(cx, (yr + ye) / 2, (zr + ze) / 2 + .02), 'wood', '#b98a63')
    for i in range(6):
        d = (i + .5) / 6
        W.add(plank(L + .04, S / 6 * 1.14, .03, .006).rot('x', th - .06).move(cx, yr + (ye - yr) * d, zr + (ze - zr) * d + .08), 'paint', ROOF, .14)
    W.add(box(L + .04, .05, .15, .012).move(cx, ye, ze), 'paint', CREAM, .03)
    for i in range(12):                                                      # rafter tails
        W.add(box(.06, 1.7, .1, .01).rot('x', th).move(x0 + .3 + i * (x1 - x0 - .4) / 11, (yr + ye) / 2, (zr + ze) / 2 - .08), 'wood', '#b98a63', .08)
    rocking_chair(A, 3.6, -2.75, -.35)
    # little table with a mug, wood basket
    W.add(lathe([(.19, 0), (.2, .02), (.2, .035), (.02, .036)], 14, sharp=(1, 2)).move(2.95, -2.6, FL + .5), 'paint', CREAM)
    W.add(tube([[2.95, -2.6, FL], [2.95, -2.6, FL + .5]], .03, 8), 'paint', CREAM)
    W.add(lathe([(.035, 0), (.042, .01), (.042, .09), (.035, .09), (.034, .02), (0, .02)], 12, sharp=(2, 3)).move(2.92, -2.62, FL + .535), 'gloss', TOMATO)
    for i in range(9):
        r = .055 + .02 * A.rng.random()
        A.add(tube([[0, -.2, 0], [0, .2, 0]], r, 8).move(-1.75 + (i % 3) * .15 + (i // 3 % 2) * .07, -2.25, FL + .06 + (i // 3) * .12), 'bark', '#9a6a4e', .15)
    bulbs(A, [(x0 + .05, ye - .045, ze - .04), (x1 + .22, ye - .045, ze - .04)], .27, .07, .052, 1)
    icicles(A, (x0 + .1, ye + .0, ze - .06), (x1 + .2, ye + .0, ze - .06), .13, .07, .42, 4)
    snow_on(A, .2, .055, 2600, .5, region=(x0 - .02, ye - .12, x1 + .34, yr + .02), minz=2.8, zmax=3.9, sag=.25, seed=8)
    # drift blown onto the deck and steps
    snow_on(A, .055, .035, 900, .7, region=(-.98, y0 - .85, .98, y0 + .05), minz=.05, zmax=FL + .02, jump=.06, seed=4)
    for x, y, a, b, h in ((1.9, y0 + .3, 1.6, .5, .13), (4.3, y0 + .32, 1.3, .6, .18), (-1.8, y0 + .3, 1.5, .5, .12)):
        A.add(clump(a, b, h, int(x * 7 + 40), 5).move(x, y, FL), 'snowcap', support=False)


def snow_rails(A):
    y = -3.49
    snow_on(A, .05, .022, 900, .6, region=(GX1, y - .08, 4.95, y + .08), minz=FL + .6, zmax=FL + .6, seed=12, lump=.5)


def build(only=None):
    A = Asset('house', 42)
    W = Put(A)
    # hidden core keeps light out
    A.add(box(XR - XL - .1, YB - YF - .1, WT, .01).move((XL + XR) / 2, (YF + YB) / 2, WT / 2), 'paint', DARK)
    A.add(box(GX1 - GX0 - .1, YF - GY, WT, .01).move(GC, (YF + GY) / 2 + .05, WT / 2), 'paint', DARK)
    zt = WT + .15
    F, G = Put(A, 0, YF), Put(A, 0, GY)
    siding(F, GX1, XR, FL + .1, WT + .3, SPRUCE)
    # front gable wing
    gz, gh = 5.95, (GX1 - GX0) / 2
    siding(G, GX0, GX1, FL + .1, WT - .06, SPRUCE)
    scales(G, WT + .06, gz - .15, gh - .02, GC, '#2a9080')
    A.add(extrude([(GC - gh, WT - .1), (GC + gh, WT - .1), (GC, gz - .12)], .1, .01).move(0, GY + .06, 0), 'paint', DARK)
    G.add(box(GX1 - GX0 + .08, .09, .16, .02).move(GC, -.05, WT), 'paint', CREAM, .03)
    siding(Put(A, GX0, 0, 0, -math.pi / 2), -YF, -GY, FL + .1, WT + .1, SPRUCE)
    siding(Put(A, GX1, 0, 0, math.pi / 2), GY, YF, FL + .1, WT + .1, SPRUCE)
    # side walls with gables
    hs, hz = (YB - YF) / 2, RZ - .1
    def tri(sgn):
        def f(z):
            if z < WT:
                return (-9, 9)
            k = max(0, (hz - z) / (hz - WT))
            c = (YF + YB) / 2 * sgn
            return (c - hs * k, c + hs * k)
        return f
    siding(Put(A, XL, 0, 0, -math.pi / 2), -YB, -YF, FL + .1, hz - .1, SPRUCE, tri(-1))
    siding(Put(A, XR, 0, 0, math.pi / 2), YF, YB, FL + .1, hz - .1, SPRUCE, tri(1))
    for x in (XL, XR):
        A.add(extrude([(YF, WT - .1), (YB, WT - .1), (RY, hz)], .1, .01).rot('z', math.pi / 2).move(x + (.06 if x < 0 else -.06), 0, 0), 'paint', DARK)
    siding(Put(A, 0, YB, 0, math.pi), -XR, -XL, FL + .1, WT + .1, SPRUCE)
    # corner boards
    for x, y in ((GX0, GY), (GX1, GY), (XL, YB), (XR, YB), (XR, YF)):
        A.add(box(.15, .15, WT - FL + .1, .02).move(x + (.01 if x > GC else -.01), y, (WT + FL) / 2 + .05), 'paint', CREAM, .03)
    # stone foundation
    for (px, py, yaw, L) in ((GX0 - .05, GY - .04, 0, GX1 - GX0 + .1), (XR + .02, YF, math.pi / 2, YB - YF), (XL - .02, YB, -math.pi / 2, YB - YF),
                             (GX1 + .02, GY, math.pi / 2, .5), (GX0 - .02, YF, -math.pi / 2, YF - GY)):
        stones(Put(A, px, py, 0, yaw), 0, L, -.15, FL + .08, (.36, .21), .24, n=2)
    # windows
    window(G, GC, 1.98, 1.5, 1.35, cols=3, rows=3, shutters=None)
    for s in (-1, 1):
        window(G, GC + s * 1.13, 1.98, .46, 1.35, cols=1, rows=3, crown=False)
    window(G, GC, 4.35, .62, .78, cols=2, rows=2)
    # flower box full of fir
    G.add(box(2.7, .26, .24, .025).move(GC, -.2, 1.02), 'paint', CREAM, .03)
    for i in range(34):
        x = GC - 1.25 + i * 2.5 / 33
        p = Part([(-.13, 0, 0), (.13, 0, 0), (.13, 0, .3), (-.13, 0, .3)], [(0, -1, .3)] * 4, [(.53, .02), (.97, .02), (.97, .46), (.53, .46)], [(0, 1, 2), (0, 2, 3)])
        p.rot('x', A.rng.uniform(.1, 1.2)).rot('z', A.rng.uniform(-.7, .7)).move(x, -.2 + A.rng.uniform(-.06, .04), 1.1)
        G.add(p, 'needles', '#ffffff', .2, support=False)
    for i in range(15):
        G.add(rock(.075, .075, .075, 3, 1, 0).move(GC - 1.2 + i * .172, -.3 + A.rng.uniform(-.03, .05), 1.2 + A.rng.uniform(-.03, .05)), 'gloss', [TOMATO, TOMATO, MARI][i % 3], .06, support=False)
    window(F, 3.35, 1.92, 1.15, 1.3, cols=2, rows=3, shutters=DARK)
    window(F, -1.72, 1.92, .8, 1.3, cols=2, rows=3, shutters=DARK)
    window(Put(A, XR, 0, 0, math.pi / 2), -1.05, 1.95, .8, 1.25, shutters=DARK)
    window(Put(A, XR, 0, 0, math.pi / 2), 2.25, 1.95, .8, 1.25, shutters=DARK)
    L = Put(A, XL, 0, 0, -math.pi / 2)
    window(L, .5, 1.95, 1.0, 1.25, shutters=DARK)
    window(L, -1.9, 1.95, .8, 1.25, shutters=DARK)
    window(L, -.65, 4.7, .7, .9)
    door(A)
    # roofs
    yo = .5
    slope = (RZ - WT) / (RY - YF)
    half = RY - YF + yo
    roof(A, XR - XL + .8, half, half * slope, (( XL + XR) / 2, RY, RZ + .12))
    g_half = gh + .42
    gs = (gz - WT) / gh
    roof(A, 4.6, g_half, g_half * gs, (GC, GY - .42 + 2.3, gz + .1), math.pi / 2, ends=(1, 0))
    # dormer over the porch
    D = Put(A, 2.0, -1.45)
    A.add(box(1.36, 1.7, 1.5, .02).move(2.0, -.58, 4.55), 'paint', DARK)
    siding(D, -.7, .7, 4.0, 5.2, SPRUCE)
    siding(Put(A, 1.3, 0, 0, -math.pi / 2), -.3, 1.45, 4.0, 5.2, SPRUCE)
    siding(Put(A, 2.7, 0, 0, math.pi / 2), -1.45, .3, 4.0, 5.2, SPRUCE)
    scales(D, 5.12, 5.85, .74, 0, '#2a9080', .1)
    A.add(extrude([(-.74, 5.05), (.74, 5.05), (0, 5.85)], .1, .01).move(2.0, -1.39, 0), 'paint', DARK)
    window(D, 0, 4.58, .72, .86, cols=2, rows=2)
    for s in (-1, 1):
        D.add(box(.11, .11, 1.25, .016).move(s * .7, -.02, 4.6), 'paint', CREAM, .03)
    roof(A, 2.7, 1.0, 1.0, (2.0, -1.8 + 1.35, 5.98), math.pi / 2, course=.26, barge=.15, ends=(1, 0))
    chimney(A)
    # storybook sag
    def warp(V):
        V = V.copy()
        k = np.clip((V[:, 2] - 3.6) / 3.2, 0, 1)
        near = np.clip((V[:, 0] - 5.3) / .3, 0, 1)                             # chimney stays plumb
        V[:, 2] -= .2 * k * np.exp(-((V[:, 0] - .6) / 2.9) ** 2) * (1 - near)
        V[:, 0] += .05 * np.sin(V[:, 2] * .55) * (1 - near)
        return V
    A.warp_all(warp)
    # snow on the big roofs
    main = A.bvh(support_only=True)
    snow_on(A, .36, .085, 6400, .42, region=(XL - .6, GY - .8, XR + 1.0, YB + .8), minz=3.0, sag=.2, seed=5, lump=.45, edge=.34, tree=main, jump=.3)
    porch(A)
    snow_rails(A)
    for (x0, x1, y, z) in ((GC - 1.5, GC + 1.5, GY - .13, 1.0),):
        snow_on(A, .075, .03, 500, .5, region=(x0, y - .26, x1, y + .1), minz=.9, zmax=.33, seed=3)
    snow_on(A, .06, .025, 420, .6, region=(GC - .6, GY - .28, GC + .6, GY - .02), minz=3.7, zmax=3.03, seed=6)
    for x, w in ((3.35, .8), (-1.72, .62)):
        snow_on(A, .035, .025, 160, .6, region=(x - w, YF - .26, x + w, YF - .04), minz=1.0, zmax=.32, seed=7)
    # lights on the gable, icicles
    gy = GY - .42 - .06
    e = g_half
    p = [(GC - e + .03, gy, gz + .1 - e * gs), (GC, gy, gz + .06), (GC + e - .03, gy, gz + .1 - e * gs)]
    bulbs(A, warp(np.array(p) - [0, 0, .12]), .27, .06, .052, 2)
    bulbs(A, warp(np.array([(2.0 - .98, -1.88, 4.95), (2.0, -1.88, 5.86), (2.98, -1.88, 4.95)])), .24, .05, .046, 4)
    for x in (GX0 - .4, GX1 + .38):
        icicles(A, (x, GY - .4, WT - .56), (x, YF - .2, WT - .56), .12, .08, .5, int(x * 10) + 90)
    icicles(A, (XR + .1, YF - .45, WT - .52), (3.0, YF - .45, WT - .52), .15, .06, .3, 71)
    # foundation drifts
    for x, y, a, b, h in ((GC - .3, GY - .35, 3.6, 1.1, .34), (XR + .3, -.9, 1.2, 2.2, .5), (XL - .3, .8, 1.2, 4.2, .52), (3.4, -3.95, 3.4, 1.0, .36), (-1.9, -3.9, 1.7, .8, .3), (GX0 - .3, -2.4, 1.0, 2.0, .45)):
        c = clump(a, b, h, int(a * 31), 8); c.C[:, 1] *= .6
        A.add(c.move(x, y, .02), 'snowcap', support=False)
    A.ao(1.0, 18, .42)
    A.export()
