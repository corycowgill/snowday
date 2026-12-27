"""Music instruments as short multisamples. Tuned to A440, dry; the room is added in the browser."""
import numpy as np
from dsp import *


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


def glock(rng, m):
    f = hz(m)
    k = (880 / f) ** .5
    y = modal(1.9, [(f, 1, .5 * k), (f * 2.756, .3, .2 * k), (f * 5.404, .1, .07 * k), (f * 1.003, .25, .55 * k)], .0008, rng)
    return y + .05 * bp(white(rng, 1.9), 3000, 9000) * decay(1.9, .003, .0003)      # felt-wrapped beater


def kalimba(rng, m):
    f = hz(m)
    k = (440 / f) ** .45
    tt = t(1.5)
    bend = f * (1 + .006 * np.exp(-tt / .012))
    y = phase_osc(bend) * decay(1.5, .34 * k, .0015)
    y += modal(1.5, [(f * 2.0, .16, .2 * k), (f * 5.42, .16, .05), (f * 11.2, .04, .02)], .001, rng)
    box = bp(white(rng, 1.5), 180, 900) * decay(1.5, .014, .001)
    return y + .32 * box


def bass(rng, m):
    """Upright pizzicato: dark string, wooden body, finger noise and a hint of growl."""
    f = hz(m)
    y = pluck(rng, f, 1.5, .16, 1.9, .23)
    tt = t(1.5)
    y = lp(y, 1500, 1)
    fund = phase_osc(f * (1 + .012 * np.exp(-tt / .03))) * decay(1.5, .42, .006)
    # Second and third partials carry the line on small speakers; the fundamental only underpins it.
    mids = sum(a * phase_osc(f * h * (1 + .01 * np.exp(-tt / .03))) * decay(1.5, d, .004) for h, a, d in ((2, .5, .3), (3, .3, .2), (4, .14, .13)))
    b = .8 * y + .36 * fund + .8 * mids
    b = b + .2 * reson(b, 98, 2.2) + .5 * reson(b, 205, 2) + .25 * reson(b, 640, 3)
    b += .22 * bp(white(rng, 1.5), 300, 1600) * decay(1.5, .009, .001)
    b = np.tanh(b * 1.1)
    return b * env(1.5, [(0, 1), (.8, .8), (1.5, 0)])


def clarinet(rng, m, sec=3.0):
    f = hz(m)
    tt = t(sec)
    vib = .0045 * np.interp(tt, [0, .35, .9, sec], [0, 0, 1, 1]) * np.sin(TAU * 5.1 * tt + rng.uniform(0, 1))
    scoop = -.012 * np.exp(-tt / .035)
    ph = TAU * np.cumsum(f * (1 + vib + scoop)) / SR
    a = 1 - np.exp(-tt / .022)
    swell = .82 + .18 * np.interp(tt, [0, .5, sec], [0, 1, .9])
    y = np.zeros(len(tt))
    for h in range(1, 20):
        if f * h > 9000:
            break
        g = (1 / h ** 1.15) if h % 2 else (.10 + .035 * h) / h
        g *= 1 / (1 + (f * h / 2300) ** 2.4)                 # mellow, no reed edge
        rise = 1 - np.exp(-tt / (.018 + .006 * h))           # upper partials speak later
        y += g * rise * (1 + .5 * vib / .0045 * .12 * h ** .5) * np.sin(h * ph)
    y *= a * swell
    breath = bp(white(rng, sec), max(500, f), max(1500, f * 3.2), 1) * .022 * (1 + 2.2 * np.exp(-tt / .04))
    return (y + breath * a) * env(sec, [(0, 1), (sec - .15, 1), (sec, 0)])


def accordion(rng, m, sec=3.4):
    f = hz(m)
    tt = t(sec)
    y = np.zeros(len(tt))
    for cents, g, o in ((-4, 1, 1), (5, .9, 1), (1, .22, 2)):
        ff = f * o * 2 ** (cents / 1200)
        p0 = rng.uniform(0, TAU)
        for h in range(1, 26):
            if ff * h > 7000:
                break
            y += g * np.sin(TAU * ff * h * tt + p0 * h) / h ** 1.05 / (1 + (ff * h / 1700) ** 2)
    bellows = 1 + .05 * np.sin(TAU * 4.3 * tt)
    return y * bellows * np.interp(tt, [0, .06, .3, sec - .2, sec], [0, .75, 1, .92, 0])


