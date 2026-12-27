"""Chunky ribbed hat with earflaps, braided ties and a yarn pom-pom."""
import numpy as np
from lib import *
from head import C, R0
TOM = hexc('#F0402A'); TOMD = hexc('#B42417'); CREAM = hexc('#FFEBD0'); MARI = hexc('#FFB000')

def dome_pt(th, v):
    """th 0 = front. v 0 rim .. 1 crown. Head-local."""
    y0 = .083 * np.cos(th) + .026                                   # rim sits high on the brow, low at the nape
    a = v * np.pi / 2; y = lerp(y0, .196, np.sin(a) ** .92); k = np.cos(a) ** .80
    slouch = -.022 * ss(.3, 1, v); r0 = np.sqrt(np.clip(1 - (y0 / .22) ** 2, 0, 1))
    return np.stack([np.sin(th) * .184 * k * r0, y, np.cos(th) * .180 * k * r0 + slouch - .004], -1)

def fixside(p):
    p.w = {k.replace('_L', '_R'): a for k, a in p.w.items()}
    return p

def dome():
    nr = 22; nu = nr * 4; th = np.linspace(0, 2 * np.pi, nu + 1); V = np.linspace(0, .985, 12); P, col = [], []
    for v in V:
        p = dome_pt(th, np.full_like(th, v)); n = nrm(p * [1, 1.1, 1] - [0, .02, -.01]); rib = np.abs(np.cos(th * nr / 2)) ** .6
        lump = noise(np.stack([np.sin(th) * 3, np.full_like(th, v * 5), np.cos(th) * 3], -1), 1, 2) * .0022
        P.append(p + n * ((.0085 * rib - .003) * (1 - ss(.82, 1, v)) + lump)[:, None] + C); col.append(lerp(TOMD * .75, TOM, (rib ** .7)[:, None]))
    uv = np.stack(np.meshgrid(th / 2 / np.pi * 22, V * 9), -1)
    d = grid(P, cap1=True, uv=uv, w='head', mat='knit'); d.col = np.concatenate([np.array(col).reshape(-1, 3), [TOMD]]); d.out = C
    return d

def band():
    nr = 28; th = np.linspace(0, 2 * np.pi, nr * 3 + 1); sec = np.linspace(0, 2 * np.pi, 11); P, col = [], []
    for s in sec:
        base = dome_pt(th, np.full_like(th, .02)); o = nrm(base * [1, 0, 1]); rib = np.abs(np.cos(th * nr / 2)) ** .7
        rr = .0125 + .0035 * rib
        P.append(base + o * (np.cos(s) * rr)[:, None] + np.array([0, 1, 0]) * (np.sin(s) * .0265 + .008) + o * .002 + C)
        stripe = np.cos(s) > 0 and abs(np.sin(s)) < .45
        col.append(lerp(CREAM * .5, CREAM, rib[:, None]) if stripe else lerp(TOMD * .8, TOM * .92, rib[:, None]))
    b = grid(P, uv=np.stack(np.meshgrid(th / 2 / np.pi * 30, sec / 2 / np.pi * 5), -1), w='head', mat='knit'); b.col = np.array(col).reshape(-1, 3); b.ring = True
    return b

def flap(side):
    """A thick pad curving round the cheek, sherpa lined, with a braided tie."""
    out = []; nu, nv = 13, 9; Po, Pi = [], []
    for j in range(nv):
        t = j / (nv - 1); wv = np.sqrt(np.clip(1 - (t * .97) ** 2.6, 0, 1)); ro, ri = [], []
        for i in range(nu):
            u = i / (nu - 1) * 2 - 1; ang = .5 * np.pi - u * .46 * wv; y = lerp(.083 * np.cos(ang) + .040, -.103, t); k = np.sqrt(max(.2, 1 - (y / .20) ** 2))
            r = np.array([np.sin(ang) * .176 * k, y, np.cos(ang) * .170 * k + .004]); n = nrm(r * [1, 0, 1]); e = (1 - np.abs(u) ** 4) * (1 - t ** 6)
            ro.append(r + n * (.004 + .013 * e)); ri.append(r + n * (.001 - .003 * e))
        Po.append(ro); Pi.append(ri)
    Po, Pi = np.array(Po) * [side, 1, 1] + C, np.array(Pi) * [side, 1, 1] + C
    uv = np.stack(np.meshgrid(np.linspace(0, 6, nu), np.linspace(0, 6, nv)), -1)
    a = grid(Po, uv=uv, w='head', mat='knit', col=TOM * .95); b = grid(Pi, uv=uv, w='head', mat='knit', col=CREAM * .9); a.out = C; b.inn = C; out += [a, b]
    edge = lambda Q: np.concatenate([Q[1:, 0], Q[-1, 1:-1], Q[1:, -1][::-1]])
    out.append(tube((edge(Po) + edge(Pi)) / 2, .0068, 8, uvs=(2, 60), w='head', mat='knit', col=CREAM))
    n = 16; T = np.linspace(0, 1, n); x0 = np.array([side * .158, .925 - .108, .012]); path = x0 + np.stack([side * .006 * np.sin(T * 3), -.098 * T, .006 * T], -1)
    w = chain(T, [('head', 0, .1), ('tie_L', .06, .06), ('tie2_L', .5, .15)])
    for k in range(3):
        ph = T * 10 * np.pi + k * 2.09; pp = path + np.stack([np.cos(ph) * .0036, 0 * T, np.sin(ph) * .0036], -1)
        q = tube(pp, np.full(n, .0042), 5, uvs=(1, 60), mat='knit', col=[TOM, CREAM, TOMD][k])
        q.w = {a_: np.concatenate([np.repeat(b_, 6), b_[[0, -1]]]) for a_, b_ in w.items()}; out.append(q if side > 0 else fixside(q))
    rng = np.random.RandomState(5); N = nrm(rng.normal(size=(16, 3)) * [1, .5, 1] + [0, -1.1, 0])
    t = tufts(path[-1] + N * .003, N, .030, .0052, rng, [TOM, CREAM, MARI], sides=4, bend=(0, -.3, 0), jitter=.12, w='tie2_L'); out.append(t if side > 0 else fixside(t))
    return out

def build_hat():
    return [dome(), band()] + flap(1) + flap(-1)

def build_pom():
    rng = np.random.RandomState(11); n = 212; i = np.arange(n) + .5; ph = np.arccos(1 - 2 * i / n); th = np.pi * (1 + 5 ** .5) * i
    N = np.stack([np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)], -1); c = np.array([0, 1.142, -.026]); s = N[:, 1] > -.93
    core = ellipsoid(c, (.034,) * 3, 12, 8, w='pom', mat='fur', col=CREAM * .35)
    t = tufts(c + N[s] * .024, N[s], .033, .0052, rng, [CREAM, CREAM * .94, CREAM * .88, CREAM, hexc('#FFE2B0')], sides=3, bend=(0, -.16, 0), jitter=.17, w='pom')
    return [core, t]
