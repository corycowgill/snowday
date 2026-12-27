"""Mesh toolkit for the decoration props. Everything is authored in three.js axes (metres, Y up) and converted on export."""
import bpy, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
TAU = math.tau
A = lambda *v: np.array(v, float)
def hexc(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
def lin(c): c = np.clip(c, 0, 1); return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def mix(a, b, t): t = np.asarray(t, float); return np.asarray(a) * (1 - t[..., None]) + np.asarray(b) * t[..., None]
def sstep(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def unit(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)

def rot(axis, a):
    x, y, z = unit(axis); c, s = math.cos(a), math.sin(a); t = 1 - c
    return np.array([[t*x*x+c, t*x*y-s*z, t*x*z+s*y], [t*x*y+s*z, t*y*y+c, t*y*z-s*x], [t*x*z-s*y, t*y*z+s*x, t*z*z+c]])
def align(d, up=(0, 0, 1)):
    """matrix whose +Y column points along d and +Z stays near up"""
    y = unit(d); z = np.asarray(up, float); z = z - y * z.dot(y)
    if np.linalg.norm(z) < 1e-5: z = A(1, 0, 0) - y * y[0]
    z = unit(z); return np.stack([np.cross(y, z), y, z], 1)

def _h(ix, iy, iz, s):
    n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + s * 1274126177) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 32767.5 - 1
def noise(P, f, seed=0, oct=1):
    P = np.asarray(P, float); out = 0; amp = 1
    for o in range(oct):
        q = P * f * 2 ** o + 17.3; i = np.floor(q).astype(np.int64); t = q - i; t = t * t * (3 - 2 * t); r = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = (t[..., 0] if dx else 1 - t[..., 0]) * (t[..., 1] if dy else 1 - t[..., 1]) * (t[..., 2] if dz else 1 - t[..., 2])
                    r = r + w * _h(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed + o * 31)
        out = out + r * amp; amp *= .5
    return out

def spline(pts, n):
    """Catmull-Rom, evenly resampled by arc length. Extra columns (radii...) ride along."""
    p = np.asarray(pts, float); q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); o = []
    for i in range(1, len(q) - 2):
        t = np.linspace(0, 1, 24, endpoint=False)[:, None]; a, b, c, d = q[i - 1:i + 3]
        o.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    o = np.vstack(o + [p[-1:]]); k = min(3, p.shape[1])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(o[:, :k], axis=0), axis=1))]; u = np.linspace(0, s[-1], n)
    return np.stack([np.interp(u, s, o[:, j]) for j in range(o.shape[1])], 1)
def fillet(pts, r, seg=4):
    """round the corners of a 2D polyline; r scalar or per point"""
    p = [np.asarray(q, float) for q in pts]; o = [p[0]]
    for i in range(1, len(p) - 1):
        ri = r if np.isscalar(r) else r[i]; a, b = p[i - 1] - p[i], p[i + 1] - p[i]; la, lb = np.linalg.norm(a), np.linalg.norm(b)
        d = min(ri, la * .49, lb * .49)
        if d < 1e-6: o.append(p[i]); continue
        s, e = p[i] + a / la * d, p[i] + b / lb * d
        for t in np.linspace(0, 1, seg + 1): o.append(s * (1 - t) ** 2 + 2 * p[i] * t * (1 - t) + e * t * t)
    o.append(p[-1]); return np.array(o)
def sharp(t, s, bounds):
    """add row pairs either side of each colour boundary so stripes stay crisp. t rows, s = length at t"""
    e = (s[-1] - s[0]) * 4e-4; b = [x + d for x in bounds for d in (-e, e) if s[0] + 2 * e < x < s[-1] - 2 * e]; return np.unique(np.concatenate([t, np.interp(b, s, t)]))
def frames(path, up=None):
    T = unit(np.gradient(path, axis=0)); n = np.asarray(up if up is not None else ([0, 0, 1] if abs(T[0][2]) < .9 else [1, 0, 0]), float)
    N = []
    for t in T: n = unit(n - t * n.dot(t)); N.append(n)
    N = np.array(N); return T, N, np.cross(T, N)

