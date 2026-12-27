"""Face, eyes, lids, mouth, brows, hair. Morphs are analytic so lids and lashes follow the skin."""
import numpy as np
from lib import *
C = np.array([0, .925, 0.]); R0 = np.array([.166, .170, .158])
EYE = np.array([.060, .0, .099]); ER = .0415
SKIN = hexc('#B06E44'); BLUSH = hexc('#D9553A'); LIP = hexc('#A8493C'); DARK = hexc('#2A1510'); DEEP = hexc('#7E4527')

def sx(p): return np.clip(p[..., 0] / .005, -1, 1)          # soft sign: no seam on the midline
def head_pt(d):
    """Sculpted skull: unit direction -> head-local point."""
    d = nrm(d); p = d * R0; s = sx(p); q = p.copy(); a = p.copy(); a[..., 0] = np.abs(p[..., 0])
    def add(c, w, o):
        nonlocal q
        v = np.array(o, float) * gau(a, c, w); v[..., 0] *= s; q = q + v
    low = ss(-.03, -.15, p[..., 1]); q[..., 0] *= 1 - .13 * low; q[..., 2] += .006 * low
    add((.088, -.058, .108), .055, (.011, -.004, .012))        # cheeks
    add((0, -.135, .095), .045, (0, -.004, .015))              # chin
    add((.058, .052, .140), .035, (0, .002, .006))             # brow
    add((.060, -.002, .142), .036, (0, 0, -.013))              # sockets
    add((0, .004, .155), .022, (0, 0, .007))                   # bridge
    add((0, -.031, .156), .0165, (0, .005, .025))              # nose
    add((.0135, -.036, .155), .0115, (.004, 0, .007))          # wings
    add((0, -.080, .140), .042, (0, 0, .007))                  # muzzle
    add((0, -.106, .132), .014, (0, 0, -.004))                 # under-lip crease
    return q

Mx = np.array([1., 0, 0]); Mc = nrm(np.array([0, -.083 / R0[1], .137 / R0[2]])); My = np.cross(Mc, Mx)
def around_mouth(ax, ay):
    ang = np.hypot(ax, ay); k = np.where(ang > 1e-6, np.sin(ang) / np.maximum(ang, 1e-6), 1)
    return Mc * np.cos(ang)[..., None] + Mx * (ax * k)[..., None] + My * (ay * k)[..., None]

CORNER = np.array([.029, -.080, .140]); CHEEK = np.array([.086, -.050, .118]); JAW = np.array([0, -.01, .015])
def rotx(p, c, a):
    q = p - c; co, si = np.cos(a), np.sin(a)
    return c + np.stack([q[..., 0], q[..., 1] * co - q[..., 2] * si, q[..., 1] * si + q[..., 2] * co], -1)
MORPHS = ['open', 'smile', 'grimace', 'sad', 'puff', 'ooh']
def morph(name, p, low):
    """p head-local, low 0..1 = belongs to the jaw side of the lip line."""
    s = sx(p); a = p.copy(); a[..., 0] = np.abs(a[..., 0]); q = p.copy()
    def add(c, w, o, m=1.0):
        nonlocal q
        v = np.array(o, float) * gau(a, c, w) * np.asarray(m)[..., None]; v[..., 0] *= s; q = q + v
    if name == 'open':
        q = lerp(p, rotx(p, JAW, .30), low[..., None]); add(CORNER, .020, (-.004, -.007, 0)); add((0, -.07, .15), .02, (0, .003, 0), 1 - low)
    elif name == 'smile':
        add(CORNER, .024, (.013, .013, -.006)); add(CHEEK, .045, (.003, .010, .007)); add((0, -.083, .15), .02, (0, -.003, -.002)); add((.05, -.112, .11), .04, (.004, .003, 0))
    elif name == 'grimace':
        add(CORNER, .022, (.012, -.002, -.006)); add((0, -.08, .15), .030, (0, .006, .001), 1 - low); add((0, -.08, .15), .030, (0, -.008, .001), low)
        add(CHEEK, .05, (.002, .007, .006)); add((0, -.03, .165), .02, (0, .003, 0))
    elif name == 'sad':
        add(CORNER, .020, (.002, -.011, -.002)); add((0, -.078, .15), .017, (0, .005, .002)); add((0, -.092, .15), .014, (0, .003, .007), low); add((0, -.125, .12), .03, (0, .004, .004))
    elif name == 'puff':
        add((.082, -.068, .105), .048, (.021, 0, .017)); add(CORNER, .022, (-.012, 0, .004)); add((0, -.082, .15), .02, (0, 0, .006))
    elif name == 'ooh':
        add(CORNER, .022, (-.014, 0, .009)); add((0, -.082, .15), .024, (0, .004, .008), 1 - low); add((0, -.082, .15), .024, (0, -.009, .008), low); add((.08, -.06, .11), .04, (-.004, 0, -.003))
    return q

