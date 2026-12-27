"""Mesh kit for the yard assets. Works in Blender space: Z up, FRONT = -Y (exports to glTF +Z).

Everything is built as split-vertex buffers with authored normals, so a one-segment chamfer shades like a round edge.
Vertex colour RGB = linear tint * AO. Alpha = sway weight (cloth, needles) and is 1 on static parts only by convention.
Wood grain and bark run along U. UVs are metres.
"""
import json
import math
import os

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT_MODELS = os.path.join(ROOT, 'public', 'models', 'env')
OUT_TEX = os.path.join(ROOT, 'public', 'textures', 'env')
TAU = math.tau
MATS = ['paint', 'wood', 'bark', 'stone', 'shingle', 'metal', 'fabric', 'gloss', 'needles', 'ice', 'window', 'bulb', 'snowcap']


def lin(h):
    """sRGB hex -> linear rgb"""
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


# ───────────── noise
def _hash(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFF) / 0xFFFFFF


def noise3(P, seed=0):
    """value noise -1..1, vectorised"""
    P = np.asarray(P, float)
    I = np.floor(P).astype(np.int64)
    f = P - I
    f = f * f * f * (f * (f * 6 - 15) + 10)
    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                r = r + w * _hash(I[..., 0] + dx, I[..., 1] + dy, I[..., 2] + dz, seed)
    return r * 2 - 1


def fbm(P, seed=0, octaves=3):
    P = np.asarray(P, float)
    a, r, s = 0.5, 0, 0
    for o in range(octaves):
        r = r + a * noise3(P * 2 ** o + o * 17.3, seed + o)
        s += a
        a *= 0.5
    return r / s


