"""carrot, coal, pebble, stick, pinecone, broom, birdie"""
import bmesh, math
import numpy as np
from mathutils import Vector
from lib import *

def carrot():
    it = Item('carrot'); it.at(np.eye(3) * 1.15); n, m = 40, 70; t = np.linspace(0, 1, m) ** 1.05; y = -.072 + .232 * t
    r = .0292 * (.80 * np.clip(1 - t, 0, 1) ** .62 + .20 * (1 - t) ** 2) * np.sqrt(np.clip(1 - ((.075 - np.minimum(t, .075)) / .078) ** 2, .03, 1)); r[-1] = .0009
    path = np.stack([.0075 * np.sin(t * 3.4) * t, y, .010 * t * t - .004 * np.sin(t * 5)], 1)
    ring = np.interp(t, np.linspace(0, 1, 60), np.random.default_rng(5).uniform(-1, 1, 60)) * .022
    def disp(P, path):
        d = P - path[:, None]; k = 1 + ring[:, None] + .06 * noise(P, 34, 3) + .02 * noise(P, 110, 4); return path[:, None] + d * k[..., None]
    it.tube(path, r, 'carrot', n, up=(0, 0, 1), disp=disp, uv=(1, 1), W=1 - t, cap=(1, 1))
    rng = np.random.default_rng(2)
    for i in range(9):                                             # cut leaf stalks
        a = i * 2.4; q = .0025 + .0085 * math.sqrt(i / 9); L = rng.uniform(.016, .034); b = A(math.sin(a) * q, -.068, math.cos(a) * q); d = unit(A(math.sin(a) * .45, -1, math.cos(a) * .45) + rng.normal(0, .1, 3))
        p = spline([b, b + d * L * .5 + rng.normal(0, .0012, 3), b + d * L], 6); g = mix(hexc('#7d9a35'), hexc('#4f7d2a'), np.linspace(0, 1, 6))
        it.tube(p, [.0032, .0029, .0026, .0026, .0027, .0028], 'leaf', 8, col=g)
        if i % 3 == 0: frond(it, b + d * L * .8, d, .042, rng)
    for i in range(16):                                            # soil crumbs stuck in the creases
        a, k = rng.random() * TAU, int(rng.uniform(4, m * .55)); dr = A(math.sin(a), 0, math.cos(a)); c = path[k] + dr * r[k] * .985; M_ = align(dr); z_ = rng.uniform(.0010, .0024)
        it.ball(c, 1., 'stone', 8, 5, disp=lambda P: (P * (z_ * 1.5, z_ * .55, z_) * (1 + .45 * noise(P, 1.7, i))[..., None]) @ M_.T, col='#6b4226')
    return [it]

def frond(it, p, d, L, rng):
    path = spline([p, p + d * L * .5 + rng.normal(0, .004, 3), p + d * L + rng.normal(0, .01, 3)], 9); it.tube(path, np.linspace(.0012, .0004, 9), 'leaf', 5, col='#4f7d2a')
    T, N, Bn = frames(path)
    for k in range(2, 9):
        for s in (-1, 1):
            e = unit(Bn[k] * s + T[k] * .7 + N[k] * rng.uniform(-.3, .3)); w = unit(np.cross(e, N[k])); l = L * .34 * (1.15 - k / 10)
            blade(it, path[k], e, w, l, l * .30, 'leaf', '#5f9433', '#8cba45', 4, .25)

def blade(it, p, d, w, L, wid, mat, c0, c1, m=5, cup=.2, tip=1., nrm_up=None, uv=(1, 1), curl=0., n=3, c2=None):
    """leaf / feather / scale blade: rows along d, width along w"""
    nn = unit(np.cross(d, w)); t = np.linspace(0, 1, m); prof = np.sin(np.clip(t * .86 + .14, 0, 1) ** tip * math.pi) ** .75; prof[-1] = .06 if m < 6 else .30; prof[-2] *= 1. if m < 6 else 1.12; u = np.linspace(-1, 1, n)
    P = p + t[:, None, None] * d * L + (u[None] * prof[:, None])[..., None] * w * wid + ((u[None] ** 2) * prof[:, None] * -cup * wid + (t[:, None] ** 2) * curl * L)[..., None] * nn
    col = mix(np.broadcast_to(hexc(c0) if isinstance(c0, str) else c0, (m, 3)), hexc(c1) if isinstance(c1, str) else c1, t)
    it.grid(P, mat, col=col, uv=uv, flip=False)