def skin_col(p, lip=None):
    a = p.copy(); a[..., 0] = np.abs(a[..., 0]); c = np.tile(SKIN, (*p.shape[:-1], 1))
    k = lambda o, w, m: gau(a, o, w) * m
    c = lerp(c, DEEP, ss(-.10, -.17, p[..., 1])[..., None] * .55)
    c = lerp(c, SKIN * 1.18, k((0, .05, .15), .05, .5)); c = lerp(c, BLUSH, k((.092, -.048, .118), .036, .62)); c = lerp(c, BLUSH, k((0, -.030, .185), .016, .50))
    c = lerp(c, DEEP * .85, k((.060, 0, .135), .030, .5)); c = lerp(c, DEEP * .7, k((.0075, -.047, .162), .0050, .12))
    return c if lip is None else lerp(c, LIP, lip[..., None])

def orient_out(g):
    a = g.v[np.array([q[:3] for q in g.f[-200:]])]; n = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); s = np.sum(n * (a.mean(1) - C))
    return g.f if s > 0 else [q[::-1] for q in g.f]
def head_nrm(x, y):
    e = .0012; a = on_head(x + e, y) - on_head(x - e, y); b = on_head(x, y + e) - on_head(x, y - e); return nrm(np.cross(a, b))
def build_skin():
    nphi = 61; phi = np.linspace(0, 2 * np.pi, nphi) - np.pi / 2; sn, cs = np.sin(phi), np.cos(phi)
    out = [.0, .018, .036, .056, .080, .11, .145, .18, .215, .25, .285, .32, .36, .40, .45, .50, .56, .63, .71, .80, .90, 1.02, 1.16, 1.34, 1.6, 1.95, 2.35, 2.9]
    wide = .185; rows, lows, lips = [], [], []; jaw = np.clip(-sn * 3, 0, 1); t = np.clip(1 - cs ** 6, 0, 1)
    for s in out:
        ax = lerp(wide + s * .75, s, ss(0, .55, s)); x = cs * ax; y = sn * s
        y = y + (.055 * (x / wide) ** 2 - .012) * (1 - ss(0, .30, s))                      # resting smile curve
        d = around_mouth(x, y); p = head_pt(d); n = nrm(p / R0 ** 2)
        thick = np.where(sn > 0, .0036, .0052) * t; prof = np.exp(-((s - np.where(sn > 0, .036, .046)) / .034) ** 2)
        rows.append(p + n * (thick * prof)[..., None] - n * (.0045 * np.exp(-(s / .012) ** 2)))
        lows.append(jaw * ss(1.25, .55, np.hypot(x, y))); lips.append(ss(.075, .045, s) * .62 * lerp(.5, 1, t))
    bag, blow = [], []                                          # mouth bag, from the lip line inward
    for dz, sc, oy in ((.006, 1.0, .002), (.016, 1.05, .006), (.034, .95, .012), (.056, .6, .010)):
        p = rows[0].copy(); p[:, 0] *= sc; p[:, 2] -= dz; p[:, 1] += sn * oy; bag.insert(0, p); blow.insert(0, jaw)
    P = np.array(bag + rows); low = np.array(blow + lows); nb = len(bag)
    col = skin_col(P, np.array([np.zeros(nphi)] * nb + lips)); col[:nb] = hexc('#4A1016'); col[nb - 1] = LIP * .55; col[nb] = LIP * .75
    hole = socket_hole(P); P0 = P; P = P + hole
    g = grid(P + C, uv=np.stack([P[..., 0], P[..., 1]], -1) * 6, w='head', mat='skin', cap0=True)
    g.col = np.concatenate([col.reshape(-1, 3), [hexc('#30080C')]])
    sunk = grid(P0 + C, cap0=True); g.nrm = nrm(normals(sunk.v, orient_out(sunk))); seam = g.nrm[nb * nphi:-1].reshape(len(out), nphi, 3); avg = nrm(seam[:, 0] + seam[:, -1]); seam[:, 0] = seam[:, -1] = avg; g.nrm[nb * nphi:nb * nphi + seam.shape[0] * nphi] = seam.reshape(-1, 3)
    d = np.hypot((np.abs(P0[..., 0]) - EYE[0]) / .062, (P0[..., 1] - EYE[1]) / .056); front = P0[..., 2] > .05; ns = np.exp(-np.sum((P0 - [0, -.040, .165]) ** 2, -1) / .032 ** 2)
    g.aofree = np.concatenate([(np.maximum(ss(1.8, 1.15, d), ns) * front).ravel(), [0]])
    near = (ss(1.9, 1.3, d) * front)[nb:]; own = g.nrm[nb * nphi:-1].reshape(len(out), nphi, 3); an = head_nrm(np.clip(P0[nb:, :, 0], -.125, .125), np.clip(P0[nb:, :, 1], -.09, .11))
    g.nrm[nb * nphi:-1] = nrm(lerp(own, an, near[..., None])).reshape(-1, 3)
    for m in MORPHS:
        k = morph(m, P0, low) + C + hole; g.keys[m] = np.concatenate([k.reshape(-1, 3), k[0, :-1].mean(0)[None]])
    return g

