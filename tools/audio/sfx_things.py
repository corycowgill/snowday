"""Everything that is not snow: kit, decorations, UI, wipes, birds, wind."""
import numpy as np
from dsp import *
from sfx_snow import Grains, bubble, footstep, hump, knock, pat, slide, snap, thud, whump, chunk


def cloth(rng, sec, lo=700, hi=5200, strokes=2):
    y = np.zeros(n(sec))
    for k in range(strokes):
        d = sec / strokes * rng.uniform(.8, 1.1)
        w = bp(white(rng, d), lo, hi) * np.hanning(n(d)) ** 1.4
        w *= 1 + .5 * np.interp(t(d), np.linspace(0, d, 24), rng.uniform(-1, 1, 24))
        add(y, w, k * sec / strokes, rng.uniform(.6, 1))
    return y


def strap_creak(rng, sec, f0, f1):
    """Waxed cotton and mitten leather under load."""
    m = n(sec)
    y = np.zeros(m)
    tt = np.linspace(0, 1, m)
    f = np.interp(tt, np.linspace(0, 1, 7), np.linspace(f0, f1, 7) * rng.uniform(.75, 1.3, 7))
    i = 0.0
    while i < m:
        y[int(i)] = rng.uniform(.4, 1)
        i += SR / f[min(m - 1, int(i))] * (1 + rng.normal(0, .12))
    o = reson(y, 720, 5) + .8 * reson(y, 1320, 6) + .4 * reson(y, 2700, 5)
    return o * np.sin(np.pi * tt) ** .7


def lift_creak(rng):
    y = cloth(rng, .7, 500, 3800, 2) * .35
    under(y, strap_creak(rng, .5, 55, 95), .08, 1.3)
    add(y, Grains(rng, 700, 4000, 100).cloud(.4, lambda x: 260), .15, .1)
    return y


def lift_fail(rng):
    y = np.zeros(n(1.0))
    add(y, slide(rng, .28), .3, .5)
    under(y, strap_creak(rng, .35, 60, 120), 0, 1)
    add(y, pat(rng, False), .55, .35)
    add(y, cloth(rng, .35, 400, 2500, 1), .55, .5)
    return y


def deco(rng, kind):
    y = np.zeros(n(.9))
    press = Grains(rng, 700, 5000, 120).cloud(.16, lambda x: 900 * hump(x, 0, .05, .16))
    if kind == 'wood':
        add(y, press, 0, .5)
        under(y, knock(rng, rng.uniform(.8, 1.1)), .07, 2.2)
        under(y, thud(rng, .2, 160, 90, .035), .07, .5)
    elif kind == 'cloth':
        add(y, cloth(rng, .34, 500, 4500, 2), 0, 2.2)
        under(y, pat(rng, False), .3, .8)
    elif kind == 'plastic':
        add(y, press, 0, .35)
        f = rng.uniform(.92, 1.1)
        add(y, modal(.3, [(330 * f, 1, .05), (790 * f, .8, .035), (1290 * f, .5, .022), (2250 * f, .3, .012)], rng=rng), .05, 4)
        add(y, bp(white(rng, .03), 1500, 6000) * decay(.03, .003, .0003), .05, 2)
    elif kind == 'stone':
        add(y, press, .01, .8)
        f = rng.uniform(.9, 1.2)
        add(y, modal(.12, [(1500 * f, 1, .009), (2750 * f, .7, .007), (4300 * f, .4, .004)], rng=rng), .03, 4)
        under(y, thud(rng, .15, 240, 130, .025), .03, .5)
    elif kind == 'button':
        add(y, press, 0, .22)
        f = 1396.9 * 2 ** (rng.choice([0, 4, 7]) / 12)   # F major, like the score
        add(y, modal(.6, [(f, 1, .11), (f * 2.71, .4, .05), (f * 5.2, .16, .02)], rng=rng), .04, 2.2)
        add(y, bp(white(rng, .02), 3000, 9000) * decay(.02, .0015, .0002), .04, 1)
    elif kind == 'carrot':
        add(y, Grains(rng, 900, 6000, 200).cloud(.3, lambda x: 1500 * hump(x, 0, .2, .3)), 0, .9)
        tt = t(.12)
        add(y, phase_osc(180 + 260 * tt / .12) * decay(.12, .04, .006), .25, 3)
    elif kind == 'rubber':
        for at, g in ((0, 1), (.19, .8)):
            add(y, thud(rng, .25, 190, 78, .06, .4), at, 5 * g)
            tt = t(.12)
            add(y, phase_osc(380 + 140 * np.sin(TAU * 9 * tt)) * decay(.12, .025, .004), at + .01, 1.2 * g)
            add(y, press, at, .5 * g)
    elif kind == 'lights':
        for i in range(7):
            f = rng.choice([2093, 2349, 2637, 3136, 3520, 4186]) * rng.uniform(.997, 1.003)
            add(y, modal(.4, [(f, 1, .09), (f * 2.4, .25, .03)], rng=rng), .03 + i * .055 + rng.uniform(0, .02), rng.uniform(.4, 1))
        add(y, cloth(rng, .3, 1500, 6000, 2), 0, .3)
    elif kind == 'umbrella':
        add(y, snap(rng, .05, 1900, .004), 0, 1)
        add(y, bp(white(rng, .22), 180, 1100) * env(.22, [(0, 0), (.05, 1), (.22, 0)]) ** 1.5, .06, 4)
        add(y, thud(rng, .2, 170, 80, .04), .12, 1.5)
        add(y, press, .25, .7)
    return y


