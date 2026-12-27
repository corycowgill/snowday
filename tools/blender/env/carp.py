"""Carpentry shared by house, shed, doghouse, birdhouse and the neighbours. Local frame: x along the wall, -Y outward, z up."""
import math

import numpy as np

from kit import TAU, Part, box, extrude, fbm, lathe, lin, plank, rock, tube
from snow import clump

SPRUCE, CREAM, TOMATO, MARI, PLUM, BARK = '#1c7a6d', '#fff4de', '#d9402c', '#ffb000', '#2b1b4a', '#6b3f2e'
ROOF = '#54405e'
BULBS = ['#ffb42e', '#ff4a30', '#ffe2a0', '#58d8b4', '#ff8a4a']


class Put:
    """adds parts to an asset through a wall transform"""

    def __init__(s, A, x=0, y=0, z=0, yaw=0):
        s.A, s.o, s.yaw = A, (x, y, z), yaw

    def add(s, p, *a, **k):
        if s.yaw:
            p.rot('z', s.yaw)
        return s.A.add(p.move(*s.o), *a, **k)

    def pt(s, x, y, z):
        c, t = math.cos(s.yaw), math.sin(s.yaw)
        return np.array([c * x - t * y + s.o[0], t * x + c * y + s.o[1], z + s.o[2]])


def siding(W, x0, x1, z0, z1, color, top=None, row=.165, jit=.10, lens=(1.6, 3.4), t=.03, mat='paint'):
    """clapboards; top(z)->(xmin,xmax) clips rows under a gable"""
    r = W.A.rng
    z, k = z0, 0
    while z < z1 - .02:
        a, b = (x0, x1) if top is None else top(z + row * .8)
        a, b = max(a, x0), min(b, x1)
        if b - a < .06:
            break
        x = a
        while x < b - 1e-3:
            L = r.uniform(*lens)
            e = b if b - (x + L) < .5 else x + L
            p = plank(e - x - .006, row * 1.16, t, .006).rot('x', math.pi / 2 - .10)
            W.add(p.move((x + e) / 2, -t * .5 + r.uniform(-.004, .002), z + row / 2), mat, color, jit)
            x = e
        z += row; k += 1


def scales(W, zb, zt, half, cx, color, r0=.13, y=-.03, jit=.16):
    """fish-scale shingles filling a gable triangle: half width at zb, 0 at zt"""
    z, k = zt - .1, 0
    shape = [(-r0 * .93, r0 * 1.2)] + [(math.cos(a) * r0 * .93, math.sin(a) * r0 * .9) for a in np.linspace(-math.pi, 0, 7)] + [(r0 * .93, r0 * 1.2)]
    while z > zb + r0 * .4:
        h = half * (zt - z - r0 * .5) / (zt - zb)
        n = int(h / (r0 * 1.0))
        for i in range(-n, n + 1):
            x = i * r0 * 2 + (r0 if k % 2 else 0)
            if abs(x) + r0 * .55 > h:
                continue
            p = extrude(shape, .024, .005).rot('x', -.10)
            W.add(p.move(cx + x, y + W.A.rng.uniform(-.004, .004), z), 'paint', color, jit)
        z -= r0 * 1.25; k += 1


def roof(A, L, half, rise, at, yaw=0, color=ROOF, trim=CREAM, course=.30, t=.10, barge=.2, ends=(1, 1), fascia=True, slopes=(1, -1), jit=.14, ridge=True, fh=.17):
    """gable roof, ridge along local X at `at`; half/L include the overhang"""
    W = Put(A, *at, yaw)
    th = math.atan2(rise, half)
    S = math.hypot(half, rise)
    c, s = math.cos(th), math.sin(th)
    for sd in slopes:                                                       # +1 = slope facing local -Y
        W.add(plank(L - .03, S, t, .01).rot('x', sd * th).move(0, -sd * (c * S / 2 - s * 0), -s * S / 2 - t * .55), 'wood', '#8a6048')
        n = max(2, round(S / course))
        for i in range(n):
            d = (i + .5) / n * S
            p = plank(L - .07 * min(1, course / .2), S / n * 1.12, .032 * min(1, course / .25), .006).rot('x', sd * (th - .055))
            W.add(p.move(0, -sd * c * d - sd * s * .012, -s * d + c * .012), 'paint', color, jit)
        if fascia:
            W.add(plank(L - .02, fh, .045 * min(1, fh / .1), .01 * min(1, fh / .1)).rot('x', math.pi / 2).move(0, -sd * (half - .015), -rise - fh * .59), 'paint', trim, .03)
        if barge:
            for e, on in zip((-1, 1), ends):
                if on:
                    q = plank(S + .02, barge, .055 * min(1, barge / .15), .012 * min(1, barge / .15), 6).rot('x', math.pi / 2)
                    q.V[:, 2] += .09 * barge * np.cos(q.V[:, 0] / S * TAU * 3)      # gently scalloped edge
                    q.rot('z', math.pi / 2)                                   # length along y
                    q.rot('x', sd * th)
                    W.add(q.move(e * (L / 2 - .01), -sd * c * S / 2, -s * S / 2 - barge * .125), 'paint', trim, .03)
    if ridge:
        for sd in (1, -1):
            W.add(plank(L + .02, .16, .035, .008).rot('x', sd * th).move(0, -sd * .06, -.02), 'paint', color, .05)
    for e, on in zip((-1, 1), ends):
        if on and barge:
            W.add(rock(barge * .6, barge * .6, barge * .6, 3, 1, 0).move(e * (L / 2), 0, .0), 'paint', trim)