class Item:
    """One glTF node: accumulates patches, then bakes AO and becomes a Blender object."""
    def __init__(s, name, origin=(0, 0, 0), parent=None):
        s.name, s.origin, s.parent = name, np.asarray(origin, float), parent
        s.V, s.F, s.UV, s.M, s.C, s.K, s.N, s.n = [], [], [], [], [], [], [], 0
        s.xf = None
    def add(s, P, faces, mat, uv=None, col='#ffffff', mask=0., nrm=None, vuv=None, auto=False):
        """faces: index tuples. uv: per face list of corner uvs, or vuv: per vertex"""
        P = np.asarray(P, float)
        if auto:
            c = P.mean(0); vol = sum(np.dot(P[f[0]] - c, np.cross(P[f[i]] - c, P[f[i + 1]] - c)) for f in faces for i in range(1, len(f) - 1))
            if vol < 0: faces = [f[::-1] for f in faces]; uv = [u[::-1] for u in uv] if uv is not None else None
        if s.xf is not None:
            R, t = s.xf; P = P @ R.T + t; nrm = None if nrm is None else nrm @ np.linalg.inv(R)
        n = len(P); col = hexc(col) if isinstance(col, str) else np.asarray(col, float)
        s.V.append(P); s.C.append(np.broadcast_to(col, (n, 3))); s.K.append(np.broadcast_to(np.asarray(mask, float), (n,)))
        s.N.append(np.full((n, 3), np.nan) if nrm is None else unit(nrm))
        if uv is None: uv = [[vuv[i] for i in f] for f in faces] if vuv is not None else [[(0, 0)] * len(f) for f in faces]
        s.F += [tuple(int(i) + s.n for i in f) for f in faces]; s.UV += uv; s.M += [mat] * len(faces); s.n += n
        return P
    def at(s, R=None, t=(0, 0, 0)):
        s.xf = (np.eye(3) if R is None else np.asarray(R, float), np.asarray(t, float)); return s
    def end(s): s.xf = None
    def grid(s, P, mat, closed=False, uv=(1, 1), U=None, W=None, col='#ffffff', mask=0., cap=(0, 0), flip=None, uvoff=(0, 0), nrm=None):
        """P[rows, cols, 3]. closed wraps the columns. U (rows, cols+closed) / W (rows,) override uv. flip None = outward by volume."""
        P = np.asarray(P, float); nv, nu = P.shape[:2]; nc = nu + (1 if closed else 0)
        if U is None: U = np.broadcast_to(np.linspace(0, 1, nc)[None] * uv[0], (nv, nc))
        elif np.ndim(U) == 1: U = np.broadcast_to(np.asarray(U)[None], (nv, nc))
        if W is None: W = np.linspace(0, 1, nv) * uv[1]
        W = np.broadcast_to(np.asarray(W)[:, None] if np.ndim(W) == 1 else W, (nv, nc))
        Q = P.reshape(-1, 3); c = _full(col, nv, nu); k = np.broadcast_to(np.asarray(mask, float)[:, None] if np.ndim(mask) == 1 else mask, (nv, nu)).reshape(-1)
        fs, us = [], []
        for i in range(nv - 1):
            for j in range(nc - 1):
                j2 = (j + 1) % nu; f = (i * nu + j, i * nu + j2, (i + 1) * nu + j2, (i + 1) * nu + j); fs.append(f)
                us.append([(U[i, j] + uvoff[0], W[i, j] + uvoff[1]), (U[i, j + 1] + uvoff[0], W[i, j + 1] + uvoff[1]), (U[i + 1, j + 1] + uvoff[0], W[i + 1, j + 1] + uvoff[1]), (U[i + 1, j] + uvoff[0], W[i + 1, j] + uvoff[1])])
        ex, ec, ek, en = [], [], [], []
        for e, on in enumerate(cap):
            if not on: continue
            r = 0 if e == 0 else nv - 1; ci = len(Q) + len(ex); ctr = P[r].mean(0)
            ex.append(ctr); ec.append(c.reshape(nv, nu, 3)[r].mean(0)); ek.append(k.reshape(nv, nu)[r].mean())
            for j in range(nu):
                a, b = r * nu + j, r * nu + (j + 1) % nu; f = (b, a, ci) if e == 0 else (a, b, ci); fs.append(f)
                q = [(P[r][i % nu] - ctr) for i in ((j + 1, j) if e == 0 else (j, j + 1))]; sc = 6
                us.append([(U[r, 0] + d[0] * sc + d[1] * sc * .3, W[r, 0] + d[2] * sc + d[1] * sc) for d in q] + [(U[r, 0], W[r, 0])])
        if ex: Q = np.vstack([Q, ex]); c = np.vstack([c, ec]); k = np.r_[k, ek]
        if nrm is not None: nrm = np.vstack([nrm.reshape(-1, 3)] + [np.full((1, 3), np.nan)] * len(ex))
        if flip: fs = [f[::-1] for f in fs]; us = [u[::-1] for u in us]
        s.add(Q, fs, mat, us, c, k, nrm, auto=flip is None)
    def revolve(s, prof, mat, n=48, tile=None, disp=None, **kw):
        """prof (m,2) of (radius, y) around +Y. tile = metres per texture tile."""
        prof = np.asarray(prof, float); a = np.arange(n) / n * TAU
        P = np.stack([prof[:, :1] * np.sin(a), np.broadcast_to(prof[:, 1:], (len(prof), n)), prof[:, :1] * np.cos(a)], 2)
        if disp is not None: P = disp(P)
        if tile:
            L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))]; kw.setdefault('W', L / tile); kw.setdefault('uv', (max(1, round(prof[:, 0].max() * TAU / tile * 2) / 2), 1))
        s.grid(P, mat, closed=True, **kw); return P
    def tube(s, path, r, mat, n=10, tile=None, up=None, sect=None, disp=None, cap=(1, 1), **kw):
        """r: scalar / per row. sect(theta, i) -> (a, b) offsets along (binormal, normal) in units of r."""
        path = np.asarray(path, float); T, N, Bn = frames(path, up); a = np.arange(n) / n * TAU; r = np.broadcast_to(np.asarray(r, float), (len(path),))
        if sect is None: X = np.broadcast_to(np.cos(a), (len(path), n)); Y = np.broadcast_to(np.sin(a), (len(path), n))
        else: X, Y = map(np.array, zip(*[sect(a, i) for i in range(len(path))]))
        P = path[:, None] + (Bn[:, None] * X[..., None] + N[:, None] * Y[..., None]) * r[:, None, None]
        if disp is not None: P = disp(P, path)
        if tile:
            L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]; kw.setdefault('W', L / tile)
            per = np.linalg.norm(np.diff(np.vstack([P[len(P) // 2], P[len(P) // 2][:1]]), axis=0), axis=1).sum(); kw.setdefault('uv', (max(1, round(per / tile)), 1))
        s.grid(P, mat, closed=True, cap=cap, **kw); return P
    def ball(s, c, r, mat, n=16, m=10, disp=None, **kw):
        t = np.linspace(.0, math.pi, m); r = np.broadcast_to(np.asarray(r, float), (3,)); a = np.arange(n) / n * TAU
        P = np.stack([np.sin(t)[:, None] * np.sin(a) * r[0], np.repeat(-np.cos(t)[:, None], n, 1) * r[1], np.sin(t)[:, None] * np.cos(a) * r[2]], 2)
        if disp is not None: P = disp(P)
        s.grid(P + np.asarray(c, float), mat, closed=True, **kw)
    def plate(s, loops, h, r, mat, seg=4, depth=0., bend=None, uvs=20., col='#ffffff', mask=0.):
        """flat plate at y = h in the xz plane. loops[0] outer, rest holes, (k,2) each. Rounded edge of radius r, then a wall down by depth."""
        pts, edges, off = [], [], 0
        for L in loops: n = len(L); pts += [Vector(p) for p in L]; edges += [(off + i, off + (i + 1) % n) for i in range(n)]; off += n
        vo, _, fo, *_ = delaunay_2d_cdt(pts, edges, [], 0, 1e-7)
        poly = lambda p, L: sum(((L[i][1] > p[1]) != (L[i - 1][1] > p[1])) and (p[0] < (L[i - 1][0] - L[i][0]) * (p[1] - L[i][1]) / (L[i - 1][1] - L[i][1] + 1e-15) + L[i][0]) for i in range(len(L))) % 2
        vo = [tuple(v) for v in vo]; fs = []
        for f in fo:
            c = np.mean([vo[i] for i in f], 0)
            if poly(c, loops[0]) and not any(poly(c, L) for L in loops[1:]): fs.append(tuple(f))
        b = bend or (lambda p: p); P = b(np.array([(x, h, z) for x, z in vo])); uv = np.array(vo) * uvs
        e = 1e-4; J = b(np.array([[0, h, 0], [e, h, 0], [0, h + e, 0], [0, h, e]], float)); mir = bool(np.linalg.det(J[1:] - J[0]) < 0); nf = []      # mirrored bends need flipped faces
        for f in fs:
            a, q, c = (np.array(vo[i]) for i in f[:3]); cr = (q[0] - a[0]) * (c[1] - a[1]) - (q[1] - a[1]) * (c[0] - a[0]); nf.append(f[::-1] if (cr > 0) != mir else f)
        s.add(P, nf, mat, vuv=uv, col=col, mask=mask)
        for k, L in enumerate(loops):
            L = np.asarray(L); T = unit(np.roll(L, -1, 0) - np.roll(L, 1, 0)); Nn = np.stack([T[:, 1], -T[:, 0]], 1); area = np.sum(L[:, 0] * np.roll(L[:, 1], -1) - np.roll(L[:, 0], -1) * L[:, 1])
            if (area < 0) != (k > 0): Nn = -Nn
            rows = [(math.sin(t) * r, h - r + math.cos(t) * r) for t in np.linspace(0, math.pi / 2, seg + 1)] + ([(r, h - r - depth)] if depth else [])
            G = np.array([[(p[0] + q[0] * o, y, p[1] + q[1] * o) for p, q in zip(L, Nn)] for o, y in rows]); G = b(G)
            s.grid(G, mat, closed=True, flip=((area < 0) == (k == 0)) != mir, uv=(4, .3), col=col, mask=mask)

def _full(col, nv, nu):
    col = hexc(col) if isinstance(col, str) else np.asarray(col, float)
    if col.ndim == 2: col = col[:, None]
    return np.broadcast_to(col, (nv, nu, 3)).reshape(-1, 3)

def bake(it, others=(), rays=40, reach=.12, power=1.0):
    """area-weighted normals + ray-cast ambient occlusion, returns the finished Blender object"""
    V = np.vstack(it.V); F = it.F; N = np.zeros_like(V)
    for f in F:
        p = V[list(f)]; n = np.zeros(3)
        for i in range(1, len(f) - 1): n += np.cross(p[i] - p[0], p[i + 1] - p[0])
        N[list(f)] += n * (np.linalg.norm(n) ** .5)                                  # big faces win: crisp bevels
    N = unit(N); given = np.vstack(it.N); g = ~np.isnan(given[:, 0]); N[g] = given[g]
    OV, OF, o = [V], list(F), len(V)
    for x in others: v = np.vstack(x.V); OV.append(v); OF += [tuple(i + o for i in f) for f in x.F]; o += len(v)
    bvh = BVHTree.FromPolygons([tuple(v) for v in np.vstack(OV)], OF)
    k = np.arange(rays) + .5; ph = k * 2.399963; ct = np.sqrt(1 - k / rays); st = np.sqrt(k / rays); H = np.stack([np.cos(ph) * st, ct, np.sin(ph) * st], 1)
    ao = np.zeros(len(V)); eps = reach * .012
    for i, (p, n) in enumerate(zip(V, N)):
        D = H @ align(n, (.3, .5, .81)).T; o_ = Vector(p + n * eps); s = 0.
        for d in D:
            hit = bvh.ray_cast(o_, Vector(d), reach)
            if hit[0] is not None: s += 1 - (hit[3] / reach) ** 1.0
        ao[i] = (1 - s / rays) ** power
    P = V - it.origin; B = lambda q: np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1)       # three -> blender axes
    me = bpy.data.meshes.new(it.name); me.from_pydata(B(P).tolist(), [], [tuple(f) for f in F]); mats = list(dict.fromkeys(it.M))
    for m in mats: me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
    me.polygons.foreach_set('material_index', [mats.index(m) for m in it.M]); me.polygons.foreach_set('use_smooth', [True] * len(F))
    L = np.array([i for f in F for i in f]); uv = np.array([c for u in it.UV for c in u], float); K = np.concatenate(it.K)
    a = me.uv_layers.new(name='UVMap'); a.data.foreach_set('uv', np.stack([uv[:, 0], 1 - uv[:, 1]], 1).ravel())
    b = me.uv_layers.new(name='Aux'); b.data.foreach_set('uv', np.stack([ao[L], 1 - K[L]], 1).ravel()); me.uv_layers.active = me.uv_layers['UVMap']
    c = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.c_[lin(np.vstack(it.C)), np.ones(len(V))].ravel()); me.color_attributes.active_color = c
    me.normals_split_custom_set_from_vertices(B(N).tolist())
    ob = bpy.data.objects.new(it.name, me); bpy.context.scene.collection.objects.link(ob)
    tris = sum(len(f) - 2 for f in F); print(f'  {it.name:14s} {tris:6d} tris  {len(V):6d} verts  size {np.ptp(V, 0).round(3)}  min {V.min(0).round(3)}  ao {ao.mean():.2f}')
    return ob, tris