def norm(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def rot(axis, a):
    c, s = math.cos(a), math.sin(a)
    if axis == 'x':
        return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    if axis == 'y':
        return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


# ───────────── parts
class Part:
    def __init__(s, V, N, UV, F):
        s.V, s.N, s.UV, s.F = np.asarray(V, float), np.asarray(N, float), np.asarray(UV, float), np.asarray(F, int).reshape(-1, 3)
        s.C = np.ones((len(s.V), 4)); s.C[:, 3] = 0

    def copy(s):
        p = Part(s.V.copy(), s.N.copy(), s.UV.copy(), s.F.copy())
        p.C = s.C.copy()
        return p

    def move(s, x=0, y=0, z=0):
        s.V = s.V + np.array([x, y, z], float)
        return s

    def rot(s, axis, a):
        R = rot(axis, a)
        s.V, s.N = s.V @ R.T, s.N @ R.T
        return s

    def mat3(s, R):
        s.V, s.N = s.V @ np.asarray(R).T, s.N @ np.asarray(R).T
        return s

    def scale(s, x, y=None, z=None):
        k = np.array([x, x if y is None else y, x if z is None else z], float)
        s.V, s.N = s.V * k, norm(s.N / k)
        return s

    def warp(s, fn, recalc=False):
        """fn(V)->V"""
        s.V = fn(s.V)
        if recalc:
            s.N = smooth_normals(s.V, s.F)
        return s

    def tint(s, rgb):
        s.C[:, :3] = lin(rgb) if isinstance(rgb, str) else rgb
        return s

    def shade(s, fn):
        """fn(V)->multiplier (n,) or (n,3)"""
        m = np.asarray(fn(s.V))
        s.C[:, :3] *= m[:, None] if m.ndim == 1 else m
        return s

    def sway(s, w):
        s.C[:, 3] = w if np.isscalar(w) else np.asarray(w)
        return s


def merge(parts):
    V, N, UV, C, F, o = [], [], [], [], [], 0
    for p in parts:
        V.append(p.V); N.append(p.N); UV.append(p.UV); C.append(p.C); F.append(p.F + o)
        o += len(p.V)
    r = Part(np.concatenate(V), np.concatenate(N), np.concatenate(UV), np.concatenate(F))
    r.C = np.concatenate(C)
    return r


def smooth_normals(V, F, weld=1e-4):
    """area-weighted, welded by position"""
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    _, inv = np.unique(np.round(V / weld).astype(np.int64), axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    acc = np.zeros((inv.max() + 1, 3))
    for k in range(3):
        np.add.at(acc, inv[F[:, k]], fn)
    return norm(acc[inv])


def plank(L, w, t, c=0.008, n=1, uv=None):
    """Chamfered bar along X, width Y, thickness Z, centred. n = lengthwise segments."""
    c = min(c, w * 0.45, t * 0.45, L * 0.45)
    hw, ht, hl = w / 2, t / 2, L / 2
    ring = np.array([[hw, -ht + c], [hw, ht - c], [hw - c, ht], [-hw + c, ht], [-hw, ht - c], [-hw, -ht + c], [-hw + c, -ht], [hw - c, -ht]])
    rn = np.array([[1, 0], [1, 0], [0, 1], [0, 1], [-1, 0], [-1, 0], [0, -1], [0, -1]], float)
    per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
    xs = np.linspace(-hl + c, hl - c, n + 1)
    V, N, UV, F = [], [], [], []
    for x in xs:
        for k in range(8):
            V.append((x, *ring[k])); N.append((0, *rn[k])); UV.append((x, per[k]))
    for i in range(n):
        for k in range(8):
            a, b = i * 8 + k, i * 8 + (k + 1) % 8
            F += [(a, b, b + 8), (a, b + 8, a + 8)]
    for side, base in ((1, n * 8), (-1, 0)):
        o = len(V)
        q = [(hw - c, -ht + c), (hw - c, ht - c), (-hw + c, ht - c), (-hw + c, -ht + c)]
        for y, z in q:
            V.append((side * hl, y, z)); N.append((side, 0, 0)); UV.append((side * hl + z * .5, y))
        T = [(o, o + 1, o + 2), (o, o + 2, o + 3)]
        # ring pairs: (0,1)=+Y side, (2,3)=+Z, (4,5)=-Y, (6,7)=-Z ; cap corners: 0(+,-) 1(+,+) 2(-,+) 3(-,-)
        pr = [((0, 1), (0, 1)), ((2, 3), (1, 2)), ((4, 5), (2, 3)), ((6, 7), (3, 0))]
        for (a, b), (d, e) in pr:
            T += [(base + a, o + d, base + b), (base + b, o + d, o + e)]
        for (a, b), d in (((1, 2), 1), ((3, 4), 2), ((5, 6), 3), ((7, 0), 0)):
            T += [(base + a, o + d, base + b)]
        for tr in T:
            p = [np.array(V[i]) for i in tr]
            if np.cross(p[1] - p[0], p[2] - p[0])[0] * side < 0:
                tr = (tr[0], tr[2], tr[1])
            F.append(tr)
    p = Part(V, N, UV, F)
    off = np.random.rand(2) * 7 if uv is None else uv
    p.UV = p.UV + off
    return p


def box(sx, sy, sz, c=0.01, n=1):
    """Chamfered box; grain follows the longest side."""
    s = [sx, sy, sz]
    a = int(np.argmax(s))
    if a == 0:
        return plank(sx, sy, sz, c, n)
    if a == 1:
        return plank(sy, sx, sz, c, n).rot('z', math.pi / 2)
    return plank(sz, sy, sx, c, n).rot('y', -math.pi / 2)


def extrude(poly, t, c=0.008, grain='y', smooth=False):
    """2D polygon (CCW, xz plane) extruded along Y, chamfered. Front face looks to -Y."""
    P = np.asarray(poly, float)
    n = len(P)
    e = np.roll(P, -1, 0) - P
    en = norm(np.stack([e[:, 1], -e[:, 0]], 1))           # outward for CCW
    vn = norm(en + np.roll(en, 1, 0))
    k = 1 / np.maximum(0.35, np.sum(vn * en, 1))
    I = P - vn * (c * k)[:, None]
    V, N, UV, F = [], [], [], []
    tri = tessellate_polygon([[Vector((p[0], p[1], 0)) for p in I]])
    uvf = (lambda x, z: (z, x)) if grain == 'y' else (lambda x, z: (x, z))
    for s in (-1, 1):
        o = len(V)
        for p in I:
            V.append((p[0], s * t / 2, p[1])); N.append((0, s, 0)); UV.append(uvf(p[0], p[1]))
        for a, b, d in tri:
            pa, pb, pd = I[a], I[b], I[d]
            ccw = (pb[0] - pa[0]) * (pd[1] - pa[1]) - (pb[1] - pa[1]) * (pd[0] - pa[0]) > 0
            f = (a, b, d) if ccw == (s < 0) else (a, d, b)
            F.append(tuple(i + o for i in f))
    o = len(V)
    h = t / 2 - c
    acc = 0
    for i in range(n):
        j = (i + 1) % n
        L = np.linalg.norm(e[i])
        for q, m, u in ((i, vn[i] if smooth else en[i], acc), (j, vn[j] if smooth else en[i], acc + L)):
            for s in (-1, 1):
                V.append((P[q][0], s * h, P[q][1])); N.append((m[0], 0, m[1])); UV.append((u, s * h))
        acc += L
        a = o + i * 4
        F += [(a, a + 2, a + 3), (a, a + 3, a + 1)]
        F += [(i, j, a + 2), (i, a + 2, a)]                              # front chamfer
        F += [(n + i, a + 3, n + j), (n + i, a + 1, a + 3)]              # back chamfer
        b = o + j * 4
        F += [(j, b, a + 2), (n + j, a + 3, b + 1)]
    p = Part(V, N, UV, F)
    p.UV = p.UV + np.random.rand(2) * 7
    return p


def frames(P):
    P = np.asarray(P, float)
    T = norm(np.gradient(P, axis=0))
    u = np.array([0, 0, 1.0]) if abs(T[0][2]) < 0.9 else np.array([1.0, 0, 0])
    X = [norm(np.cross(u, T[0]))]
    for i in range(1, len(P)):
        X.append(norm(X[-1] - T[i] * np.dot(X[-1], T[i])))
    X = np.array(X)
    return T, X, np.cross(T, X)


def tube(P, r, sides=8, cap=True, lump=0, seed=0, vscale=1.0):
    """Tube along path; r scalar or per-point. U along, V around."""
    P = np.asarray(P, float)
    n = len(P)
    r = np.full(n, r) if np.isscalar(r) else np.asarray(r, float)
    T, X, Y = frames(P)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    a = np.linspace(0, TAU, sides + 1)
    D = X[:, None] * np.cos(a)[None, :, None] + Y[:, None] * np.sin(a)[None, :, None]
    R = np.repeat(r[:, None], sides + 1, 1)
    V = P[:, None] + D * R[..., None]
    if lump:
        k = noise3(V * 3.1 / max(0.05, r.max()) * 0.35, seed) * lump
        k[:, -1] = k[:, 0]
        V = P[:, None] + D * (R * (1 + k))[..., None]
    rep = max(1, round(TAU * r.max() * vscale))
    UV = np.stack(np.broadcast_arrays(L[:, None], (a / TAU * rep)[None]), -1)
    idx = np.arange(n * (sides + 1)).reshape(n, sides + 1)
    q = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    F = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    V, UV = V.reshape(-1, 3), UV.reshape(-1, 2)
    N = smooth_normals(V, F)
    p = Part(V, N, UV, F)
    if cap:
        caps = [p]
        for i, s in ((0, -1), (n - 1, 1)):
            ring = P[i] + (D[i] * R[i][:, None])[:-1]
            cv = np.concatenate([[P[i] + T[i] * s * r[i] * 0.12], ring])
            cn = np.repeat((T[i] * s)[None], sides + 1, 0)
            cu = np.concatenate([[[0, 0]], np.stack([np.cos(a[:-1]), np.sin(a[:-1])], 1) * r[i]])
            cf = [(0, 1 + k, 1 + (k + 1) % sides) if s > 0 else (0, 1 + (k + 1) % sides, 1 + k) for k in range(sides)]
            caps.append(Part(cv, cn, cu, cf))
        p = merge(caps)
    p.UV = p.UV + np.random.rand(2) * 5
    return p


def lathe(prof, sides=20, sharp=()):
    """prof [(r,z)...] bottom to top along the outside; indices in `sharp` get split normals."""
    pts = []
    for i, p in enumerate(prof):
        pts.append((p, i))
        if i in sharp:
            pts.append((p, i))
    segs, cur = [], [pts[0][0]]
    for i in range(1, len(pts)):
        if pts[i][1] == pts[i - 1][1]:
            segs.append(cur); cur = [pts[i][0]]
        else:
            cur.append(pts[i][0])
    segs.append(cur)
    out = []
    a = np.linspace(0, TAU, sides + 1)
    L0 = 0
    for sg in segs:
        q = np.array(sg, float)
        if len(q) < 2:
            continue
        t = np.gradient(q, axis=0)
        nn = norm(np.stack([t[:, 1], -t[:, 0]], 1))
        L = L0 + np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
        L0 = L[-1]
        V = np.stack([q[:, 0:1] * np.cos(a), q[:, 0:1] * np.sin(a), np.repeat(q[:, 1:2], sides + 1, 1)], -1)
        N = np.stack([nn[:, 0:1] * np.cos(a), nn[:, 0:1] * np.sin(a), np.repeat(nn[:, 1:2], sides + 1, 1)], -1)
        UV = np.stack(np.broadcast_arrays(L[:, None], (a / TAU * max(1, round(TAU * q[:, 0].max())))[None]), -1)
        m = len(q)
        idx = np.arange(m * (sides + 1)).reshape(m, sides + 1)
        f = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
        F = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
        V, N, UV = V.reshape(-1, 3), N.reshape(-1, 3), UV.reshape(-1, 2)
        ar = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1)
        out.append(Part(V, N, UV, F[ar > 1e-10]))
    p = merge(out)
    p.UV = p.UV + np.random.rand(2) * 5
    return p


def grid(fn, nu, nv, uvs=1.0):
    """fn(u,v arrays 0..1)->(…,3)"""
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing='ij')
    V = np.asarray(fn(u, v)).reshape(-1, 3)
    idx = np.arange((nu + 1) * (nv + 1)).reshape(nu + 1, nv + 1)
    f = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4)
    F = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    return Part(V, smooth_normals(V, F), np.stack([u * uvs, v * uvs], -1).reshape(-1, 2), F)