def pickup(rng, k):
    y = np.zeros(n(.7))
    add(y, cloth(rng, .16, 900, 6000, 1), 0, .35)
    tt = t(.07)
    add(y, phase_osc(260 + 700 * (tt / .07) ** 1.5) * decay(.07, .03, .003), 0, .8)
    for i, m in enumerate(((77, 84), (79, 84), (81, 89))[k]):   # small wooden-tine answer, in F
        f = 440 * 2 ** ((m - 69) / 12)
        add(y, modal(.45, [(f, 1, .12), (f * 2.0, .12, .07), (f * 5.4, .2, .015)]), .06 + .085 * i, .55)
    return y


def fell(rng):
    y = np.zeros(n(.6))
    add(y, pat(rng, False), 0, .9)
    add(y, knock(rng, .7), .0, 1.2)
    add(y, pat(rng, False), .16, .35)
    return y


def comic_tail(rng, k):
    y = np.zeros(n(2.6))
    if k == 0:                                            # bucket lid spinning down on the ice
        at, gap = 0.0, .17
        while gap > .018 and at < 2.0:
            f = 1 + .25 * (at / 2)
            add(y, modal(.35, [(690 * f, 1, .05), (1730 * f, .6, .04), (2950 * f, .3, .02)], rng=rng), at, .9 - .3 * at)
            at += gap
            gap *= .9
        add(y, knock(rng, 1.3), at + .02, 1.0)
        add(y, pat(rng, False), at + .3, .06)
    elif k == 1:                                          # carrot: tok... tok.. tok. toktok, then a tiny squeak
        at, gap, g = 0.0, .42, 1.0
        while gap > .035:
            add(y, modal(.12, [(560 * (1 + .04 * at), 1, .02), (1240, .4, .012), (2300, .2, .006)], rng=rng), at, g)
            at += gap
            gap *= .66
            g *= .84
        tt = t(.22)
        add(y, phase_osc(900 + 700 * np.sin(np.pi * tt / .22)) * np.hanning(len(tt)), at + .28, .2)
    else:                                                 # ruler-ish "boi-oi-oing" and one late clod
        tt = t(1.0)
        f = 118 * (1 + .10 * np.sin(TAU * (5 + 9 * tt) * tt)) * (1 + .35 * tt)
        b = sum(np.sin(h * TAU * np.cumsum(f) / SR) / h ** 1.2 for h in range(1, 9))
        add(y, lp(b, 2400) * decay(1.0, .28, .004), 0, .5)
        add(y, chunk(rng), 1.35, .16)
    return y


# ───────────────── UI: felt, zips, snaps
def ui_move(rng):
    y = np.zeros(n(.09))
    add(y, thud(rng, .08, rng.uniform(430, 480), 300, .012, .2), 0, 1)
    add(y, bp(white(rng, .05), 900, 3500) * decay(.05, .007, .001), 0, .35)
    return y


