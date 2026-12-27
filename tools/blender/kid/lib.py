"""Geometry helpers. Everything is authored in game space: +Y up, +Z = the way the kid faces, +X = the kid's left."""
import numpy as np

def hexc(h, k=1.0):
    h = h.lstrip('#'); c = np.array([int(h[i:i+2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) * k
def ss(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
def lerp(a, b, t): return a + (b - a) * t
def nrm(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def gau(p, c, s): return np.exp(-np.sum((p - np.asarray(c, float)) ** 2, -1) / (s * s))[..., None]
def curve(xs, ys, x):
    """Smooth (Catmull-Rom style) interpolation through keys; ys may be vectors."""
    xs = np.asarray(xs, float); ys = np.asarray(ys, float); x = np.clip(np.asarray(x, float), xs[0], xs[-1])
    m = np.gradient(ys, xs, axis=0)
    i = np.clip(np.searchsorted(xs, x, side='right') - 1, 0, len(xs) - 2)
    h = xs[i + 1] - xs[i]; t = (x - xs[i]) / h
    if ys.ndim > 1: h = h[..., None]; t = t[..., None]
    return ((2*t**3-3*t**2+1)*ys[i] + (t**3-2*t**2+t)*h*m[i] + (-2*t**3+3*t**2)*ys[i+1] + (t**3-t**2)*h*m[i+1])
_r = np.random.RandomState(7); _K = _r.normal(size=(9, 3)); _K /= np.linalg.norm(_K, axis=1)[:, None]; _P = _r.uniform(0, 6.28, 9)
def noise(p, f=1.0, seed=0.0):
    p = np.asarray(p, float) * f + seed * 3.17; o = 0
    for i in range(9): o = o + np.sin(p @ _K[i] * (1 + .37 * i) + _P[i] + 1.3 * np.sin(p @ _K[(i + 4) % 9] + i)) / (1 + .3 * i)
    return o / 4.2

class Part:
    def __init__(s, v, f, uv=None, col=(1, 1, 1), w=None, mat='', keys=None):
        s.v = np.asarray(v, float); s.f = [tuple(int(i) for i in q) for q in f]; n = len(s.v)
        s.uv = np.zeros((n, 2)) if uv is None else np.asarray(uv, float)
        c = np.asarray(col, float); s.col = np.tile(c, (n, 1)) if c.ndim == 1 else c
        s.w = w if isinstance(w, dict) else ({w: np.ones(n)} if w else {}); s.mat = mat; s.keys = keys or {}; s.nrm = None
    def mirror(s):
        """The kid's right side from the left one."""
        def m(v): v = v.copy(); v[:, 0] *= -1; return v
        w = {(k[:-2] + '_R' if k.endswith('_L') else k[:-2] + '_L' if k.endswith('_R') else k): a for k, a in s.w.items()}
        o = Part(m(s.v), [q[::-1] for q in s.f], s.uv.copy(), s.col.copy(), w, s.mat, {k: m(a) for k, a in s.keys.items()})
        o.nrm = None if s.nrm is None else m(s.nrm); return o

def join(parts):
    parts = list(parts); o = 0; F = []; names = {}; kn = []
    for p in parts:
        for k in p.w: names[k] = 1
        kn += [k for k in p.keys if k not in kn]
    n = sum(len(p.v) for p in parts); W = {k: np.zeros(n) for k in names}
    for p in parts:
        F += [tuple(i + o for i in q) for q in p.f]
        for k, a in p.w.items(): W[k][o:o + len(p.v)] += a
        o += len(p.v)
    return Part(np.concatenate([p.v for p in parts]), F, np.concatenate([p.uv for p in parts]), np.concatenate([p.col for p in parts]),
                W, parts[0].mat, {k: np.concatenate([p.keys.get(k, p.v) for p in parts]) for k in kn})

def grid(P, cap0=False, cap1=False, uv=None, **kw):
    """P[row][col] -> quads. For closed sections the last column duplicates the first (UV seam); normals are welded at export."""
    P = np.asarray(P, float); nr, nc = P.shape[:2]; v = P.reshape(-1, 3); f = []
    for r in range(nr - 1):
        for c in range(nc - 1):
            a = r * nc + c; f.append((a, a + 1, a + nc + 1, a + nc))
    if uv is None:
        U, V = np.meshgrid(np.linspace(0, 1, nc), np.linspace(0, 1, nr)); uv = np.stack([U, V], -1)
    uv = np.asarray(uv, float).reshape(-1, 2); extra = []; eu = []
    for on, r, rev in ((cap0, 0, True), (cap1, nr - 1, False)):
        if on:
            ci = len(v) + len(extra); extra.append(P[r, :-1].mean(0)); eu.append(uv[r * nc:(r + 1) * nc].mean(0))
            for c in range(nc - 1):
                a = r * nc + c; f.append((a + 1, a, ci) if rev else (a, a + 1, ci))
    if extra: v = np.concatenate([v, extra]); uv = np.concatenate([uv, eu])
    return Part(v, f, uv, **kw)

def frames(path, up=(0, 1, 0)):
    """Parallel-transported frames along a polyline: tangent, side, normal."""
    path = np.asarray(path, float); T = nrm(np.gradient(path, axis=0)); N = np.zeros_like(T)
    n = np.asarray(up, float); n = n - T[0] * (n @ T[0])
    if np.linalg.norm(n) < 1e-4: n = np.array([1., 0, 0]) - T[0] * T[0][0]
    N[0] = nrm(n)
    for i in range(1, len(T)): N[i] = nrm(N[i - 1] - T[i] * (N[i - 1] @ T[i]))
    return T, np.cross(N, T), N

def tube(path, rad, nseg=10, up=(0, 1, 0), caps=True, section=None, uvs=(1, 1), **kw):
    """Sweep. rad: scalar, (n,) or (n,2) side/normal radii. section(theta, i)->scale."""
    path = np.asarray(path, float); T, S, N = frames(path, up); rad = np.asarray(rad, float)
    if rad.ndim == 0: rad = np.full(len(path), float(rad))
    if rad.ndim == 1: rad = np.stack([rad, rad], -1)
    th = np.linspace(0, 2 * np.pi, nseg + 1); P = []
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    for i in range(len(path)):
        k = section(th, i) if section else 1.0
        P.append(path[i] + S[i] * (np.cos(th) * rad[i, 0] * k)[:, None] + N[i] * (np.sin(th) * rad[i, 1] * k)[:, None])
    uv = np.stack(np.meshgrid(th / 2 / np.pi * uvs[0], L * uvs[1]), -1)
    return grid(P, cap0=caps, cap1=caps, uv=uv, **kw)

def ellipsoid(c, r, nu=16, nv=10, **kw):
    th = np.linspace(0, 2 * np.pi, nu + 1); ph = np.linspace(.02, np.pi - .02, nv)
    P = [[np.array(c) + np.array(r) * [np.sin(p) * np.sin(t), -np.cos(p), np.sin(p) * np.cos(t)] for t in th] for p in ph]
    return grid(P, cap0=True, cap1=True, **kw)

def weld(v, f, eps=1e-6):
    key = np.round(v / eps).astype(np.int64); _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    return v[idx], [tuple(dict.fromkeys(int(inv[i]) for i in q)) for q in f]

def rbox(c, h, b=.3, n=3, R=None, **kw):
    """Rounded box: a cube-sphere pushed out to a superellipsoid."""
    vs, fs = [], []; s = np.linspace(-1, 1, n + 1)
    for ax in range(3):
        for sg in (-1, 1):
            o = len(vs)
            for i in s:
                for j in s:
                    p = [0, 0, 0]; p[ax] = sg; p[(ax + 1) % 3] = i * sg; p[(ax + 2) % 3] = j; vs.append(p)
            for i in range(n):
                for j in range(n):
                    a = o + i * (n + 1) + j; fs.append((a, a + n + 1, a + n + 2, a + 1))
    v = np.array(vs, float); q = nrm(v); e = 2 + 6 * (1 - b)
    k = (np.abs(q) ** e).sum(-1, keepdims=True) ** (-1 / e); v = q * k * np.array(h)
    if R is not None: v = v @ np.asarray(R).T
    v, fs = weld(v + np.array(c), fs)
    return Part(v, fs, v[:, :2] * 8, **kw)

def tufts(pts, nor, L, r, rng, cols, bend=(0, 0, 0), jitter=.35, sides=5, w=None, mat='fur'):
    """Chunky yarn or sherpa clumps: soft teardrops that lean with the pile. Normals follow the pile, so a coat of them shades as one fluffy mass."""
    V, F, C, UV, own, Nn = [], [], [], [], [], []
    th = np.arange(sides) * 2 * np.pi / sides
    for i, (p, n) in enumerate(zip(pts, nor)):
        n = nrm(np.asarray(n, float)); d = nrm(n + rng.normal(size=3) * jitter)
        l = L * rng.uniform(.75, 1.2); a = nrm(np.cross(d, rng.normal(size=3))); b = np.cross(d, a); o = len(V)
        c = np.array(cols[rng.randint(len(cols))]) * rng.uniform(.9, 1.08); bd = np.array(bend) * l + rng.normal(size=3) * l * .10
        for t, rr, sh in ((0, r * .8, .55), (.55, r, .90)):
            for k in th:
                q = a * np.cos(k) + b * np.sin(k); V.append(p + d * l * t + bd * t * t + q * rr); C.append(c * sh); UV.append((k, t)); own.append(i); Nn.append(nrm(n * .9 + q * .55 + d * t * .3))
        V.append(p + d * l + bd); C.append(c * 1.04); UV.append((0, 1)); own.append(i); Nn.append(nrm(n * .6 + d * .6))
        for k in range(sides):
            k2 = (k + 1) % sides; F += [(o + k, o + k2, o + sides + k2, o + sides + k), (o + sides + k, o + sides + k2, o + 2 * sides)]
    p = Part(V, F, UV, np.array(C), None, mat); own = np.array(own); n = len(p.v); p.nrm = np.array(Nn)
    p.w = {w: np.ones(n)} if isinstance(w, str) else {k: a[own] for k, a in w.items()}
    return p

def sherpa(path, rad, w, up=(0, 1, 0), closed=False, nseg=11, col=None, seed=0, uvk=38):
    """A fat boucle roll: lumpy tube, the curls themselves come from the sherpa normal map."""
    path = np.asarray(path, float); g = tube(path, rad, nseg, up=up, caps=not closed, mat='sherpa'); n = len(path); r = np.max(rad)
    if closed: g.v[-(nseg + 1):] = g.v[:nseg + 1]
    m = n * (nseg + 1); c = np.repeat(path, nseg + 1, 0); o = nrm(g.v[:m] - c); q = g.v.copy(); q[:m] += o * (noise(g.v[:m], 150, seed) * r * .20 + noise(g.v[:m], 330, seed) * r * .10)[:, None]
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]); tot = L[-1]; k = max(1, round(tot * uvk)) / tot if closed else uvk
    g.uv[:m] = np.stack([np.tile(np.linspace(0, 1, nseg + 1) * max(1, round(6.28 * r * uvk)), n), np.repeat(L * k, nseg + 1)], -1)
    g.v = q; sh = np.clip(.88 + noise(g.v, 150, seed) * .22, .6, 1.05)[:, None]; g.col = (hexc('#FFEBD0') if col is None else col) * sh
    M = len(g.v); g.w = {w: np.ones(M)} if isinstance(w, str) else {a: np.concatenate([np.repeat(b, nseg + 1), b[[0, -1]]])[:M] for a, b in w.items()}
    return g

# ───────── signed distance sculpting
def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def capsule(p, a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float); ab = b - a
    t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)
def sell(p, c, r):
    q = (p - np.array(c)) / np.array(r); k = np.linalg.norm(q, axis=-1); k2 = np.linalg.norm(q / np.array(r), axis=-1)
    return k * (k - 1) / np.maximum(k2, 1e-6)

def sculpt(fn, lo, hi, res):
    """Surface nets over fn(points)->distance. Returns verts, quads."""
    lo, hi = np.array(lo, float), np.array(hi, float); n = np.ceil((hi - lo) / res).astype(int) + 1
    ax = [lo[i] + np.arange(n[i]) * res for i in range(3)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1); D = fn(G)
    ins = D < 0; m = n - 1; acc = np.zeros((*m, 3)); cnt = np.zeros(tuple(m))
    cs = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    sl = lambda c: tuple(slice(c[a], c[a] + m[a]) for a in range(3))
    for a in cs:
        for d in range(3):
            if a[d]: continue
            b = list(a); b[d] = 1; da, db = D[sl(a)], D[sl(b)]; x = (da < 0) != (db < 0)
            t = np.where(x, da / np.where(x, da - db, 1), 0); q = np.array(a, float) + t[..., None] * np.eye(3)[d]
            acc += q * x[..., None]; cnt += x
    on = cnt > 0; idx = -np.ones(tuple(m), int); idx[on] = np.arange(on.sum())
    v = lo + (np.argwhere(on) + acc[on] / cnt[on][:, None]) * res; F = []
    for d in range(3):
        a, b = [(1, 2), (2, 0), (0, 1)][d]
        s0 = [slice(1, m[i]) for i in range(3)]; s0[d] = slice(0, m[d]); s1 = list(s0); s1[d] = slice(1, m[d] + 1)
        A, Bn = ins[tuple(s0)], ins[tuple(s1)]; off = np.ones(3, int); off[d] = 0; ch = np.argwhere(A != Bn); inside = A[tuple(ch.T)]; ch = ch + off
        def I(da, db):
            q = ch.copy(); q[:, a] -= da; q[:, b] -= db
            return idx[q[:, 0], q[:, 1], q[:, 2]]
        Q = np.stack([I(1, 1), I(0, 1), I(0, 0), I(1, 0)], 1); Q = np.where(inside[:, None], Q, Q[:, ::-1])
        F += [tuple(q) for q in Q if min(q) >= 0]
    return v, F

def reduce_mesh(v, f, ratio, smooth=3):
    """Relax, then decimate through Blender so sculpted parts land on budget."""
    import bpy
    me = bpy.data.meshes.new('t'); me.from_pydata(v.tolist(), [], [tuple(int(i) for i in q) for q in f])
    ob = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new('s', 'SMOOTH'); m.iterations = smooth; m.factor = .5
    if ratio < 1: ob.modifiers.new('d', 'DECIMATE').ratio = ratio
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); me2 = e.to_mesh()
    V = np.array([p.co[:] for p in me2.vertices]); F = [tuple(p.vertices) for p in me2.polygons]
    e.to_mesh_clear(); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    return V, F

def chain(s, stops):
    """stops [(bone, start, halfwidth)...] along coordinate s -> smooth weights summing to 1."""
    s = np.asarray(s, float); w = {}; rem = np.ones_like(s)
    for i, (b, _, _) in enumerate(stops):
        nxt = ss(stops[i + 1][1] - stops[i + 1][2], stops[i + 1][1] + stops[i + 1][2], s) if i + 1 < len(stops) else 0
        w[b] = w.get(b, 0) + rem * (1 - nxt); rem = rem * nxt
    return w
def normals(v, f):
    n = np.zeros_like(v)
    tri = np.array([(q[0], q[i], q[i + 1]) for q in f for i in range(1, len(q) - 1)])
    c = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
    for k in range(3): np.add.at(n, tri[:, k], c)
    return n
