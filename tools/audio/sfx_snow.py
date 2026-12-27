"""Snow: feet, hands, rolling, breaking, melting."""
import numpy as np
from dsp import *


def hump(tt, a, b, c):
    """0 -> 1 -> 0 asymmetric pulse: rises a..b, falls b..c."""
    if tt <= a or tt >= c:
        return 0.0
    return ((tt - a) / (b - a)) ** 1.3 if tt < b else ((c - tt) / (c - b)) ** 1.7


def stick_slip(rng, sec, f0, f1, rough=0.03):
    """Cold snow squeak: jittery pulse train through boot-and-snowpack resonances."""
    m = n(sec)
    tt = np.linspace(0, 1, m)
    f = f0 + (f1 - f0) * tt ** 0.7 + 18 * np.sin(TAU * rng.uniform(7, 13) * tt * sec + rng.uniform(0, 6))
    y = np.zeros(m)
    i = 0.0
    while i < m:
        y[int(i)] = rng.uniform(0.6, 1)
        i += SR / f[min(m - 1, int(i))] * (1 + rng.normal(0, rough))
    out = np.zeros(m)
    for fr, q, a in ((f0 * 1.05, 6, 1), (f0 * 2.1, 9, 0.7), (f0 * 3.3, 10, 0.35), (4200, 3, 0.1)):
        out += a * reson(y, fr, q)
    return out * np.sin(np.pi * tt) ** 0.8


def footstep(rng, kind):
    if kind == 'dry':
        G = Grains(rng, 900, 7500)
        heel, toe, end = rng.uniform(.05, .07), rng.uniform(.15, .19), rng.uniform(.27, .33)
        c = G.cloud(end, lambda x: 900 * hump(x, 0, heel, heel + .09) + 1500 * hump(x, .07, toe, end))
        body = bp(white(rng, len(c) / SR), 250, 1100) * np.interp(t(len(c) / SR), [0, .04, .1, toe, end], [0, 1, .4, .8, 0])
        y = c + 0.55 * body
        under(y, thud(rng, .2, 125, 62, .045), 0.012, .8)
        return y
    if kind == 'deep':
        G = Grains(rng, 500, 4200, dmin=.001, dmax=.008)
        end = rng.uniform(.4, .5)
        c = G.cloud(end, lambda x: 1500 * hump(x, 0, .16, end))
        L = len(c) / SR
        whoosh = sweep_filter(white(rng, L), np.interp(t(L), [0, .18, end], [1700, 750, 320]), .8) * np.interp(t(L), [0, .1, .2, end], [0, 1, .7, 0])
        y = c + 1.4 * whoosh
        under(y, thud(rng, .3, 95, 48, .08), .13, .9)
        return y
    if kind == 'wet':
        G = Grains(rng, 350, 2600, dmin=.0015, dmax=.01, q=(1.5, 5))
        end = rng.uniform(.26, .34)
        c = G.cloud(end, lambda x: 1100 * hump(x, 0, .05, end))
        L = len(c) / SR
        sq = sweep_filter(white(rng, L), np.interp(t(L), [0, .07, .16, end], [420, 900, 380, 1300]), 4) * np.interp(t(L), [0, .03, .1, .18, .24, end], [0, 1, .3, .7, .2, 0])
        y = c + 2.6 * sq
        for _ in range(rng.integers(3, 6)):
            add(y, bubble(rng, rng.uniform(500, 1300), .05), rng.uniform(.1, end), rng.uniform(.5, 1.6))
        under(y, thud(rng, .2, 110, 55, .05), .01, .75)
        return y
    if kind == 'ice':
        G = Grains(rng, 2500, 9000, dmax=.003)
        c = G.cloud(.2, lambda x: 260 * hump(x, .005, .05, .2))
        tap = modal(.25, [(f * rng.uniform(.95, 1.05), a, d) for f, a, d in ((410, 1, .02), (980, .6, .016), (1740, .5, .012), (3050, .3, .01), (5200, .2, .006))], rng=rng)
        y = c * .7
        under(y, tap, .003, 1.6)
        under(y, thud(rng, .15, 140, 80, .03), .002, .4)
        return y
    G = Grains(rng, 300, 3000, dmin=.001, dmax=.006)       # bare: grass and cold mud
    c = G.cloud(.2, lambda x: 420 * hump(x, 0, .04, .2))
    grass = bp(white(rng, len(c) / SR), 2500, 7000) * np.interp(t(len(c) / SR), [0, .03, .08, .13, .2], [0, .5, .1, .35, 0])
    y = c + .4 * grass
    under(y, thud(rng, .2, 130, 70, .04, .5), .004, 1.3)
    return y


