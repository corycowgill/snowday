"""Mittens, clips, trousers, boots."""
import numpy as np
from lib import *
import skel
TOM = hexc('#F0402A'); TOMD = hexc('#B42417'); CREAM = hexc('#FFEBD0'); SPR = hexc('#1B7A70'); BARK = hexc('#8A4B2C'); SOLE = hexc('#33253F')
A = skel.A; TZ = np.array([0, 0, 1.]); BACK = np.cross(TZ, A)          # hand axes: thumb side, fingertips, back of hand

def build_mitten():
    """Sculpted in hand space: x across the palm toward the thumb, y toward the fingertips, z out of the back of the hand."""
    M = np.stack([TZ, A, BACK], 0)
    def f(p):
        palm = sell(p, (0, .036, 0), (.0325, .040, .0215)); tip = sell(p, (-.001, .066, -.004), (.0290, .036, .0190)); d = smin(palm, tip, .020)
        return smin(d, capsule(p, (.022, .018, -.004), (.043, .050, -.010), .0140, .0125), .013)
    v, q = sculpt(f, (-.05, -.02, -.045), (.075, .118, .045), .0045); v, q = reduce_mesh(v, q, .165, 2); W = v @ M + skel.WR + A * .006
    th = ss(.018, .034, v[:, 0] - .25 * (v[:, 1] - .03)) * ss(.0, .02, v[:, 1]) * ss(.085, .06, v[:, 1]) * .9; fi = ss(.040, .072, v[:, 1]) * (1 - th)
    out = [Part(W, q, v[:, :2] * 95, TOM, {'thumb_L': th, 'mitt_L': fi, 'hand_L': 1 - fi - th}, 'knit')]
    nr = 18; t = np.linspace(0, 2 * np.pi, nr * 2 + 1); P, col = [], []; rib = np.abs(np.cos(t * nr / 2)) ** .6      # ribbed gauntlet cuff over the sleeve
    for s, r, c in ((.014, .026, .6), (.010, .0315, .9), (-.004, .0385, 1), (-.020, .0430, 1), (-.034, .0450, 1), (-.040, .0425, .8), (-.034, .036, .45), (-.010, .030, .3)):
        rr = r + .0026 * rib * (s < .012); P.append(skel.WR + A * s + TZ * (np.cos(t) * rr)[:, None] + BACK * (np.sin(t) * rr * .96)[:, None])
        cc = CREAM if -.030 < s < -.015 else TOM; col.append(lerp(cc * .45, cc, rib[:, None]) * c)
    n = 8 * len(t); k = grid(P, uv=np.stack(np.meshgrid(t * 3, np.arange(8) * .8), -1), mat='knit', w={'hand_L': np.full(n, .55), 'foreTw_L': np.full(n, .45)}); k.col = np.array(col).reshape(-1, 3); out.append(k)
    # mitten clip: elastic strap from sleeve to cuff on the outside of the wrist
    T = np.linspace(0, 1, 9); st = skel.WR - A * .075 + BACK * .0560; en = skel.WR - A * .022 + BACK * .0465
    s = tube(lerp(st, en, T[:, None]) + BACK * (np.sin(T * np.pi) * .006)[:, None], np.tile([.0062, .0018], (9, 1)), 8, up=tuple(BACK), mat='rubber', col=hexc('#1FA193'))
    m = len(s.v); s.w = {'foreTw_L': np.full(m, .8), 'hand_L': np.full(m, .2)}; out.append(s); R = np.stack([TZ, A, BACK], 1)
    for c, h, a in ((en + BACK * .001, (.0085, .0085, .0034), .6), (st, (.0080, .0070, .0032), 1.0)):
        b = rbox(c, h, .35, 2, R=R, mat='metal', col=hexc('#E9EDF2')); m = len(b.v); b.w = {'foreTw_L': np.full(m, a), 'hand_L': np.full(m, 1 - a)}; out.append(b)
    return out

def trouser_sdf(p):
    a = p.copy(); a[..., 0] = np.abs(a[..., 0]); hip = sell(p, (0, .385, .002), (.130, .100, .120))
    th = capsule(a, (.066, .385, 0), (.069, .235, .006), .0700, .0600); sh = capsule(a, (.069, .235, .006), (.072, .165, -.010), .0600, .0500)
    d = smin(smin(th, sh, .02), hip, .030); y = p[..., 1]; ang = np.arctan2(a[..., 0] - .068, p[..., 2])
    fold = np.sin(y * 210 + 1.3 * np.sin(ang * 2) + np.sign(p[..., 0]) * .8) * .0032 * np.exp(-((y - .212) / .022) ** 2)
    fold = fold + np.sin(y * 150 + 2 * np.cos(ang + .5)) * .0024 * np.exp(-((y - .255) / .028) ** 2) * ss(.4, -.6, np.cos(ang))
    return smax(d - fold - noise(p, 34, 3) * .0012, .168 - y, .006)