def socket_hole(P):
    """Sink the skull behind the eyeballs; the lids bridge the rim."""
    d = np.hypot((np.abs(P[..., 0]) - EYE[0] - .002) / .0555, (P[..., 1] - EYE[1] - .001) / .0500); m = ss(1.0, .80, d) * (P[..., 2] > .05)
    return m[..., None] * np.array([0, 0, -.034])
def on_head(x, y):
    """Head point whose x,y match (front side)."""
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float)); t = np.stack([x, y], -1); g = t.copy()
    def pt():
        a, b = g[..., 0] / R0[0], g[..., 1] / R0[1]
        return head_pt(np.stack([a, b, np.sqrt(np.clip(1 - a * a - b * b, .02, 1))], -1))
    for _ in range(14): g = g + (t - pt()[..., :2]) * .8
    return pt()

YAW = .16
def eye_dir(ax, ay):
    """Angles on the eyeball about a slightly outward-turned eye axis."""
    d = np.stack([np.sin(ax) * np.cos(ay), np.sin(ay), np.cos(ax) * np.cos(ay)], -1); c, s = np.cos(YAW), np.sin(YAW)
    return np.stack([d[..., 0] * c + d[..., 2] * s, d[..., 1], -d[..., 0] * s + d[..., 2] * c], -1)
def lid_curve(phi, mode):
    x = np.cos(phi); s = np.sin(phi); sh = np.abs(s) ** .82; arc = np.sqrt(np.clip(1 - x * x, 0, 1))
    y = np.where(s > 0, sh * .665, -sh * .60); close = -arc * .34
    if mode == 'blinkA': y = np.where(s > 0, lerp(y, close, .5), y)
    if mode == 'blinkB': y = np.where(s > 0, close, lerp(y, close, .85))
    if mode == 'squint': y = np.where(s > 0, y * .90, lerp(y, .12 * arc, .62))
    if mode == 'wide': y = y * np.where(s > 0, 1.17, 1.08)
    if mode == 'lidsad': y = np.where(s > 0, y * (.80 - .16 * x), y)
    return x * .98, y + .05 * x                                       # tiny outer-corner lift
