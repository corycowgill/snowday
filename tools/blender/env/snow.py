"""Snow that settles on whatever is under it: rain a grid of rays, stack columns, voxel-remesh them into one soft pillow."""
import math

import bpy
import numpy as np
from mathutils import Vector

from kit import Part, fbm, norm, rock, smooth_normals


def _apply(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    return bpy.data.meshes.new_from_object(ob.evaluated_get(dg))


def _arrays(me):
    me.calc_loop_triangles()
    V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V)
    F = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', F)
    return V.reshape(-1, 3), F.reshape(-1, 3)


def soften(V, F, voxel, smooth=6, tris=None, keep=0.0):
    """remesh + relax + decimate raw geometry; returns V, F"""
    me = bpy.data.meshes.new('tmp')
    me.from_pydata(V.tolist() if hasattr(V, 'tolist') else V, [], F.tolist() if hasattr(F, 'tolist') else F)
    ob = bpy.data.objects.new('tmp', me)
    bpy.context.collection.objects.link(ob)
    m = ob.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel; m.adaptivity = 0
    m = ob.modifiers.new('s', 'SMOOTH'); m.factor = 0.5; m.iterations = smooth
    r = _apply(ob)
    v, f = _arrays(r)
    if tris and len(f) > tris:
        ob.modifiers.clear()
        ob.data = r
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = tris / len(f)
        v, f = _arrays(_apply(ob))
    bpy.data.objects.remove(ob)
    return v, f


def snow_on(asset, thick=0.08, cell=0.03, tris=1500, slope=0.45, region=None, edge=None, inflate=0.22, smooth=6,
            seed=3, lump=0.35, minz=None, tree=None, sag=0.0, add=True, zmax=None, jump=None):
    """thick: depth of the pillow. edge: distance over which it rounds off. slope: min normal.z that holds snow.
    Returns the Part; vertex colour G stores height over the support (metres/0.5) so the runtime can melt it down."""
    t = tree or asset.bvh(support_only=True)
    q = np.concatenate([p.V for m, p, s in asset.parts if s])
    lo, hi = q.min(0), q.max(0)
    x0, y0, x1, y1 = region or (lo[0], lo[1], hi[0], hi[1])
    edge = edge or thick * 1.1
    jump = jump or max(cell * 2.2, thick * 0.7)
    nx, ny = max(2, int((x1 - x0) / cell) + 1), max(2, int((y1 - y0) / cell) + 1)
    top = (zmax if zmax is not None else hi[2]) + 1
    H = np.full((nx, ny), np.nan)
    down = Vector((0, 0, -1))
    for i in range(nx):
        for j in range(ny):
            r = t.ray_cast(Vector((x0 + (i + .5) * cell, y0 + (j + .5) * cell, top)), down)
            if r[0] is not None and abs(r[1].z) > slope and (minz is None or r[0].z > minz):
                H[i, j] = r[0].z
    ok = ~np.isnan(H)
    P = np.pad(H, 1, constant_values=np.nan)
    d = np.full((nx, ny), 1e6)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nb = P[1 + dx:nx + 1 + dx, 1 + dy:ny + 1 + dy]
        with np.errstate(invalid='ignore'):
            # only the upper side of a step is a free edge
            d[ok & (np.isnan(nb) | (H - nb > jump))] = 0.5
    d[~ok] = 0
    for _ in range(int(edge / cell) + 2):
        E = np.pad(d, 1, constant_values=0)
        for dx, dy, w in ((1, 0, 1), (-1, 0, 1), (0, 1, 1), (0, -1, 1), (1, 1, 1.41), (1, -1, 1.41), (-1, 1, 1.41), (-1, -1, 1.41)):
            d = np.minimum(d, E[1 + dx:nx + 1 + dx, 1 + dy:ny + 1 + dy] + w)
        d[~ok] = 0
    k = np.clip(d * cell / edge, 0, 1)
    X, Y = np.meshgrid(x0 + (np.arange(nx) + .5) * cell, y0 + (np.arange(ny) + .5) * cell, indexing='ij')
    nz = fbm(np.stack([X, Y, np.zeros_like(X)], -1) * (0.55 / max(0.05, thick)) * 0.35 + 9.1, seed, 2)
    T = thick * np.sqrt(np.clip(1 - (1 - k) ** 2, 0.06, 1)) * (1 + lump * nz)
    V, F = [], []
    h = cell * 0.62
    cube = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    for i, j in zip(*np.nonzero(ok)):
        x, y, a, b = X[i, j], Y[i, j], H[i, j] - cell * 0.5, H[i, j] + max(T[i, j], cell * 0.4)
        o = len(V)
        V += [(x - h, y - h, a), (x + h, y - h, a), (x + h, y + h, a), (x - h, y + h, a),
              (x - h, y - h, b), (x + h, y - h, b), (x + h, y + h, b), (x - h, y + h, b)]
        F += [tuple(o + q for q in f) for f in cube]
    if not V:
        print('[env] no snow landed on', asset.name)
        return None
    v, f = soften(V, F, cell * 0.8, smooth, None)
    n = smooth_normals(v, f)
    # overhang: swell sideways more than up, let the lip droop
    v = v + n * np.array([1, 1, 0.45]) * thick * inflate
    side = np.clip(1 - np.abs(n[:, 2]), 0, 1)
    v[:, 2] -= side * thick * (0.12 + sag)
    # cull what nobody can see: undersides lying on the support
    fc = v[f].mean(1)
    fn = norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]))
    keep = np.ones(len(f), bool)
    for i in np.nonzero(fn[:, 2] < -0.35)[0]:
        c = Vector(fc[i])
        near = t.find_nearest(c, cell * 1.6)
        up = t.ray_cast(c, Vector((0, 0, 1)), thick * 1.2 + cell)
        if near[0] is not None and (near[0].z < c.z + cell * 0.4 and (c - near[0]).length < cell * 0.8 or up[0] is not None):
            keep[i] = False
    f = f[keep]
    use = np.unique(f); remap = np.full(len(v), -1); remap[use] = np.arange(len(use))
    v, f = v[use], remap[f]
    if len(f) > tris:
        me = bpy.data.meshes.new('d'); me.from_pydata(v.tolist(), [], f.tolist())
        ob = bpy.data.objects.new('d', me); bpy.context.collection.objects.link(ob)
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = tris / len(f)
        v, f = _arrays(_apply(ob))
        bpy.data.objects.remove(ob)
    p = Part(v, smooth_normals(v, f), v[:, :2].copy(), f)
    hgt = np.zeros(len(v))
    for i, c in enumerate(v):
        r = t.ray_cast(Vector(c) + Vector((0, 0, 0.004)), down, 1.0)
        hgt[i] = min(r[3] if r[0] is not None else 9, thick * (.3 + 1.2 * max(0, p.N[i][2])))      # lips have nothing below them
    p.C[:, 0] = 1
    p.C[:, 1] = np.clip(hgt / 0.5, 0, 1)
    p.C[:, 2] = 0
    if add:
        asset.add(p, 'snowcap', support=False)
    return p