def leg_w(x, y, k):
    kn = ss(.268, .200, y); h = ss(.330, .425, y)
    return {'thigh' + k: x * (1 - h) * (1 - kn), 'shin' + k: x * kn * (1 - h)}, h
def build_trousers():
    v, q = sculpt(trouser_sdf, (-.155, .12, -.14), (.155, .50, .14), .0082); v, q = reduce_mesh(v, q, .22, 2); y, s = v[:, 1], v[:, 0]; w = {}
    for sg, k in ((1, '_L'), (-1, '_R')):
        d, h = leg_w(ss(-.022, .022, s * sg), y, k); w.update(d)
    w['hips'] = h; ang = np.arctan2(np.abs(s) - .068, v[:, 2]); col = np.tile(SPR, (len(v), 1)) * (1 + noise(v, 30, 1) * .08)[:, None]
    out = [Part(v, q, np.stack([ang / np.pi * 6, y * 16], -1), col, w, 'canvas')]; yy = np.linspace(.385, .205, 11); r = np.linspace(.06, .17, 80)
    for sg, k in ((1, '_L'), (-1, '_R')):                                     # contrast side piping
        p = [[sg * (r[np.argmax(trouser_sdf(np.stack([sg * r, np.full(80, yv), 0 * r], -1)) > 0)] + .0008), yv, 0] for yv in yy]
        t = tube(p, np.tile([.0045, .0030], (11, 1)), 6, up=(sg, 0, 0), mat='canvas', col=TOM); t.w, h = leg_w(1.0, t.v[:, 1], k); t.w['hips'] = h; out.append(t)
    return out

X = .073
def boot_sdf(p):
    d = capsule(p, (X, .185, -.012), (X, .070, -.012), .0560, .0500); foot = sell(p, (X, .047, .030), (.0500, .0440, .0790)); heel = sell(p, (X, .046, -.018), (.0470, .046, .0480))
    d = smin(smin(d, foot, .034), heel, .02); y = p[..., 1]
    crease = np.sin((y + p[..., 2] * .5) * 230) * .0016 * np.exp(-((y - .095) / .022) ** 2) * ss(-.02, .04, p[..., 2])
    return smax(d - crease, .012 - y, .006)
def boot_w(v):
    toe = ss(.042, .078, v[:, 2]) * ss(.13, .08, v[:, 1]); sh = ss(.098, .150, v[:, 1])
    return {'toe_L': toe * (1 - sh), 'shin_L': sh, 'foot_L': (1 - toe) * (1 - sh)}
def build_boot():
    out = []
    def add(fn, lo, hi, res, ratio, sm, col, mat):
        v, q = reduce_mesh(*sculpt(fn, lo, hi, res), ratio, sm); out.append(Part(v, q, np.stack([v[:, 2] * 14 + v[:, 0] * 14, v[:, 1] * 14], -1), col, boot_w(v), mat))
    add(boot_sdf, (0, 0, -.09), (.146, .26, .13), .0062, .17, 2, BARK, 'leather')
    add(lambda p: smax(smax(boot_sdf(p) - .0042, .072 - p[..., 2] - (.030 - p[..., 1]) * .5, .004), p[..., 1] - .062, .006), (0, 0, .03), (.146, .09, .13), .0055, .22, 2, SOLE * 1.35, 'rubber')
    def sole(p):
        a = np.abs(p[..., 0] - X); z = p[..., 2]; w = lerp(.0445, .0515, ss(-.03, .05, z))
        outl = np.hypot(np.maximum(a - w + .036, 0), np.maximum(np.maximum(z - .076, -.034 - z), 0)) - .038
        return smax(smax(outl, np.abs(p[..., 1] - .0155) - .0155, .006), .0055 * (np.sin(z * 190) > .1) - p[..., 1], .001)
    add(sole, (0, -.01, -.09), (.146, .045, .13), .0060, .18, 1, SOLE, 'rubber')
    a = np.linspace(0, 2 * np.pi, 29); out.append(sherpa(np.stack([X + np.sin(a) * .0580, .188 + .004 * np.cos(a), -.012 + np.cos(a) * .0580], -1), np.tile([.0150, .0205], (29, 1)), 'shin_L', closed=True, seed=5))
    zz = np.linspace(0, .12, 160)
    for y in (.118, .096, .077):                                              # laces hug the tongue
        p = []
        for xx in np.linspace(-.027, .027, 7):
            yy = y + abs(xx) * .25; ins = np.where(boot_sdf(np.stack([np.full(160, X + xx), np.full(160, yy), zz], -1)) < 0)[0]; p.append([X + xx, yy, zz[ins[-1]] + .001])
        t = tube(p, .0042, 5, mat='knit', col=TOM, uvs=(1, 60)); t.w = boot_w(t.v); out.append(t)
        for e in (p[0], p[-1]): b = ellipsoid(e, (.0055,) * 3, 6, 5, mat='metal', col=hexc('#E9C27A')); b.w = boot_w(b.v); out.append(b)
    return out