def press_stud(rng):
    y = np.zeros(n(.22))
    add(y, snap(rng, .02, 2600, .0012), 0, .5)
    add(y, modal(.12, [(1150, 1, .012), (2480, .8, .009), (4350, .4, .006)], rng=rng), .022, 1.1)
    add(y, thud(rng, .12, 330, 170, .025), .022, 1.3)
    return y


def zipper(rng, sec, up, short=False):
    """Teeth passing the slider: a click train whose rate follows the pull speed."""
    y = np.zeros(n(sec + .12))
    m = n(sec)
    sp = np.interp(np.arange(m) / m, [0, .12, .75, 1], [.35, .9, 1.0, .55] if up else [.5, 1.0, .85, .3])
    i = 0.0
    tooth = [reson(rng.standard_normal(260) * np.exp(-np.arange(260) / 34), rng.uniform(2600, 5200), 2.5) for _ in range(16)]
    while i < m:
        s = sp[int(i)]
        add(y, tooth[rng.integers(16)], i / SR, s * rng.uniform(.6, 1))
        i += SR / (s * (210 if not short else 170)) * rng.uniform(.93, 1.07)
    fc = np.interp(np.arange(len(y)) / len(y), [0, 1], [1000, 2300] if up else [2300, 1000])
    y = y + sweep_filter(y, fc, 5) * 1.6
    if not short:
        add(y, bp(white(rng, sec), 400, 1800) * np.hanning(m), 0, .12)
        under(y, press_stud(rng), sec - .02, 1.1)
    return y


def splat(rng):
    y = np.zeros(n(.7))
    add(y, Grains(rng, 500, 5500).cloud(.35, lambda x: 2600 * np.exp(-x / .06)), 0, 1)
    under(y, bp(white(rng, .25), 300, 2200) * decay(.25, .04, .001), 0, 1.2)
    under(y, thud(rng, .4, 190, 60, .07, .5), 0, 1.1)
    for _ in range(9):
        under(y, bubble(rng, rng.uniform(500, 1500), .05), rng.uniform(.04, .45), rng.uniform(.03, .15))
    return y


def splat_slide(rng):
    y = np.zeros(n(1.1))
    add(y, slide(rng, .9, True), 0, 1)
    tt = t(.7)
    add(y, phase_osc(620 - 330 * tt / .7 + 25 * np.sin(TAU * 11 * tt)) * np.hanning(len(tt)), .1, .35)  # wet glass squeak
    add(y, pat(rng, False), .9, .3)
    return y


def frost(rng):
    y = np.zeros(n(1.5))
    y[:] = Grains(rng, 3500, 11000, 200, .0004, .002).cloud(1.4, lambda x: 420 * hump(x, 0, .6, 1.4), tail=.1)[:len(y)] * .5
    for i in range(16):
        f = rng.uniform(2200, 6500)
        add(y, modal(.4, [(f, 1, .07), (f * 1.52, .5, .04)], rng=rng), rng.uniform(0, 1.05), rng.uniform(.3, 1))
    return y


def fwip(rng):
    tt = t(.3)
    y = sweep_filter(white(rng, .3), 500 + 2600 * np.sin(np.pi * tt / .3) ** 2, 1.6) * np.hanning(len(tt)) ** 1.5
    return add(np.concatenate([y * 2, np.zeros(n(.15))]), pat(rng, False), .25, .25)


def shutter(rng):
    y = np.zeros(n(.45))
    for at, f, g in ((0, 2300, .9), (.012, 1500, .6), (.095, 1900, 1.0), (.108, 900, .6)):
        add(y, snap(rng, .05, f, .003), at, g)
        add(y, modal(.08, [(f * .45, 1, .008), (f * 1.3, .5, .005)], rng=rng), at, .7 * g)
    m = t(.2)                                            # film wind
    w = np.zeros(len(m))
    for i in np.arange(0, .2, .0095):
        add(w, snap(rng, .01, 3300, .0008), i, .16)
    add(y, w, .2)
    return y