def cubesphere(n):
    """unit cube-sphere, split at cube edges only for UVs"""
    t = np.linspace(-1, 1, n + 1)
    a, b = np.meshgrid(t, t, indexing='ij')
    Vs, Us, Fs, o = [], [], [], 0
    idx = np.arange((n + 1) ** 2).reshape(n + 1, n + 1)
    f = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4)
    f = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    one = np.ones_like(a)
    for ax in range(3):
        for s in (1, -1):
            v = [None] * 3
            v[ax], v[(ax + 1) % 3], v[(ax + 2) % 3] = one * s, a, b
            Vs.append(np.stack(v, -1).reshape(-1, 3)); Us.append(np.stack([a, b], -1).reshape(-1, 2))
            Fs.append((f if s > 0 else f[:, ::-1]) + o)
            o += (n + 1) ** 2
    return np.concatenate(Vs), np.concatenate(Us), np.concatenate(Fs)


def rock(sx, sy, sz, n=4, round_=0.55, rough=0.12, seed=0):
    """Rounded stone / lump. round_ 0 = boxy, 1 = ellipsoid."""
    C, U, F = cubesphere(n)
    S = norm(C)
    B = C / np.maximum(1, (np.sum(np.abs(C) ** 6, 1) ** (1 / 6)))[:, None]
    P = B * (1 - round_) + S * round_
    P = P * (1 + rough * fbm(S * 1.7 + seed * 3.17, seed, 2))[:, None]
    h = np.array([sx, sy, sz]) / 2
    V = P * h
    p = Part(V, smooth_normals(V, F), U * max(sx, sy, sz) * 0.5 + np.random.rand(2) * 5, F)
    return p