LID = ['blinkA', 'blinkB', 'squint', 'wide', 'lidsad']
def lid_pts(mode):
    n = 41; phi = np.linspace(0, 2 * np.pi, n); ax, ay = lid_curve(phi, mode); s = np.sin(phi); d = eye_dir(ax, ay)
    H = on_head(EYE[0] + np.cos(phi) * .0585 + .003, EYE[1] + s * np.where(s > 0, .053, .050)) - np.array([0, 0, .0006])
    face = morph(mode, H, np.zeros(n)) if mode in MORPHS else H
    rows = [EYE + d * ER * .985, EYE + d * ER * 1.045]; e1 = EYE + d * ER * 1.075
    for t in (.08, .20, .35, .52, .70, .86, 1.0):
        a = lerp(e1, face, t); r = np.linalg.norm(a - EYE, axis=-1, keepdims=True); mn = ER * lerp(1.085, 1.0, ss(.5, 1, t)); puffy = np.sin(np.pi * min(1, t * 1.15)) * .0032
        a = EYE + (a - EYE) / r * np.maximum(r + puffy, mn if t < .75 else 0); rows.append(lerp(a, face, ss(.72, 1, t)))
    return np.array(rows), s
def orient(g):
    a = g.v[np.array([q[:3] for q in g.f])]; n = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); s = np.sum(n * (a.mean(1) - g.out)); g.f = g.f if s > 0 else [q[::-1] for q in g.f]; return g.f
def build_lid():
    P, s = lid_pts('rest'); col = skin_col(P)
    for i in (0, 1): col[i] = lerp(LIP * .8, DARK, np.clip(s * 3, 0, 1)[:, None])
    col[2] = lerp(col[2], DEEP * .7, .6); col[3] = lerp(col[3], DEEP, .25)
    g = grid(P + C, uv=P[..., :2] * 6, w='head', mat='skin'); g.col = col.reshape(-1, 3); g.out = EYE + C
    own = nrm(normals(g.v, orient(g))).reshape(P.shape); own[:, 0] = own[:, -1] = nrm(own[:, 0] + own[:, -1]); f = ss(3.0, 6.5, np.arange(len(P)))[:, None, None]
    g.nrm = nrm(lerp(own, head_nrm(P[..., 0], P[..., 1]), f)).reshape(-1, 3); g.aofree = np.repeat(ss(.8, 3.2, np.arange(len(P))), P.shape[1])
    for m in LID + MORPHS: g.keys[m] = lid_pts(m)[0].reshape(-1, 3) + C
    # lash line: a tapered tube riding the upper rim, flicked at the outer corner
    T = np.linspace(0, 1, 19); rad = .0026 * np.sin(np.pi * np.clip(T * .93 + .07, 0, 1)) ** .5 * lerp(1.15, .6, T) + .0003
    def lash(mode):
        ax, ay = lid_curve(np.linspace(.02, np.pi - .10, 19), mode)
        c = EYE + C + eye_dir(ax, ay) * ER * 1.085 + np.array([.006, .0035, -.001]) * np.exp(-(T / .10) ** 2)[:, None]
        return tube(c, np.stack([rad, rad * 1.5], -1), 6, up=(0, 0, 1), w='head', mat='brow', col=DARK * .5)
    l = lash('rest'); l.keys = {m: lash(m).v for m in LID}
    return g, l

def build_eye():
    """Exact ball; iris, depth and catchlights are shaded procedurally from the rest position."""
    return ellipsoid(EYE + C, (ER,) * 3, 20, 11, w='eye_L', mat='eye')
def build_brow():
    T = np.linspace(0, 1, 13)
    def mk(k):
        x = lerp(.024, .100, T); y = .049 + .017 * np.sin(np.pi * T ** .8 * .85) - .010 * T
        if k == 'browUp': y = y + .017 - .003 * T
        if k == 'browDown': y = y - .013 * (1 - T) ** 1.2 - .001; x = x - .005 * (1 - T)
        if k == 'browSad': y = y + .013 * (1 - T) ** 1.3 - .008 * T; x = x - .003 * (1 - T)
        c = on_head(x, y) + np.array([0, 0, .0022]) + C; r = .0062 * np.sin(np.pi * np.clip(T * .86 + .14, 0, 1)) ** .55 * lerp(1.1, .8, T) + .0004
        return tube(c, np.stack([r, r * .55], -1), 7, up=(0, 0, 1), section=lambda th, i: 1 + .10 * np.sin(3 * th + i * 1.9), w='head', mat='brow', col=hexc('#2B1712'))
    b = mk(''); b.keys = {k: mk(k).v for k in ('browUp', 'browDown', 'browSad')}
    return b
