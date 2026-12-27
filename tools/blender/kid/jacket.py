"""Quilted puffer: baffled torso and sleeves, collar, zip, pockets, fur-trimmed hood, embroidered back patch, scarf."""
import numpy as np
from lib import *
import skel
MAR = hexc('#FFA800'); MARD = hexc('#E07A00'); YOKE = hexc('#F58A00'); CREAM = hexc('#FFEBD0'); TOM = hexc('#F0402A'); PLUM = hexc('#3A2360')
Y = [.330, .355, .42, .50, .58, .64, .675, .705, .735]
RX = [.134, .151, .160, .153, .143, .131, .110, .086, .082]
RZ = [.123, .139, .141, .141, .130, .117, .101, .086, .084]
SEAMS = np.array([.338, .392, .447, .502, .557, .611, .661, .703])

def torso_pt(th, y, puff=0.0):
    rx, rz = curve(Y, RX, y), curve(Y, RZ, y); s, c = np.sin(th), np.cos(th); e = 2.25
    k = (np.abs(s) ** e + np.abs(c) ** e) ** (-1 / e); z0 = 0 * th
    o = nrm(np.stack([s * k / rx, z0, c * k / rz], -1)); y = z0 + y
    return np.stack([s * k * rx, y, c * k * rz + .004 - .010 * ss(.55, .72, y)], -1) + o * np.asarray(puff)[..., None], o
def pillow(t): return (1 - np.abs(2 * t - 1) ** 2.6) ** .75

def torso_w(P):
    y = P[..., 1]; x = P[..., 0]; w = chain(y, [('hips', 0, .1), ('spine1', .475, .035), ('spine2', .545, .035), ('chest', .605, .035)])
    hem = ss(.44, .34, y) * .42; tot = 0; extra = {}
    for s, k in ((1, '_L'), (-1, '_R')):
        sh = ss(.075, .125, x * s) * ss(.60, .66, y)
        extra['thigh' + k] = hem * ss(-.03, .09, x * s); extra['clav' + k] = sh * .55; extra['arm' + k] = sh * .20
    tot = np.clip(sum(extra.values()), 0, 1)
    for k in w: w[k] = w[k] * (1 - tot)
    return {**w, **extra}
def flatw(w): return {k: np.asarray(a).reshape(-1) for k, a in w.items()}

def build_torso():
    nu = 59; th = np.linspace(0, 2 * np.pi, nu) + np.pi; P, col, vv = [], [], []; nb = len(SEAMS) - 1
    rows = [(b, t) for b in range(nb) for t in (0, .09, .30, .60, .88)] + [(nb - 1, 1.0)]
    front = np.exp(-(np.abs((th % (2 * np.pi) + np.pi) % (2 * np.pi) - np.pi) / .10) ** 2)
    for b, t in rows:
        y = np.full(nu, lerp(SEAMS[b], SEAMS[b + 1], t)); y = y - .010 * np.cos(th) ** 2 * ss(.5, .34, y)   # hem dips front and back
        lump = noise(np.stack([np.sin(th) * 2.6, y * 26, np.cos(th) * 2.6], -1), 1, b)
        pinch = np.sin(th * 34 + b * 2.0 + 2 * np.sin(th * 5 + b)) * np.exp(-(min(t, 1 - t) / .16) ** 2)
        amp = .0175 * (1 - .35 * ss(.62, .70, y)) * (1 + .22 * lump)
        P.append(torso_pt(th, y, pillow(t) * amp * (1 - .75 * front) + pinch * .0011 - .002)[0])
        col.append(np.tile(lerp(MARD * .62, MAR if b < 5 else YOKE, .25 + .75 * min(1, pillow(t) * 1.15)), (nu, 1))); vv.append(b + t)
    P = np.array(P); g = grid(P, uv=np.stack(np.meshgrid(np.linspace(0, 9, nu), np.array(vv)), -1), w=flatw(torso_w(P)), mat='puffer')
    g.col = np.array(col).reshape(-1, 3); g.out = np.array([0, .5, 0])
    return [g, hem_band(), collar()]