def window(W, cx, cz, w, h, trim=CREAM, cols=2, rows=3, shutters=None, sill=True, depth=.075, crown=True, u=0):
    """glass sits proud of the siding so no cutting is needed"""
    y = -depth
    g = Part([(cx - w / 2, y + .02, cz - h / 2), (cx + w / 2, y + .02, cz - h / 2), (cx + w / 2, y + .02, cz + h / 2), (cx - w / 2, y + .02, cz + h / 2)],
             [(0, -1, 0)] * 4, [(0, 0), (1, 0), (1, 1), (0, 1)], [(0, 1, 2), (0, 2, 3)])
    W.add(g, 'window')
    W.add(box(w + .1, .05, h + .1, .005).move(cx, y + .05, cz), 'paint', PLUM)
    f = .1
    for s in (-1, 1):
        W.add(box(f, .1, h + .02, .014).move(cx + s * (w / 2 + f * .42), y + .015, cz), 'paint', trim, .03)
    W.add(box(w + f * 2 + .06, .11, f * 1.2, .016).move(cx, y + .01, cz + h / 2 + f * .5), 'paint', trim, .03)
    if crown:
        W.add(box(w + f * 2 + .16, .17, .05, .014).move(cx, y - .01, cz + h / 2 + f * 1.2), 'paint', trim, .03)
    if sill:
        W.add(box(w + f * 2 + .14, .2, .06, .016).move(cx, y - .03, cz - h / 2 - .035), 'paint', trim, .03)
        W.add(box(w + f * 1.6, .07, .09, .012).move(cx, y + .01, cz - h / 2 - .1), 'paint', trim, .03)
    for i in range(1, cols):
        W.add(box(.032, .035, h, .007).move(cx - w / 2 + w * i / cols, y + .005, cz), 'paint', trim)
    for i in range(1, rows):
        W.add(box(w, .035, .03 if i != rows - 1 else .034, .007).move(cx, y + .003, cz - h / 2 + h * i / rows), 'paint', trim)
    if shutters:
        sw = w * .42 if w > .8 else w * .5
        for s in (-1, 1):
            x = cx + s * (w / 2 + f + sw / 2 + .02)
            for q in (-1, 1):
                W.add(box(.055, .045, h + .06, .01).move(x + q * (sw / 2 - .027), y + .035, cz), 'paint', shutters, .04)
            for q in (-1, 0, 1):
                W.add(box(sw, .042, .07, .01).move(x, y + .036, cz + q * h / 2), 'paint', shutters, .04)
            n = max(4, int(h / .085))
            for i in range(n):
                zz = cz - h / 2 + .07 + (i + .5) / n * (h - .1)
                W.add(plank(sw - .09, .075, .014, .004).rot('x', .9).move(x, y + .045, zz), 'paint', shutters, .07)


def bulbs(A, path, spacing=.26, sag=.05, size=.05, seed=0, hooks=None, wire='#23362c'):
    """string lights along a polyline"""
    P = np.asarray(path, float)
    rng = np.random.default_rng(seed)
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    cum = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(cum[-1] / spacing))
    s = (np.arange(n + 1)) / n * cum[-1]
    Q = np.stack([np.interp(s, cum, P[:, k]) for k in range(3)], 1)
    every = hooks or 3
    drop = np.abs(np.sin(np.arange(n + 1) / every * math.pi)) * sag
    Q[:, 2] -= drop
    A.add(tube(Q, .008, 4, cap=False), 'gloss', wire, support=False)
    for i, q in enumerate(Q):
        if i == n and np.allclose(P[0], P[-1]):
            break
        a, b = rng.uniform(-.35, .35, 2)
        A.add(tube([[0, 0, .004], [0, 0, -size * .5]], size * .26, 6).rot('x', a).rot('y', b).move(*q), 'gloss', '#1f4038', support=False)
        p = rock(size * .82, size * .82, size * 1.45, 2, 1, 0).move(0, 0, -size * 1.05).rot('x', a).rot('y', b).move(*q)
        p.tint(BULBS[(i + seed) % len(BULBS)])
        p.C[:, 3] = rng.random()
        A.add(p, 'bulb', support=False)