def bubble(rng, f, sec, rise=1.5):
    tt = t(sec)
    return phase_osc(f * (1 + rise * (tt / sec) ** 2)) * decay(sec, sec / 5, .002)


def pat(rng, firm):
    G = Grains(rng, 700, 6500 if firm else 2600)
    c = G.cloud(.11, lambda x: (1100 if firm else 700) * hump(x, 0, .008, .11), alpha=2.6)
    y = np.zeros(n(.3))
    add(y, c, 0, 1.0 if firm else .5)
    under(y, thud(rng, .25, 210 if firm else 150, 105 if firm else 70, .034 if firm else .05, .4), 0, 1.4 if firm else 2.6)
    skin = bp(white(rng, .08), 500, 2600 if firm else 1300) * decay(.08, .012, .001)
    under(y, skin, 0, .55 if firm else .4)
    if firm:                                              # packed snow answers with a small hollow knock
        under(y, modal(.12, [(480 * rng.uniform(.93, 1.07), 1, .014), (1130, .45, .01), (2100, .2, .007)]), 0, .5)
    return y


def scoop(rng):
    end = rng.uniform(.34, .42)
    G = Grains(rng, 1000, 7000)
    c = G.cloud(end, lambda x: 1500 * hump(x, 0, .2, end))
    L = len(c) / SR
    sh = sweep_filter(white(rng, L), np.interp(t(L), [0, .22, end], [900, 2600, 1500]), 1.1) * np.interp(t(L), [0, .16, .24, end], [0, 1, .55, 0])
    y = c + 1.6 * sh
    add(y, pat(rng, False), end - .07, .5)
    return np.concatenate([y, np.zeros(n(.1))])


def smear(rng):
    G = Grains(rng, 450, 3600, dmin=.001, dmax=.007)
    y = np.zeros(n(.55))
    for a, g in ((0, 1), (rng.uniform(.17, .21), .8)):
        add(y, G.cloud(.22, lambda x: 1300 * hump(x, 0, .07, .22)), a, g)
        add(y, bp(white(rng, .22), 350, 1500) * np.hanning(n(.22)), a, 1.2 * g)
        under(y, thud(rng, .15, 150, 90, .035), a + .02, .6 * g)
    return y


def roll_loop(rng, kind, sec=5.0):
    lo, hi, dmin, dmax, rate, bodyband, bg = {
        'dry': (1300, 8000, .0006, .004, 620, (700, 3500), .5),
        'pack': (600, 5200, .0008, .006, 900, (280, 1500), .9),
        'wet': (260, 2600, .0015, .011, 760, (160, 900), 1.3)}[kind]
    G = Grains(rng, lo, hi, 400, dmin, dmax, (1, 4) if kind != 'wet' else (1.5, 6))
    xf = .5
    # Uneven density: the ball's lumps bite at several unrelated periods, all of which fit the loop.
    ph = rng.uniform(0, 6.28, 4)
    dens = lambda x: rate * max(.45, 1 + .2 * np.sin(TAU * 4 * x / sec + ph[0]) + .2 * np.sin(TAU * 7 * x / sec + ph[1]) + .25 * np.sin(TAU * 13 * x / sec + ph[2]) + .25 * np.sin(TAU * 23 * x / sec + ph[3]))
    c = G.cloud(sec + xf, dens, alpha=2.0)
    L = len(c) / SR
    y = c + bg * bp(white(rng, L), *bodyband) * np.array([dens(v) / rate for v in t(L)[::480]]).repeat(480)[:len(c)]
    if kind == 'pack':
        for _ in range(7):
            add(y, stick_slip(rng, .12, rng.uniform(420, 620), rng.uniform(500, 760)), rng.uniform(0, sec), 1.6)
    if kind == 'wet':
        for _ in range(60):
            add(y, bubble(rng, rng.uniform(250, 900), rng.uniform(.03, .08)), rng.uniform(0, sec), rng.uniform(.6, 2.4))
    return loopify(y, sec, xf)