def coal_like(name, seed, dims, cuts, y0):
    rng = np.random.default_rng(seed); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.)
    for i in range(cuts):
        n = Vector(unit(rng.normal(0, 1, 3))); d = rng.uniform(.60, .86); g = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=g, plane_co=n * d, plane_no=n, clear_outer=True); e = [x for x in res['geom_cut'] if isinstance(x, bmesh.types.BMEdge)]
        if e: bmesh.ops.edgeloop_fill(bm, edges=e)
    bmesh.ops.dissolve_limit(bm, angle_limit=.24, verts=bm.verts[:], edges=bm.edges[:]); bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.05)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.045, segments=2, profile=.6, affect='EDGES', clamp_overlap=True)
    bmesh.ops.triangulate(bm, faces=bm.faces[:]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.verts.index_update()
    P = np.array([v.co[:] for v in bm.verts]); P += .025 * noise(P, 3.1, seed)[:, None] * unit(P); fs = [tuple(v.index for v in f.verts) for f in bm.faces]; bm.free()
    P = P * dims; P[:, 1] += y0; it = Item(name)
    c = mix(hexc('#1d1b26'), hexc('#383542'), np.clip(.5 + .6 * noise(P, 60, seed), 0, 1)); uv = []
    for f in fs:
        q = P[list(f)]; k = np.argmax(np.abs(np.cross(q[1] - q[0], q[2] - q[0]))); ax = [i for i in range(3) if i != k]; uv.append([tuple(v[ax] * 18) for v in q])
    it.add(P, fs, 'coal', uv, c); return it
def coal(): return [coal_like('coal', 11, (.031, .025, .028), 15, .007), coal_like('coal_b', 24, (.028, .026, .031), 13, .007), coal_like('coal_c', 37, (.032, .023, .027), 17, .006)]

def pebble():
    o = []
    for k, (nm, d, c) in enumerate([('pebble', (.0235, .0165, .0195), '#8d8790'), ('pebble_b', (.021, .0175, .0205), '#a5907c'), ('pebble_c', (.0245, .0155, .018), '#77808c')]):
        it = Item(nm); n, m = 36, 22; t = np.linspace(0, math.pi, m); a = np.arange(n) / n * TAU
        D = np.stack([np.sin(t)[:, None] * np.sin(a), np.repeat(-np.cos(t)[:, None], n, 1), np.sin(t)[:, None] * np.cos(a)], 2)
        q = np.sign(D) * np.abs(D) ** .95; P = q * (1 + .13 * noise(D, 1.1, k + 5) + .05 * noise(D, 2.6, k))[..., None] * d; P[..., 1] += .004
        b = np.exp(-((noise(P, 45, k + 9) * .8 + P[..., 1] * 60 + P[..., 0] * 50 + .35) / .16) ** 2) * (k != 1)       # quartz vein
        col = mix(np.broadcast_to(hexc(c), P.shape), hexc('#efe8e0'), b * .85) * (1 + .10 * noise(P, 90, 3))[..., None]
        boxgrid(it, P, 'stone', col.reshape(m, n, 3), 22); o.append(it)
    return o

def boxgrid(it, P, mat, col, scale):
    """closed grid with box-projected uvs: no pole pinch"""
    m, n = P.shape[:2]; Q = P.reshape(-1, 3); fs = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(m - 1) for j in range(n)]; uv = []
    for f in fs:
        q = Q[list(f)]; k = int(np.argmax(np.abs(np.cross(q[2] - q[0], q[3] - q[1])))); ax = [i for i in range(3) if i != k]; uv.append([tuple(v[ax] * scale + k * .37) for v in q])
    it.add(Q, fs, mat, uv, col.reshape(-1, 3), auto=True)