def hem_band():
    nr = 40; th = np.linspace(0, 2 * np.pi, nr * 2 + 1); H, hc = [], []; rib = np.abs(np.cos(th * nr / 2)) ** .6
    for a, yy, ins in ((0, .350, -.008), (1, .340, .002), (2, .325, .003), (3, .309, -.001), (4, .302, -.010), (5, .316, -.020), (6, .40, -.030)):
        y = np.full_like(th, yy) - .010 * np.cos(th) ** 2; p, o = torso_pt(th, np.maximum(y, .33), 0 * th); p[:, 1] = y
        H.append(p + o * (ins + .0030 * rib * (0 < a < 5))[:, None]); hc.append(lerp(TOM * .30, TOM * .95, rib[:, None]) if a < 5 else np.tile(PLUM * .3, (len(th), 1)))
    H = np.array(H); h = grid(H, uv=np.stack(np.meshgrid(th * 7, np.arange(7) * .8), -1), w=flatw(torso_w(H)), mat='knit'); h.col = np.array(hc).reshape(-1, 3); h.out = np.array([0, .33, 0]); h.lead = 3 * nr * 2
    return h

def collar():
    th = np.linspace(0, 2 * np.pi, 41); K, kc = [], []
    for y, r, c in ((.690, .080, .5), (.700, .098, .7), (.716, .103, 1), (.733, .101, 1), (.747, .093, .9), (.750, .084, .7), (.738, .076, .5), (.70, .070, .3)):
        K.append(np.stack([np.sin(th) * r, np.full_like(th, y) - .010 * np.cos(th), np.cos(th) * r * .98 - .004], -1)); kc.append(np.tile(YOKE * c, (41, 1)))
    K = np.array(K); n = 8 * 41
    k = grid(K, uv=np.stack(np.meshgrid(np.linspace(0, 5, 41), np.linspace(0, 1, 8)), -1), w={'chest': np.full(n, .75), 'neck': np.full(n, .25)}, mat='puffer'); k.col = np.array(kc).reshape(-1, 3)
    return k

def front_line(y, x=0.0, lift=0.0):
    y = np.asarray(y, float); th = np.arcsin(np.clip(x / curve(Y, RX, y), -.95, .95))
    return torso_pt(th, y, np.full_like(y, .0045 + lift))[0]

def build_trim():
    out = []
    def put(g): g.w = flatw(torso_w(g.v)); out.append(g)
    p = front_line(np.linspace(.345, .715, 38)); put(tube(p + [0, 0, .0005], np.tile([.0105, .0040], (38, 1)), 8, up=(0, 0, 1), mat='puffer', col=TOM * .8, uvs=(1, 10)))
    for i, y in enumerate(np.linspace(.350, .710, 40)):                          # moulded zip teeth
        a = front_line(np.array([y]), 0, .0040)[0]; put(rbox(a + [(.0022 if i % 2 else -.0022), 0, .0004], (.0040, .0026, .0022), .4, 1, col=hexc('#FFE3A8'), mat='metal'))
    a = front_line(np.array([.690]), 0, .008)[0]; put(rbox(a + [0, -.004, 0], (.0060, .0085, .0030), .4, 2, col=hexc('#FFD27A'), mat='metal'))
    put(rbox(a + [0, -.026, .003], (.0050, .0150, .0026), .5, 2, col=TOM, mat='rubber'))
    for s in (1, -1):                                                              # slanted welt pockets
        p = front_line(np.linspace(.408, .474, 9), s * np.linspace(.098, .072, 9), .0100)
        put(tube(p, np.tile([.0100, .0050], (9, 1)), 8, up=(0, 0, 1), mat='puffer', col=hexc('#E87800'), uvs=(1, 12)))
    return out