def rumble_loop(rng, sec=5.0):
    y = coloured(rng, sec + .5, -6)
    y = bp(y, 32, 150, 2)
    lump = 1 + .45 * np.sin(TAU * 9 * t(sec + .5) / sec) + .3 * np.sin(TAU * 14 * t(sec + .5) / sec + 1)
    # A little second harmonic so the weight still reads on laptop speakers.
    y = y / np.std(y) * lump
    y = y + .35 * bp(np.tanh(y * 1.2) ** 2, 80, 330, 1)
    return loopify(y, sec, .5)


def whump(rng, big):
    sec = 1.1 if big else .6
    y = np.zeros(n(sec))
    G = Grains(rng, 500, 5000)
    e = .5 if big else .28
    add(y, G.cloud(e, lambda x: (2300 if big else 1500) * hump(x, 0, .02, e)), 0, 1)
    under(y, bp(white(rng, .4), 110, 900) * decay(.4, .09 if big else .045, .003), 0, 1)
    under(y, thud(rng, sec, 105 if big else 150, 38 if big else 58, .15 if big else .075, .35), 0, 1.3)
    if big:                                               # powder puff settling
        add(y, bp(white(rng, .8), 1500, 6000) * env(.8, [(0, 0), (.08, 1), (.8, 0)]) ** 2, .05, .4)
    return y


def impact(rng, kind):
    if kind == 'snow':
        y = np.zeros(n(.4))
        add(y, Grains(rng, 600, 5000).cloud(.2, lambda x: 1500 * hump(x, 0, .01, .2)), 0, .9)
        under(y, thud(rng, .35, 170, 70, .055, .4), 0, 1.3)
        return y
    if kind == 'wood':
        return under(knock(rng, 1.0, .5), pat(rng, True), 0, .5)
    y = np.zeros(n(.7))
    f = rng.uniform(.9, 1.1)
    add(y, modal(.6, [(620 * f, 1, .05), (1480 * f, .7, .045), (2530 * f, .55, .035), (4100 * f, .35, .025), (6900 * f, .2, .015)], rng=rng), 0, 3)
    # Pond ice chirps: high frequencies travel faster, so energy sweeps down.
    c = t(.25)
    add(y, phase_osc(500 + 3500 * np.exp(-c / .03)) * decay(.25, .06, .002), .004, 1.2)
    under(y, thud(rng, .3, 130, 60, .07), 0, .5)
    return y


def knock(rng, size, sec=.35):
    f = 1 / size * rng.uniform(.95, 1.06)
    y = modal(sec, [(390 * f, 1, .035), (870 * f, .7, .025), (1510 * f, .45, .017), (2380 * f, .3, .011), (3700 * f, .15, .007)], rng=rng)
    return y + .5 * bp(white(rng, sec), 900, 4500) * decay(sec, .004, .0004)


def snap(rng, sec, f, tau):
    y = white(rng, sec) * decay(sec, tau, .0002)
    return reson(y, f, 1.5) + .6 * reson(y, f * 2.3, 2.5) + .4 * hp(y, 3000)


def crack(rng, level_):
    """0 tick, 1 split, 2 heavy fracture with a groan under it."""
    if level_ == 0:
        y = np.zeros(n(.2))
        add(y, snap(rng, .06, rng.uniform(1500, 2600), .003), 0, 1)
        for _ in range(rng.integers(1, 4)):
            add(y, snap(rng, .04, rng.uniform(1800, 3800), .002), rng.uniform(.015, .13), rng.uniform(.2, .6))
        return y
    if level_ == 1:
        y = np.zeros(n(.5))
        at = 0.0
        g = 1.0
        while at < .3:
            add(y, snap(rng, .09, rng.uniform(700, 2300), rng.uniform(.003, .008)), at, g)
            at += rng.exponential(.028) + .006
            g = rng.uniform(.25, .85) * (1 - at)
        under(y, thud(rng, .25, 240, 120, .05, .3), 0, .3)
        return y
    y = np.zeros(n(1.2))
    add(y, snap(rng, .2, 520, .02), 0, 1.6)
    add(y, snap(rng, .1, 1700, .007), .004, 1.2)
    at = .05
    while at < .75:
        add(y, snap(rng, .1, rng.uniform(450, 2000), rng.uniform(.004, .012)), at, rng.uniform(.2, .8) * (1.05 - at))
        at += rng.exponential(.045) + .008
    under(y, thud(rng, .9, 120, 44, .16, .3), 0, .6)
    add(y, groan(rng, .8, 150, 85), .1, .8)
    return y