def pizz(rng, m):
    """Three plucked fiddles, never quite together."""
    y = np.zeros(n(.75))
    for k in range(3):
        s = pluck(rng, hz(m) * 2 ** (rng.uniform(-7, 7) / 1200), .7, .38, .34, .2 + .04 * k)
        add(y, s, k * rng.uniform(.002, .006), .6)
    y = y + .5 * reson(y, 290, 2) + .3 * reson(y, 520, 3)
    return lp(y, 5200, 1)


def stacc(rng, m, sec=.5):
    """Short bowed strings for the urgent layers."""
    f = hz(m)
    tt = t(sec)
    y = np.zeros(len(tt))
    for _ in range(5):
        ff = f * 2 ** (rng.uniform(-9, 9) / 1200)
        p = rng.uniform(0, TAU)
        for h in range(1, 22):
            if ff * h > 7500:
                break
            y += np.sin(TAU * ff * h * tt + p * h) / h / (1 + (ff * h / 2600) ** 2)
    e = np.interp(tt, [0, .012, .06, .19, sec], [0, 1, .8, .25, 0]) ** 1.2
    y = (y + 1.2 * bp(white(rng, sec), 1500, 5000) * np.exp(-tt / .012)) * e
    return y + .4 * reson(y, 450, 2)


def horn(rng, m, sec=2.2):
    """Soft FM horns for the fanfare."""
    f = hz(m)
    tt = t(sec)
    y = np.zeros(len(tt))
    for c in (-5, 0, 6):
        ff = f * 2 ** (c / 1200) * (1 + .003 * np.sin(TAU * 4.8 * tt + c) * np.interp(tt, [0, .4, .8], [0, 0, 1]))
        ph = TAU * np.cumsum(ff) / SR
        idx = 1.5 * (1 - np.exp(-tt / .05)) * (.65 + .35 * np.exp(-tt / .25)) * min(1.0, 500 / f) ** .5
        y += np.sin(ph + idx * np.sin(ph + .3)) + .2 * np.sin(2 * ph + .6 * idx * np.sin(ph))
    return lp(y, 4200, 1) * np.interp(tt, [0, .035, .12, .5, sec - .25, sec], [0, .85, 1, .85, .7, 0])


# ───────────────── kit
def kick(rng):
    return thud(rng, .4, 135, 58, .07, .15, .92) + .25 * bp(white(rng, .4), 700, 2500) * decay(.4, .005, .001)


def brush_tap(rng):
    y = bp(white(rng, .22), 900, 7500, 1) * decay(.22, .032, .004)
    return y + .8 * modal(.22, [(196, 1, .035), (331, .6, .025)], .002, rng)


def brush_swirl(rng):
    e = env(.5, [(0, 0), (.16, 1), (.3, .75), (.5, 0)]) ** 1.3
    y = sweep_filter(white(rng, .5), np.interp(t(.5), [0, .25, .5], [2600, 4600, 3200]), .7) * e
    return y * (1 + .25 * np.interp(t(.5), np.linspace(0, .5, 40), rng.uniform(-1, 1, 40)))


def finger_snap(rng):
    y = np.zeros(n(.25))
    for at, g in ((0, .35), (.011, 1), (.014, .7)):
        x = white(rng, .12) * decay(.12, .009, .0003)
        add(y, reson(x, 1750 * rng.uniform(.95, 1.05), 2.4) + .7 * reson(x, 2900 * rng.uniform(.95, 1.05), 3) + .1 * hp(x, 5000), at, g)
    return y


def clap(rng):
    y = np.zeros(n(.3))
    for at in (0, .009, .019, .027):
        add(y, bp(white(rng, .2), 800, 3600, 1) * decay(.2, .012 if at < .027 else .05, .0005), at + rng.uniform(0, .002), .8)
    return y


def shaker(rng):
    return bp(white(rng, .13), 4200, 10000) * env(.13, [(0, 0), (.022, 1), (.05, .35), (.13, 0)])


def tick(rng, f):
    return modal(.12, [(f, 1, .016), (f * 2.42, .45, .008), (f * 4.1, .2, .004)], .0004, rng)


def sleigh(rng):
    y = np.zeros(n(.5))
    for _ in range(14):
        f = rng.uniform(3800, 7800)
        add(y, modal(.4, [(f, 1, rng.uniform(.03, .1))], rng=rng), rng.exponential(.014), rng.uniform(.3, 1))
    return y


def tom(rng):
    return thud(rng, .5, 155, 88, .13, .15, .9)


def swell(rng):
    T = t(2.2)
    e = np.interp(T, [0, 1.75, 1.8, 2.2], [0, 1, .8, 0]) ** 2.6
    return hp(coloured(rng, 2.2, -1.5), 2500) * e