def build_sleeve():
    A = skel.A; S = skel.SH - A * .024 + np.array([-.004, .004, 0]); W = skel.WR; n = 6; nu = 20
    rows = [(b, t) for b in range(n) for t in (0, .10, .32, .66, .90)] + [(n - 1, 1.0)]
    X = nrm(np.cross([0, 0, 1.], A)); Z = np.array([0, 0, 1.]); th = np.linspace(0, 2 * np.pi, nu); P, col, V = [], [], []
    for b, t in rows:
        s = (b + t) / n; r = float(curve([0, .15, .45, .8, 1], [.045, .0555, .0520, .0465, .0400], s))
        lump = noise(np.stack([np.cos(th) * 1.5, np.full(nu, b * 2.3 + t * 2), np.sin(th) * 1.5], -1), 1, 9)
        rr = r + pillow(t) * .0115 * (1 + .25 * lump) + np.sin(th * 15 + b * 1.7) * np.exp(-(min(t, 1 - t) / .16) ** 2) * .0010 - .001
        P.append(S + (W - S) * s + X * (np.cos(th) * rr)[:, None] + Z * (np.sin(th) * rr * 1.02)[:, None])
        col.append(np.tile(lerp(MARD * .62, YOKE if b < 1 else MAR, .25 + .75 * min(1, pillow(t) * 1.15)), (nu, 1))); V.append(b + t)
    P = np.array(P); w = chain((P - skel.SH) @ A, [('clav_L', -1, .1), ('armTw_L', -.004, .030), ('arm_L', .062, .040), ('fore_L', .128, .034), ('foreTw_L', .195, .035)])
    g = grid(P, uv=np.stack(np.meshgrid(np.linspace(0, 4, nu), V), -1), w=flatw(w), mat='puffer'); g.col = np.array(col).reshape(-1, 3)
    return g

def build_hood():
    """Folded-down hood: a fat U round the nape with a sagging pouch, sherpa rim and cream lining."""
    n = 23; T = np.linspace(-1, 1, n); a = T * 2.15; k = np.cos(T * np.pi / 2) ** .8; nu = 17; th = np.linspace(0, 2 * np.pi, nu); P, col = [], []
    path = np.stack([np.sin(a) * lerp(.094, .118, k), .728 - .030 * k, -np.cos(a) * lerp(.090, .118, k) - .004], -1); c, s = np.cos(th), np.sin(th)
    for i in range(n):
        o = nrm(path[i] * [1, 0, 1] + [0, 0, .004]); r = lerp(.014, .040, k[i]); drop = lerp(.012, .078, k[i] ** 1.3)
        seam = 1 - .16 * np.exp(-((np.abs(a[i]) - .50) / .07) ** 2); y = np.where(s > 0, s * r * .85, s * drop) * seam
        off = c * r * np.where(s > 0, 1, 1 - s * s * .45) * seam + .012 * k[i]; P.append(path[i] + o * off[:, None] + np.array([0, 1, 0]) * y[:, None])
        inner = ss(.25, .75, s) * ss(.35, -.25, c); col.append(lerp(MAR * .96, CREAM * .8, inner[:, None]) * (1 - .3 * (1 - seam) / .16))
    P = np.array(P); hw = ss(0, .75, k) * .9; wh = np.repeat(hw, nu)
    g = grid(P, uv=np.stack(np.meshgrid(np.linspace(0, 2, nu), np.linspace(0, 7, n)), -1), mat='puffer', w={'hood': wh, 'chest': 1 - wh}); g.col = np.array(col).reshape(-1, 3)
    e = (P[:, 2] + P[:, 3]) / 2; t = sherpa(e[1:-1], (.0095 + .0060 * k[1:-1]), {'hood': hw[1:-1], 'chest': 1 - hw[1:-1]}, seed=2)   # boucle roll along the opening
    return [g, t]