def wreath(A, at, R=.27, seed=0, y=-1):
    """fir wreath facing -Y"""
    rng = np.random.default_rng(seed)
    x, yy, z = at
    for ring, (rr, n) in enumerate(((R, 26), (R * .82, 20), (R * 1.12, 22))):
        for i in range(n):
            a = i / n * TAU + rng.uniform(-.1, .1)
            w, h = .10, .2
            p = Part([(-w, 0, 0), (w, 0, 0), (w, -.03, h), (-w, -.03, h)], [(0, -1, 0)] * 4, [(.53, .02), (.97, .02), (.97, .46), (.53, .46)], [(0, 1, 2), (0, 2, 3)])
            p.rot('y', rng.uniform(-.3, .3)).rot('x', rng.uniform(.1, .5)).move(0, 0, -h * .35).rot('y', math.pi / 2 - a + 1.9)
            p.N[:] = (0, -1, 0)
            A.add(p.move(x + math.cos(a) * rr, yy - .03 - ring * .015, z + math.sin(a) * rr), 'needles', '#ffffff', .15, support=False)
    for i in range(11):
        a = i / 11 * TAU + .2
        A.add(rock(.05, .05, .05, 2, 1, 0).move(x + math.cos(a) * R * 1.0, yy - .09, z + math.sin(a) * R), 'gloss', [TOMATO, MARI][i % 3 == 0], support=False)
    # bow
    for s in (-1, 1):
        q = np.linspace(0, TAU, 13)
        loop = np.stack([s * (.02 + .085 * (1 - np.cos(q)) * .9), -.10 - .03 * np.sin(q * .5), .045 * np.sin(q) + .02 * (1 - np.cos(q)) * .5], 1)
        A.add(tube(loop, .017, 5, cap=False).scale(1, .8, 1.5).move(x, yy, z - R), 'fabric', TOMATO, support=False)
        tail = np.array([[0, -.1, 0], [s * .04, -.11, -.08], [s * .07, -.10, -.18]])
        A.add(tube(tail, [.012, .02, .024], 5).move(x, yy, z - R), 'fabric', TOMATO, support=False)
    A.add(rock(.055, .05, .06, 2, 1, 0).move(x, yy - .115, z - R), 'fabric', TOMATO, support=False)
    for a, w in ((1.2, .16), (2.1, .2), (1.7, .14)):
        A.add(clump(w, .07, .035, int(a * 9), 3).move(x + math.cos(a) * R, yy - .05, z + math.sin(a) * R + .05), 'snowcap', support=False)


def stones(W, x0, x1, z0, z1, size=(.42, .24), depth=.2, y=0, color='#a99fae', n=3, jit=.22, mat='stone'):
    """coursed rubble, individually modelled"""
    r = W.A.rng
    z = z0
    while z < z1 - .03:
        h = size[1] * r.uniform(.85, 1.15)
        if z + h > z1 - size[1] * .4:
            h = z1 - z
        x = x0
        while x < x1 - .02:
            w = size[0] * r.uniform(.6, 1.35)
            if x1 - (x + w) < size[0] * .45:
                w = x1 - x
            p = rock(w * 1.03, depth, h * 1.05, n, .32, .1, int(r.integers(1e6)))
            c = lin(color) * np.array([1 + r.uniform(-.12, .14), 1, 1 + r.uniform(-.12, .12)])
            W.add(p.move(x + w / 2, y + r.uniform(-.02, .02), z + h / 2), mat, c, jit)
            x += w
        z += h


def post(W, x, y, z0, z1, w=.15, trim=CREAM):
    """porch post with plinth, collar and curved brackets"""
    W.add(box(w, w, z1 - z0, .028).move(x, y, (z0 + z1) / 2), 'paint', trim, .03)
    W.add(box(w * 1.45, w * 1.45, .16, .02).move(x, y, z0 + .08), 'paint', trim, .03)
    W.add(box(w * 1.35, w * 1.35, .05, .014).move(x, y, z1 - .42), 'paint', trim, .03)
    W.add(box(w * 1.5, w * 1.5, .07, .016).move(x, y, z1 - .04), 'paint', trim, .03)


def bracket(W, x, y, z, s, size=.36, trim=CREAM):
    q = np.linspace(0, math.pi / 2, 7)
    pts = [(0, 0), (size, 0), (size, -.05)] + [(size - math.sin(a) * (size - .05), -size + math.cos(a) * (size - .05)) for a in q[1:]] + [(0, -size)]
    p = extrude([(a * s, b) for a, b in (pts[::-1] if s > 0 else pts)], .05, .01)
    W.add(p.move(x, y, z), 'paint', trim, .03)


def rail(W, xa, xb, y, z0, h=.72, trim=CREAM, step=.13):
    L = xb - xa
    W.add(box(L, .085, .05, .014).move((xa + xb) / 2, y, z0 + h), 'paint', trim, .03)
    W.add(box(L, .05, .06, .012).move((xa + xb) / 2, y, z0 + .1), 'paint', trim, .03)
    n = int(L / step)
    prof = [(.017, 0), (.017, .08), (.026, .13), (.015, .2), (.024, .34), (.015, .46), (.017, h - .13)]
    for i in range(n):
        W.add(lathe(prof, 6).move(xa + (i + .5) / n * L, y, z0 + .11), 'paint', trim, .03)