def compact(p):
    u = np.unique(p.F); r = np.full(len(p.V), -1); r[u] = np.arange(len(u))
    q = Part(p.V[u], p.N[u], p.UV[u], r[p.F]); q.C = p.C[u]
    return q


# ───────────── asset
class Asset:
    def __init__(s, name, seed=1):
        s.name = name
        s.parts = []       # (mat, Part, support)
        s.anchors = {}
        s.rng = np.random.default_rng(seed)
        np.random.seed(seed)

    def add(s, p, mat, color=None, jit=0.0, support=True):
        if color is not None:
            c = lin(color) if isinstance(color, str) else np.asarray(color)
            if jit:
                c = np.clip(c * (1 + s.rng.uniform(-jit, jit)) * (1 + s.rng.uniform(-jit, jit, 3) * 0.35), 0, 1)
            p.C[:, :3] *= c
        s.parts.append([mat, p, support])
        return p

    def anchor(s, kind, pos):
        """stored in glTF space"""
        s.anchors.setdefault(kind, []).append([round(float(pos[0]), 4), round(float(pos[2]), 4), round(float(-pos[1]), 4)])

    def tris(s):
        return sum(len(p.F) for _, p, _ in s.parts)

    def bvh(s, support_only=False, skip=('ice', 'bulb')):
        ps = [p for m, p, su in s.parts if (su or not support_only) and m not in skip]
        q = merge(ps)
        return BVHTree.FromPolygons([tuple(v) for v in q.V], [tuple(int(i) for i in f) for f in q.F])

    def warp_all(s, fn):
        for _, p, _ in s.parts:
            p.V = fn(p.V)
        for k, l in s.anchors.items():
            a = np.array([[x, -z, y] for x, y, z in l])
            a = fn(a)
            s.anchors[k] = [[round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)] for v in a]

    def ao(s, dist=0.7, rays=18, floor=0.32, skip=('needles', 'bulb', 'window', 'ice'), cull=True):
        t = s.bvh(skip=('ice', 'bulb', 'needles'))
        g = np.arange(rays) + 0.5
        ph, z = g * 2.399963, 1 - g / rays * 0.94
        D = np.stack([np.cos(ph) * np.sqrt(1 - z * z), np.sin(ph) * np.sqrt(1 - z * z), z], 1)
        for m, p, _ in s.parts:
            if m in skip:
                continue
            up = np.where(np.abs(p.N[:, 2:3]) < 0.9, [[0, 0, 1.0]], [[1.0, 0, 0]])
            X = norm(np.cross(up, p.N)); Y = np.cross(p.N, X)
            cache = {}
            occ = np.zeros(len(p.V)); occ_full = np.zeros(len(p.V), bool); full = {}
            for i in range(len(p.V)):
                key = (*np.round(p.V[i], 3), *np.round(p.N[i], 1))
                if key in cache:
                    occ[i] = cache[key]; occ_full[i] = full[key]; continue
                o = Vector(p.V[i] + p.N[i] * 0.006)
                h = 0.0; hits = 0
                for d in D:
                    w = X[i] * d[0] + Y[i] * d[1] + p.N[i] * d[2]
                    r = t.ray_cast(o, Vector(w), dist)
                    if r[0] is not None:
                        h += 1 - (r[3] / dist) * 0.8; hits += r[3] < .6
                occ[i] = cache[key] = h / rays
                occ_full[i] = full[key] = hits == rays
            if cull and m != 'snowcap':
                p.F = p.F[~s._buried(t, p, np.array(D), min(dist, .6), occ_full[:len(p.V)])]
            a = 1 - np.clip(occ * 1.15, 0, 1)
            a = floor + (1 - floor) * a
            if m == 'snowcap':
                p.C[:, 0] = a
            else:
                p.C[:, :3] *= a[:, None] ** np.array([1.0, 1.06, 1.02])

    def _buried(s, t, p, D, dist, full):
        """triangles nobody can ever see: every corner, edge middle and centre is walled in on all sides"""
        out = np.zeros(len(p.F), bool)
        for i in np.nonzero(full[p.F].all(1))[0]:
            v = p.V[p.F[i]]; n = norm(p.N[p.F[i]].mean(0))
            x = norm(np.cross([0, 0, 1.0] if abs(n[2]) < .9 else [1.0, 0, 0], n)); y = np.cross(n, x)
            ok = True
            m = 1 + min(9, int(max(np.linalg.norm(v[1] - v[0]), np.linalg.norm(v[2] - v[1]), np.linalg.norm(v[0] - v[2])) / .07))
            for q in (v[0] + (v[1] - v[0]) * (a + .33) / (m + 1) + (v[2] - v[0]) * (b + .33) / (m + 1) for a in range(m + 1) for b in range(m + 1 - a)):
                o = Vector(q + n * .004)
                if any(t.ray_cast(o, Vector(x * d[0] + y * d[1] + n * d[2]), dist)[0] is None for d in D):
                    ok = False; break
            out[i] = ok
        return out

    def export(s):
        by = {}
        for m, p, _ in s.parts:
            by.setdefault(m, []).append(p)
        order = [m for m in MATS if m in by]
        by = {m: [compact(merge(by[m]))] for m in order}
        q = merge([by[m][0] for m in order])
        mi = np.concatenate([np.full(sum(len(p.F) for p in by[m]), i) for i, m in enumerate(order)])
        me = bpy.data.meshes.new(s.name)
        me.from_pydata(q.V.tolist(), [], q.F.tolist())
        for m in order:
            me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
        me.polygons.foreach_set('material_index', mi.astype(np.int32))
        me.polygons.foreach_set('use_smooth', np.ones(len(q.F), bool))
        uv = me.uv_layers.new(name='UVMap')
        uv.data.foreach_set('uv', q.UV[q.F.reshape(-1)].astype(np.float32).reshape(-1))
        ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        ca.data.foreach_set('color', np.clip(q.C, 0, 1).astype(np.float32).reshape(-1))
        me.color_attributes.active_color = ca
        me.normals_split_custom_set_from_vertices([tuple(v) for v in norm(q.N)])
        ob = bpy.data.objects.new(s.name, me)
        bpy.context.collection.objects.link(ob)
        ob['anchors'] = json.dumps(s.anchors)
        for o in bpy.context.selected_objects:
            o.select_set(False)
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        os.makedirs(OUT_MODELS, exist_ok=True)
        f = os.path.join(OUT_MODELS, s.name + '.glb')
        bpy.ops.export_scene.gltf(filepath=f, export_format='GLB', use_selection=True, export_yup=True, export_extras=True,
                                  export_normals=True, export_texcoords=True, export_vertex_color='ACTIVE',
                                  export_all_vertex_colors=False, export_animations=False, export_materials='EXPORT', export_apply=False)
        lo, hi = q.V.min(0), q.V.max(0)
        print(f'[env] {s.name}: {len(q.F)} tris, {len(q.V)} verts, {os.path.getsize(f) // 1024} KB, '
              f'size {np.round(hi - lo, 2).tolist()}, z {lo[2]:.2f}..{hi[2]:.2f} ' +
              ' '.join(f'{m}:{sum(len(p.F) for p in by[m])}' for m in order), flush=True)
        ob.hide_render = True
        return ob


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