def build_mouth():
    """Upper teeth with one missing, lower teeth, tongue."""
    up, lowp = [], []; W = hexc('#FFF3E2')
    def tooth(a, r, y, z, h):
        co, si = np.cos(a), np.sin(a)
        return rbox(np.array([si * r, y, z + co * r]) + C, h, .5, 2, R=[[co, 0, si], [0, 1, 0], [-si, 0, co]], col=W, w='head', mat='mouth')
    for i, a in enumerate((-.62, -.37, -.125, .125, .37, .62)):
        if i == 3: continue
        big = 1.0 if i == 2 else .85
        up.append(tooth(a * .92, .046, -.0800 + .012 * (a / .62) ** 2, .0935, (.0056 * big, .0078 * big, .0026)))
    for a in (-.5, -.25, 0, .25, .5): lowp.append(tooth(a * .95, .043, -.0950, .0945, (.0050, .0056, .0024)))
    lowp.append(ellipsoid(np.array([0, -.0965, .106]) + C, (.0265, .0075, .029), 12, 7, w='head', mat='mouth', col=hexc('#D8524C')))
    for p in lowp: p.keys = {'open': rotx(p.v - C, JAW, .30) + C, 'ooh': p.v + np.array([0, -.006, 0])}
    for p in up + lowp: p.aofree = np.full(len(p.v), .6)
    return up + lowp

def curl(root, d, L, r, turns, amp, seed):
    """A springy tapered ringlet."""
    n = 11; T = np.linspace(0, 1, n); d = nrm(np.array(d, float)); a = nrm(np.cross(d, [.3, 1, .2])); b = np.cross(d, a); k = amp * ss(0, .35, T) * lerp(1, .75, T)
    th = seed * 2.1 + T * turns * 2 * np.pi
    c = np.array(root) + d * (T * L)[:, None] + a * (np.cos(th) * k)[:, None] + b * (np.sin(th) * k)[:, None] + np.array([0, -1, 0]) * (T ** 2 * L * .25)[:, None]
    rad = r * np.clip(np.sin(np.pi * (T * .80 + .2)), 0, 1) ** .6 + .0006
    g = tube(c, rad, 6, uvs=(1, 14), w='head', mat='hair', section=lambda t, i: 1 + .09 * np.cos(3 * t)); D, H = hexc('#26120D'), hexc('#74412A')
    g.col = np.concatenate([np.repeat(np.stack([lerp(D, H, t ** 1.4) for t in T]), 7, 0), np.stack([D, H])])
    return g
def build_hair():
    out = []
    for i, (x, L, r, t, am) in enumerate(((-.050, .042, .0085, 1.1, .008), (-.026, .055, .0100, 1.2, .010), (-.002, .062, .0110, 1.35, .011), (.024, .060, .0105, 1.2, .011),
                                          (.048, .050, .0090, 1.1, .009), (.070, .038, .0080, 1.0, .008), (.012, .040, .0085, 1.0, .010), (-.076, .030, .0075, 1.0, .007))):
        out.append(curl(on_head(x, .122) + C + [0, 0, .004], (.45 + x * 3, -.62, .62), L, r, t, am, i))        # escaping forelock
    for s in (1, -1):
        for i, (y, z, L) in enumerate(((.088, .078, .060), (.064, .086, .066), (.040, .074, .062))):
            x = s * (.166 * np.sqrt(1 - (y / .17) ** 2 - (z / .165) ** 2 * .93) - .002); out.append(curl(C + [x, y, z], (s * .55, -.75, .30), L, .0100, 1.2, .009, i + s))
    for i, x in enumerate(np.linspace(-.112, .112, 11)):                                                      # nape
        z = -np.sqrt(max(0, 1 - (x / .17) ** 2)) * .148; out.append(curl(C + [x, -.058 - .010 * (i % 2), z], (x * 3, -.8, -.55), .048 + .012 * (i % 3), .0125, 1.1, .010, i))
    return out