def star(rng, k):
    """Enamel badge slammed on felt; each one a chord tone higher."""
    y = np.zeros(n(1.6))
    add(y, thud(rng, .5, 170, 62, .09, .4), 0, 1.6)
    add(y, press_stud(rng), 0, .8)
    root = (72, 77, 81)[k]
    for iv, g in ((0, 1), (7 if k != 2 else 3, .5), (12, .45)):
        f = 440 * 2 ** ((root + iv - 69) / 12)
        add(y, modal(1.5, [(f, 1, .4), (f * 2.756, .32, .16), (f * 5.404, .12, .06)], rng=rng), .008, .55 * g)
    if k == 2:
        for i in range(10):
            f = 440 * 2 ** ((rng.choice([89, 93, 96, 101, 105]) - 69) / 12)
            add(y, modal(.5, [(f, 1, .12)], rng=rng), .1 + i * .05, .1)
    return y


# ───────────────── air
def wind_loop(rng, sec=14.0):
    x = coloured(rng, sec + 1, -4.5)
    T = t(sec + 1)
    g = 1 + .5 * np.sin(TAU * 1 * T / sec) + .3 * np.sin(TAU * 3 * T / sec + 2)
    y = sweep_filter(x, 210 + 170 * g, .75) * (.45 + .4 * g)
    pines = bp(white(rng, sec + 1), 900, 3800, 1) * (.35 + .3 * np.sin(TAU * 2 * T / sec + 1) + .2 * np.sin(TAU * 5 * T / sec)).clip(0) * .16
    return loopify(hp(y, 60) + pines, sec, 1.0)


def gust(rng):
    T = t(4.5)
    e = np.sin(np.pi * T / 4.5) ** 2
    y = sweep_filter(coloured(rng, 4.5, -3), 260 + 520 * e, 1.3) * e
    return y + .25 * sweep_filter(white(rng, 4.5), 620 + 380 * e + 40 * np.sin(TAU * 1.7 * T), 14) * e ** 2


def trickle_loop(rng, sec=9.0):
    """Meltwater in the gutter."""
    y = np.zeros(n(sec + .5))
    for _ in range(int(48 * sec)):
        f = np.exp(rng.uniform(np.log(450), np.log(2600)))
        add(y, bubble(rng, f, rng.uniform(.02, .07), rng.uniform(.2, .8)), rng.uniform(0, sec + .4), rng.uniform(.1, 1) ** 2)
    y += .05 * bp(white(rng, sec + .5), 900, 4200)
    return loopify(y, sec, .5)


def bird(rng, k):
    y = np.zeros(n(2.4))

    def whistle(at, d, f0, f1, g=1.0, vib=0.0, rate=28):
        tt = t(d)
        f = f0 + (f1 - f0) * tt / d + vib * np.sin(TAU * rate * tt)
        add(y, (phase_osc(f) + .06 * phase_osc(2 * f)) * np.sin(np.pi * tt / d) ** .6, at, g)

    if k == 0:                                            # two-note spring whistle
        whistle(0, .42, 3950, 3900); whistle(.52, .5, 3420, 3380, .85)
    elif k == 1:
        whistle(0, .4, 4100, 4050); whistle(.5, .22, 3560, 3530, .9); whistle(.75, .3, 3560, 3500, .8)
    elif k == 2:                                          # tit see-saw
        for i in range(4):
            whistle(i * .3, .11, 4700, 4500, .8); whistle(i * .3 + .14, .11, 3500, 3600, .7)
    elif k == 3:                                          # finch trill
        for i in range(13):
            whistle(i * .075, .055, 4400 - 60 * i, 3400 - 50 * i, .4 + .04 * i)
        whistle(1.05, .3, 3000, 4100, .7)
    elif k == 4:                                          # sparrow chatter
        for i in range(6):
            whistle(i * .19 + rng.uniform(0, .05), .07, rng.uniform(3000, 3800), rng.uniform(4200, 5000), rng.uniform(.4, .9))
    else:                                                 # cardinal down-slurs, for warm days
        for i in range(4):
            whistle(i * .42, .3, 4300, 2100, .5 + .12 * i)
    # The woods answer: a couple of soft late reflections put it at a distance.
    e = y.copy()
    for d_, g in ((.043, .35), (.089, .28), (.151, .2), (.263, .12)):
        add(y, lp(e, 3500, 1), d_, g)
    return lp(y, 6500, 1)