def twig(it, pts, r0, r1, n, seed, tile=.055, rows=None, buds=0, knots=(), base=True):
    pts = np.asarray(pts, float); L = np.linalg.norm(np.diff(pts, axis=0), axis=1).sum(); m = rows or max(7, int(L / .0085)); p = spline(pts, m); rng = np.random.default_rng(seed)
    p[1:-1] += rng.normal(0, .0005, (m - 2, 3)) * min(1, L / .15); t = np.linspace(0, 1, m); r = r0 + (r1 - r0) * t ** .8
    for k in knots: r = r + r0 * .42 * np.exp(-((t - k) * L / (r0 * 1.0)) ** 2)
    if not base: r[0] *= 1.35; r[1] *= 1.1
    def disp(P, path): d = P - path[:, None]; k = 1 + .13 * noise(P, 60, seed) + .09 * noise(P * (1, .35, 1), 190, seed + 1); return path[:, None] + d * k[..., None]
    c = mix(hexc('#c9a184'), hexc('#d9a67c'), np.clip(t * 1.1, 0, 1)) * (1 + .12 * noise(p, 40, seed))[:, None]
    it.tube(p, r, 'bark', n, tile=tile, disp=disp, col=c, cap=(0, 0))
    T = unit(p[-1] - p[-2]); it.ball(p[-1], r1 * 1.04, 'bark', n, 6, col='#e0b48a')
    fr = frames(p)
    for i in range(buds):
        k = int(m * (.35 + .6 * (i + .5) / buds)); a = i * 2.4; d = unit(fr[1][k] * math.cos(a) + fr[2][k] * math.sin(a) + fr[0][k] * 1.1); q = p[k] + d * r[k] * .9
        it.tube(np.array([q - d * .002, q + d * .002, q + d * .005, q + d * .009]), [r[k] * .55, r[k] * .62, r[k] * .5, .0004], 'bark', 6, col='#a8604a')
    return p, r
def cut_end(it, p, d, r, mat='wood'):
    """pale sawn end with growth rings, sits on a tube end; d points out"""
    M = align(d); a = np.arange(16) / 16 * TAU; k = np.linspace(1, 0, 9); y = np.array([0, .10, .12] + [.12] * 6) * r
    P = (np.stack([k[:, None] * np.sin(a) * r, np.repeat(y[:, None], 16, 1), k[:, None] * np.cos(a) * r], 2)) @ M.T + p
    c = [hexc(x) for x in ('#6b3f2e', '#8d5a3c', '#e2b27c', '#c78d58', '#e8bd88', '#cd955f', '#e6b981', '#c98e57', '#a86f42')]; it.grid(P, mat, True, uv=(1, .2), col=np.array(c), flip=False)