def groan(rng, sec, f0, f1):
    """Load groan: slow stick-slip, dense enough to have pitch, irregular enough to sound unsafe."""
    m = n(sec)
    y = np.zeros(m)
    tt = np.linspace(0, 1, m)
    wob = np.interp(tt, np.linspace(0, 1, 9), rng.uniform(.8, 1.25, 9))
    f = (f0 + (f1 - f0) * tt) * wob
    i = 0.0
    while i < m:
        y[int(i)] = rng.uniform(.3, 1)
        i += SR / f[min(m - 1, int(i))] * (1 + rng.normal(0, .09))
    r = rng.uniform(.9, 1.1)
    out = reson(y, 310 * r, 5) + .8 * reson(y, 640 * r, 7) + .5 * reson(y, 1250 * r, 9) + .25 * reson(y, 2300 * r, 8)
    out *= np.interp(tt, [0, .2, .7, 1], [0, .8, 1, 0])
    return out / (np.max(np.abs(out)) + 1e-9)


def crumble(rng):
    y = np.zeros(n(1.0))
    add(y, whump(rng, False), 0, .7)
    add(y, Grains(rng, 450, 5000).cloud(.7, lambda x: 1900 * np.exp(-x / .2)), .01, 1)
    for _ in range(9):
        add(y, chunk(rng), rng.uniform(.06, .65), rng.uniform(.15, .55))
    return y


def chunk(rng):
    s = rng.uniform(.7, 1.6)
    y = np.zeros(n(.22))
    add(y, Grains(rng, 700, 4500, 80).cloud(.09, lambda x: 1500 * hump(x, 0, .006, .09)))
    return under(y, thud(rng, .2, 230 / s, 110 / s, .032 * s, .5), 0, 1.5)


def slide(rng, sec=1.1, wet=False):
    e = [(0, 0), (.35 * sec, .7), (.8 * sec, 1), (sec, 0)]
    fc = np.interp(t(sec), [0, .8 * sec, sec], [500, 1500, 700] if wet else [900, 3000, 1300])
    y = sweep_filter(white(rng, sec), fc, 1.0) * env(sec, e) * 1.5
    G = Grains(rng, 350 if wet else 800, 2600 if wet else 6000)
    y += G.cloud(sec, lambda x: 1100 * np.interp(x, [p[0] for p in e], [p[1] for p in e]), tail=0)[:len(y)]
    return y


def slump(rng):
    y = np.zeros(n(1.35))
    add(y, slide(rng, .7, True), 0, .8)
    add(y, whump(rng, False), .66, 1.1)
    add(y, footstep(rng, 'wet'), .68, .9)
    for _ in range(6):
        add(y, bubble(rng, rng.uniform(350, 900), .06), rng.uniform(.7, 1.15), rng.uniform(.4, 1.4))
    return y


def collapse(rng):
    y = np.zeros(n(2.6))
    add(y, crack(rng, 2), 0, .9)
    add(y, whump(rng, True), .16, 1.5)
    add(y, whump(rng, True), .52 + rng.uniform(-.04, .04), 1.1)
    add(y, whump(rng, False), .86, .9)
    add(y, Grains(rng, 350, 5500).cloud(1.5, lambda x: 2300 * hump(x, 0, .3, 1.5)), .15, .9)
    add(y, slide(rng, 1.2), .8, .5)
    at = .5
    while at < 2.2:
        add(y, chunk(rng), at, rng.uniform(.3, 1) * (1.1 - at / 2.6))
        at += rng.uniform(.04, .16) * (.7 + at)
    return y


def drip(rng, f):
    """Minnaert-like: a tiny tick, then a bubble ringing upward."""
    y = np.zeros(n(.22))
    add(y, hp(white(rng, .01), 2500) * decay(.01, .0012, .0002), 0, .25)
    tt = t(.18)
    y2 = phase_osc(f * (1 + .55 * (1 - np.exp(-tt / .03)))) * decay(.18, .02, .0015)
    return add(y, y2, .006, 1)


def plop(rng):
    y = np.zeros(n(.4))
    f = rng.uniform(330, 520)
    tt = t(.3)
    add(y, phase_osc(f * (1 + .9 * (tt / .1).clip(0, 1) ** 1.5)) * decay(.3, .045, .003), .012, 1)
    add(y, bp(white(rng, .1), 900, 4500) * decay(.1, .014, .001), 0, .5)
    for _ in range(3):
        add(y, bubble(rng, rng.uniform(900, 2000), .04), rng.uniform(.05, .2), rng.uniform(.1, .3))
    return y