def mound(sx, sy, h, seed=0, n=5):
    m, k = n * 3, n + 1
    a, t = np.meshgrid(np.linspace(0, 2 * math.pi, m + 1)[:-1], np.linspace(0, 1, k + 1)[1:], indexing='ij')
    P = np.stack([np.cos(a), np.sin(a), 0 * a], -1)
    wob = 1 + .16 * fbm(P * 1.3 + seed * 1.7, seed, 2)
    x, y = np.cos(a) * t * wob * sx / 2, np.sin(a) * t * wob * sy / 2
    z = h * (1 - t ** 2.2) ** 1.5 * (1 + .22 * fbm(np.stack([x, y, 0 * x], -1) * 1.9 + seed, seed, 2)) - .05 * t
    V = np.concatenate([[[0, 0, h]], np.stack([x, y, z], -1).reshape(-1, 3)])
    F = []
    for i in range(m):
        j = (i + 1) % m
        F.append((0, 1 + i * (k), 1 + j * (k)))
        for q in range(k - 1):
            p0, p1, p2, p3 = 1 + i * k + q, 1 + i * k + q + 1, 1 + j * k + q + 1, 1 + j * k + q
            F += [(p0, p1, p2), (p0, p2, p3)]
    F = np.array(F)
    p = Part(V, smooth_normals(V, F), V[:, :2], F)
    p.C[:, 1] = np.clip(V[:, 2] / .5, 0, 1) * .6; p.C[:, 2] = 0
    return p


def clump(sx, sy, sz, seed=0, n=5, height=None):
    """Free snow lump (bough load), flat-bottomed; the wide ones on the ground become drifts that feather out."""
    if min(sx, sy) >= .4 and sz >= .2:
        return mound(sx * 1.3, sy * 1.3, sz, seed, n)
    p = rock(sx, sy, sz * 2, n, 0.9, 0.22, seed)
    p.V[:, 2] = np.where(p.V[:, 2] < 0, p.V[:, 2] * 0.25, p.V[:, 2])
    p.N = smooth_normals(p.V, p.F)
    p.C[:, 1] = np.clip((p.V[:, 2] if height is None else height) / 0.5, 0, 1)
    p.C[:, 2] = 0
    return p


def icicles(asset, a, b, spacing=0.12, lo=0.08, hi=0.4, seed=0, sides=6, anchor_min=0.2):
    """A row of icicles hanging from segment a-b."""
    rng = np.random.default_rng(seed)
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = np.linalg.norm(b - a)
    s = rng.uniform(0, spacing)
    while s < L:
        c = a + (b - a) * s / L
        w = 0.5 + 0.5 * math.sin(s * 2.1 + seed) * math.sin(s * 0.77 + seed * 2)
        ln = lo + (hi - lo) * max(0.0, w * 0.75 + rng.random() * 0.35 - 0.08) ** 1.6
        r = 0.012 + ln * 0.045
        k = np.linspace(0, 1, 6)
        path = np.stack([c[0] + np.sin(k * 5 + s) * 0.004, c[1] + np.cos(k * 4 + s) * 0.004, c[2] + 0.02 - k * ln], 1)
        rad = r * (1 - k) ** 0.8 * (1 + 0.14 * np.sin(k * 19 + s * 9)) + 0.0015
        from kit import tube
        asset.add(tube(path, rad, sides, cap=False), 'ice', support=False)
        if ln > anchor_min:
            asset.anchor('drip', path[-1])
        s += spacing * rng.uniform(0.35, 1.7)