def stick():
    it = Item('stick')
    p, r = twig(it, [(0, -.14, 0), (.004, -.05, .002), (-.004, .08, 0), (.010, .20, .008), (.004, .30, .004), (.012, .36, .008)], .0135, .0098, 14, 1, knots=(.33, .62, .97), buds=0)
    cut_end(it, p[0], p[0] - p[1], r[0] * 1.02)
    h = p[-1]; trunk = it; it = Item('stick_fingers', (0, 0, 0), 'stick')
    f1, q1 = twig(it, [h - (0, .012, 0), (.022, .42, .012), (.020, .47, .022), (.040, .55, .020)], .0085, .0030, 10, 2, buds=3, knots=(.45,), base=False)
    f2, q2 = twig(it, [h - (0, .010, 0), (-.022, .405, .012), (-.055, .445, .004), (-.072, .50, .012)], .0078, .0028, 10, 3, buds=3, knots=(.5,), base=False)
    f3, q3 = twig(it, [h - (0, .006, 0), (.045, .385, .004), (.080, .405, .014), (.115, .455, .010)], .0070, .0026, 9, 4, buds=2, knots=(.5,), base=False)
    twig(it, [f1[len(f1) // 2], f1[len(f1) // 2] + (.022, .025, .012), f1[len(f1) // 2] + (.030, .055, .024)], .0040, .0018, 7, 5, base=False, buds=1)
    twig(it, [f2[len(f2) // 2], f2[len(f2) // 2] + (-.024, .012, .010), f2[len(f2) // 2] + (-.050, .020, .016)], .0038, .0018, 7, 6, base=False, buds=1)
    fingers = it; it = trunk; k = len(p) // 2 + 4; b = p[k]
    twig(it, [b, b + (-.035, .030, -.012), b + (-.055, .075, -.020), b + (-.088, .098, -.014)], .0068, .0024, 9, 7, base=False, buds=2, knots=(.55,))
    k = len(p) // 2 - 3; b = p[k]; q, w = twig(it, [b, b + (.018, .010, .012), b + (.032, .022, .020)], .0062, .0052, 9, 8, base=False); cut_end(it, q[-1], q[-1] - q[-2], .0055)      # snapped side branch
    rng = np.random.default_rng(3); T, N, Bn = frames(p)
    for i in range(9):                                             # lichen
        k = int(rng.uniform(.3, .95) * len(p)); a = rng.normal(1.2, .8); d = N[k] * math.cos(a) + Bn[k] * math.sin(a); s = rng.uniform(.004, .008); M_ = align(d)
        it.ball(p[k] + d * r[k] * .99, 1., 'stone', 10, 5, disp=lambda P: (P * (s, .0012, s * 1.5) * (1 + .5 * noise(P, 2.2, i))[..., None]) @ M_.T, col='#b9c78f')
    return [trunk, fingers]

def pinecone():
    it = Item('pinecone'); rng = np.random.default_rng(8); N = 88; H = .092; y0 = -.012
    prof = lambda t: .0215 * np.sin(np.clip(t * .90 + .10, 0, 1) ** .72 * math.pi) ** .72
    yy = np.linspace(0, 1, 12); it.revolve(np.stack([prof(yy) * .52 + .001, y0 + yy * H * .95], 1), 'bark', 12, col='#3a2118', cap=(1, 1))
    for i in range(N):
        t = i / (N - 1); a = i * 2.39996; e = float(np.interp(t, [0, .10, .30, .7, 1], [-.35, .02, .42, .95, 1.45]))        # opening angle: lower scales flare, tip closes
        R = prof(np.array(t)) * .5; o = A(math.sin(a), 0, math.cos(a)); s = A(math.cos(a), 0, -math.sin(a)); d = unit(o * math.cos(e) + A(0, 1, 0) * math.sin(e)); up = np.cross(s, d); up = up if up[1] * 1 + 0 > 0 or t > .9 else -up
        L = (.0225 * math.sin(math.pi * min(1, t * .80 + .22)) ** .6 + .0030) * rng.uniform(.93, 1.07); W = .0100 * math.sin(math.pi * min(1, t * .82 + .16)) ** .5 + .0015
        rows = np.array([0, .35, .62, .82, .95, 1.0]); w = np.array([.42, .72, .98, 1.0, .70, .20]) * W; th = np.array([.0014, .0018, .0026, .0040, .0032, .0010]); curl = np.array([0, .02, .07, .16, .25, .28]) * L * .9
        u = np.array([-1, -.6, 0, .6, 1.]); top, bot = [], []
        for k in range(6):
            c = o * R + d * L * rows[k] + up * curl[k] + A(0, y0 + t * H * .90, 0)
            top.append([c + s * w[k] * x + up * (th[k] * .5 * (1 - .75 * x ** 4) + .10 * w[k] * x * x) for x in u]); bot.append([c + s * w[k] * x + up * (-th[k] * .5 * (1 - .75 * x ** 4) + .10 * w[k] * x * x) for x in u[::-1]])
        P = np.concatenate([np.array(top), np.array(bot)], 1); c = np.array([hexc(x) for x in ('#5a3322', '#74452c', '#9a5f3a', '#c98d5c', '#ecc393', '#a8744a')])[:, None] * np.ones((1, 10, 1)) * rng.uniform(.88, 1.1); c[:, 5:] *= .72
        it.grid(P, 'cone', True, uv=(.6, .5), uvoff=tuple(rng.random(2)), col=c, cap=(0, 1))
        q = o * R + d * L * .90 + up * (curl[3] * 1.25 + .0022) + A(0, y0 + t * H * .90, 0); it.ball(q, (W * .30, .0016, .0020), 'cone', 6, 4, col='#f0d2a4')   # umbo
    it.tube(np.array([(0, y0 - .008, 0), (0, y0 + .004, 0)]), .0042, 'bark', 8, col='#6b3f2e'); return [it]

def broom():
    it = Item('broom'); rng = np.random.default_rng(4); y = np.linspace(-.14, .58, 34); p = np.stack([.006 * np.sin(y * 7), y, .004 * np.cos(y * 9)], 1)
    c = mix(hexc('#c98a52'), hexc('#a5683a'), np.clip(.5 + .5 * noise(p, 14, 2), 0, 1)); r = .0125 + .0009 * noise(p, 30, 3)
    it.tube(p, r, 'wood', 14, tile=.12, col=c, cap=(0, 0)); it.ball(p[0], .0128, 'wood', 14, 8, col='#c98a52')
    k = 6; it.tube(p[k + 1:k + 4], .0145, 'plastic', 14, col='#d8402c', cap=(1, 1))
    base = .555; flat = lambda t: (.026 + .098 * t ** 1.25, .022 + .020 * t)
    for i in range(340):                                           # bristles, flattened fan with loose strays
        a = rng.random() * TAU; q = math.sqrt(rng.random()) if i > 170 else rng.uniform(.93, 1.0); sx, sz = math.sin(a) * q, math.cos(a) * q; L = rng.uniform(.30, .355) * (1 - .07 * abs(sx)); m = 5; t = np.linspace(0, 1, m); st = rng.normal(0, .012 if rng.random() < .85 else .035, 2)
        P = np.stack([sx * flat(t)[0] + st[0] * t ** 2, base - .03 + L * t, sz * flat(t)[1] + st[1] * t ** 2 + .012 * t * t], 1)
        g = mix(hexc('#c98a34'), hexc('#ffd36e'), np.clip(t * .8 + rng.normal(.1, .16), 0, 1)) * rng.uniform(.82, 1.12); it.tube(P, np.linspace(.0027, .0016, m), 'straw', 3, col=np.clip(g, 0, 1), cap=(0, 1))
    t = np.linspace(0, .80, 8); a = np.arange(24) / 24 * TAU; X, Z = flat(t); tp = np.sqrt(np.clip(1 - (t / .82) ** 4, 0, 1)) * .92; X, Z = X * tp, Z * tp; it.grid(np.stack([X[:, None] * np.sin(a), np.repeat((base - .03 + .33 * t)[:, None], 24, 1), Z[:, None] * np.cos(a) + .012 * (t * t)[:, None]], 2), 'straw', True, uv=(6, 1), col=np.linspace(1, .55, 8)[:, None] * hexc('#8a5c28'), cap=(1, 1))
    for yy, rr, cc in ((.56, .030, '#d8402c'), (.60, .036, '#d8402c'), (.645, .046, '#d8402c')):       # twine lashings
        tt = (yy - base + .03) / .33; X, Z = flat(tt)
        for j in range(4):
            a = np.linspace(0, TAU, 33)[:-1]; ring = np.stack([(X + .0030) * np.sin(a), yy + (j - 1.5) * .0046 + .0008 * np.sin(a * 3 + j), (Z + .0030) * np.cos(a)], 1); rope(it, ring, .0026, cc)
    a = np.linspace(0, TAU, 25); hang = np.stack([.0145 * np.sin(a) * 1.3, -.128 - .026 + .026 * np.cos(a), .001 * np.sin(a)], 1)
    rope(it, hang[:-1], .0016, '#efe3cf'); return [it]
def rope(it, ring, r, col, mat='yarn', n=6, tile=None):
    """closed loop of cord"""
    m = len(ring); nx = np.roll(ring, -1, 0) - np.roll(ring, 1, 0); T = unit(nx); c = ring.mean(0); N = unit(ring - c); N = unit(N - T * (N * T).sum(1)[:, None]); Bn = np.cross(T, N); a = np.arange(n) / n * TAU
    P = ring[:, None] + (Bn[:, None] * np.cos(a)[None, :, None] + N[:, None] * np.sin(a)[None, :, None]) * r; P = np.concatenate([P, P[:1]]); L = np.linalg.norm(nx, axis=1).sum() / 2
    it.grid(P, mat, True, uv=(1, max(1, round(L / (tile or r * 14)))), col=col, flip=None if False else _out(P, ring))
def _out(P, ring):
    n = np.cross(P[0, 1] - P[0, 0], P[1, 0] - P[0, 0]); return bool(np.dot(n, P[0, 0] - ring[0]) < 0)

# ── cardinal ────────────────────────────────────────────────────────────────
RED, DK, WINE = hexc('#de2f22'), hexc('#8f1a1d'), hexc('#5a1420')
def birdie():
    b = Item('birdie'); g = spline([(0, .050, -.068, .007), (0, .056, -.046, .0225), (0, .063, -.018, .0335), (0, .074, .010, .0360), (0, .096, .026, .0318), (0, .115, .029, .0268), (0, .130, .030, .012)], 26)
    n = 30; T, N, Bn = frames(g[:, :3], (1, 0, 0)); a = np.arange(n) / n * TAU; P = g[:, None, :3] + (N[:, None] * np.sin(a)[None, :, None] * 1.02 + Bn[:, None] * np.cos(a)[None, :, None]) * g[:, 3][:, None, None]
    belly = sstep(.2, -.9, np.einsum('ijk,ijk->ij', unit(P - g[:, None, :3]), np.broadcast_to(A(0, .75, -.6), P.shape))); col = mix(np.broadcast_to(RED * .92, P.shape), hexc('#f2583c'), belly * .75) * (1 + .09 * noise(P, 120, 2))[..., None]
    P = P + unit(P - g[:, None, :3]) * (.0012 * noise(P, 170, 6))[..., None]; b.grid(P, 'feather', True, uv=(3, -2.2), col=np.clip(col, 0, 1), cap=(1, 1))
    for s in (-1, 1):
        sh = A(s * .0285, .092, .016); d0 = unit(A(-s * .10, -.36, -1))                                 # folded wing: coverts over primaries
        w = unit(np.cross(d0, A(s * 1., .25, 0))) * s
        for row, (cnt, L, W, off, c0, c1) in enumerate([(7, .062, .0090, .0085, DK * .8, WINE), (6, .040, .0088, .0112, RED * .72, DK), (6, .026, .0082, .0135, RED * .95, RED * .75)]):
            for k in range(cnt):
                f = k / (cnt - 1) - .5; p = sh + w * f * (.034 - row * .002) + d0 * (.026 - row * .013 + abs(f) * .004) + A(s, .12, 0) * (off - .0085 - abs(f) * .009 + .0006 * k * (1 if s > 0 else 1)); dd = unit(d0 + w * f * (.12 if row else -.28) + A(-s * .05, 0, 0))
                blade(b, p, dd, w * s, L * (1 - .25 * abs(f)), W * .92, 'feather', c0, c1, 7, -.22 * 1, .62, n=5, uv=(.16, .5), curl=-.05)
        b.ball(sh + d0 * .014 - A(s * .0065, 0, 0), (.0095, .0205, .0260), 'feather', 16, 10, col=RED * .93, uv=(1.4, .8))
        hip = A(s * .0125, .040, -.002); kn = A(s * .0155, .018, .001); ft = A(s * .0165, .0028, .004); b.ball(hip + (0, -.002, 0), (.0095, .0125, .0105), 'feather', 12, 8, col=RED * .85, uv=(1, .6))
        b.tube(spline([hip, kn, ft], 8), np.linspace(.0024, .0017, 8), 'horn', 7, col='#7a3f34')
        for ang, L in ((-.45, .017), (0, .020), (.45, .017), (math.pi, .013)):
            d = A(math.sin(ang + s * .15), 0, math.cos(ang + s * .15)); b.tube(np.array([ft, ft + d * L * .5 + A(0, .0014, 0), ft + d * L * .85, ft + d * L - A(0, .0024, 0)]), [.0019, .0017, .0015, .0004], 'horn', 6, col='#7a3f34')
    t = Item('birdie_tail', (0, .055, -.058), 'birdie')
    for k, f in enumerate((-3, 3, -2, 2, -1, 1, 0)):
        d = unit(A(f * .055, -.30, -1)); w = unit(A(1, abs(f) * -.05 * np.sign(f), 0)); blade(t, A(f * .0022, .054 + .0013 * (3 - abs(f)), -.050), d, w, .078 - abs(f) * .003, .0080, 'feather', RED * .72, DK * .9, 8, -.12 * -1, .55, n=5, uv=(.16, .7))
    h = Item('birdie_head', (0, .112, .024), 'birdie'); c = A(0, .127, .032); m, n = 26, 34; th = np.linspace(0, math.pi, m); a = np.arange(n) / n * TAU
    D = np.stack([np.sin(th)[:, None] * np.sin(a), np.repeat(np.cos(th)[:, None], n, 1), np.sin(th)[:, None] * np.cos(a)], 2); cd = unit(A(0, 1, -.42)); ang = np.arccos(np.clip(D @ cd, -1, 1)); side = np.abs(D[..., 0])
    R = .0262 * (1 - .07 * side) + .030 * np.exp(-(ang / .36) ** 1.5) * (1 - .55 * side) + .0022 * np.exp(-((D[..., 1] + .35) / .3) ** 2) * (D[..., 2] > 0); P = c + D * R[..., None]
    P += D * (.0007 * noise(P, 260, 3))[..., None]; fd = np.arccos(np.clip(D @ unit(A(0, -.20, 1)), -1, 1)); mk = 1 - sstep(.50, .62, fd + .05 * noise(D, 7, 2) + .22 * np.clip(D[..., 1], 0, 1))
    col = mix(np.broadcast_to(RED, P.shape), hexc('#f5543a'), sstep(.3, 1, side) * .4) * (1 + .08 * noise(P, 160, 5))[..., None]; col = mix(np.clip(col, 0, 1), hexc('#16101a'), mk)
    h.grid(P, 'feather', True, uv=(3, 1.6), col=col)
    for k in range(9):                                             # loose crest feathers
        f = (k % 3 - 1); d = unit(cd + A(f * .07, 0, -.06 - .15 * (k // 3))); p = c + cd * (.034 - .004 * (k // 3)) + A(f * .003, -.002 * (k // 3), -.004 * (k // 3)); blade(h, p, d, A(1, 0, 0), .027 - .003 * (k // 3), .0046, 'feather', RED, RED * .8, 6, .3, .6, uv=(.12, .3), curl=.10)
    for up, L, r0, cc in ((1, .0180, .0108, '#ff8a1e'), (-1, .0145, .0092, '#e86a10')):                   # stout seed-cracker beak
        tt = np.linspace(0, 1, 8); a = np.arange(16) / 16 * TAU; q = c + A(0, -.0045, .0205); rr = r0 * np.clip(1 - tt ** 1.5, .04, 1)
        X = np.sin(a) * rr[:, None] * .86; Y = np.cos(a); Y = np.where(Y * up > 0, Y, Y * .12) * rr[:, None] * (.95 if up > 0 else .75) - (tt ** 2.4 * .0026 * (up > 0))[:, None]; P = np.stack([X, Y, np.repeat((tt * L)[:, None], 16, 1)], 2) + q
        h.grid(P, 'horn', True, col=mix(hexc(cc) * .8, hexc(cc), sstep(0, .4, tt)), cap=(0, 1), uv=(1, .4))
    for s in (-1, 1):
        d = unit(A(s * .80, .20, .52)); e = c + d * .0232; h.ball(e, .0058, 'eye', 16, 12, col='#120c10'); a = np.linspace(0, TAU, 21)[:-1]; M = align(d); ring = (np.stack([np.sin(a), 0 * a, np.cos(a)], 1) * .0056 + (0, .0022, 0)) @ M.T + e; rope(h, ring, .0009, '#3a1518', 'horn')
    return [b, t, h]