def build_patch():
    s = np.linspace(-1, 1, 13); r = .054; yc = .487; U, V = np.meshgrid(s, s); q = np.maximum(np.abs(U), np.abs(V)); l = np.maximum(np.hypot(U, V), 1e-6)
    U, V = U * q / l, V * q / l; y = yc + V * r; x = -U * r; th = np.pi - np.arcsin(np.clip(x / curve(Y, RX, y), -.9, .9)); d = np.hypot(U, V)
    p, _ = torso_pt(th, y, .0215 - .0060 * ss(.86, 1, d))
    g = grid(p, uv=np.stack([U * .5 + .5, V * .5 + .5], -1), mat='patch', w=flatw(torso_w(p))); g.out = np.array([0, .5, 0])
    return [g]

SC = [CREAM, hexc('#137A70')]
def build_scarf():
    out = []; n = 39; T = np.linspace(0, 1, n); u15 = np.linspace(0, 1, 11)
    def fold(th, i): return 1 + .10 * np.sin(3 * th + i * .22) + .06 * np.sin(5 * th - i * .31)
    for lay, (y, r, a0, ry) in enumerate(((.738, .108, .5, .0290), (.762, .101, 2.6, .0265))):
        a = a0 + T * 2 * np.pi; p = np.stack([np.sin(a) * r, y + .006 * np.sin(a * 2 + lay) - .016 * np.cos(a) * (1 - .3 * lay), np.cos(a) * r + .002], -1)
        g = tube(p, np.tile([.0195, ry], (n, 1)), 10, caps=False, section=fold, mat='scarf'); g.uv = np.stack([np.tile(u15, n), np.repeat(T * 6.0, 11)], -1)
        m = len(g.v); g.w = {'chest': np.full(m, .45 - .1 * lay), 'neck': np.full(m, .55 + .1 * lay)}; out.append(g)
    k = ellipsoid((.047, .722, .112), (.026, .030, .021), 16, 10, mat='scarf'); k.v = k.v + noise(k.v, 60)[:, None] * .0014; k.uv = k.uv * [1, .9]; m = len(k.v)
    k.w = {'chest': np.full(m, .6), 'neck': np.full(m, .4)}; out.append(k); rng = np.random.RandomState(2)
    for nm, sg, x0, y0, L, cv in (('F', 1, .045, .715, .185, lambda t: .116 + .042 * np.sin(np.minimum(t * 1.2, 1) * np.pi / 2)),
                                  ('B', -1, -.055, .745, .205, lambda t: -.108 - .078 * np.sin(np.minimum(t * 1.6, 1) * np.pi / 2) + .012 * t)):
        m = 16; t = np.linspace(0, 1, m); p = np.stack([x0 + sg * .012 * t, y0 - L * t, cv(t)], -1); wd = .024 + .007 * ss(0, .5, t); j = 'scarf' + nm
        g = tube(p, np.stack([wd, .0078 + .004 * (1 - t)], -1), 10, up=(0, 0, 1), section=lambda th, i: 1 + .05 * np.sin(4 * th + i * .5), mat='scarf')
        g.uv = np.concatenate([np.stack([np.tile(u15, m), np.repeat(t * 3.0 + .15, 11)], -1), [[.5, .15], [.5, 3.15]]])
        g.w = {a: np.concatenate([np.repeat(b, 11), b[[0, -1]]]) for a, b in chain(t, [('chest', 0, .1), (j + '1', .05, .05), (j + '2', .38, .10), (j + '3', .70, .10)]).items()}; out.append(g)
        pts = p[-1] + np.stack([np.tile(np.linspace(-1, 1, 9), 2) * wd[-1] * .85, np.zeros(18), np.repeat([-.003, .003], 9)], -1)
        out.append(tufts(pts, np.tile([0., -1, 0], (18, 1)), .030, .0040, rng, SC, sides=4, jitter=.10, w=j + '3'))
    return out
