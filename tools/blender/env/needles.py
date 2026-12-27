"""Spruce sprays modelled needle by needle, then rendered flat to an atlas (albedo+alpha, normal).
Atlas (v up): left half = long bough seen from above, base at the bottom. Right-top = hanging fringe, twigs dangling from the
top edge. Right-bottom = short tip tuft, base at the bottom."""
import math
import os

import bpy
import numpy as np

from kit import OUT_TEX, lin, norm
from textures import save, srgb, ss

A = 1024


def needle_mesh(twigs, rng, density=520, length=0.05, width=0.0052, droop=0.0, fan=0.85):
    """twigs: list of polylines (n,3) in the xy plane with z up toward the camera, each with a tip-lightness."""
    V, F, C = [], [], []
    base_d, base_l, tipc = lin('#0c4440'), lin('#1d7562'), lin('#5fae84')
    barkc = lin('#6b3f2e')
    for P, light, scale in twigs:
        P = np.asarray(P, float)
        seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
        L = seg.sum()
        cum = np.concatenate([[0], np.cumsum(seg)])
        # twig itself
        T = norm(np.gradient(P, axis=0))
        S = np.stack([-T[:, 1], T[:, 0], T[:, 2] * 0], 1)
        r = np.linspace(1, .35, len(P)) * .0055 * scale
        for i in range(len(P) - 1):
            o = len(V)
            for a, s in ((i, -1), (i, 0), (i, 1), (i + 1, -1), (i + 1, 0), (i + 1, 1)):
                p = P[a] + S[a] * s * r[a]
                V.append((p[0], p[1], p[2] + (r[a] if s == 0 else 0)))
                C.append(barkc * (1.1 if s == 0 else .7))
            F += [(o, o + 1, o + 4, o + 3), (o + 1, o + 2, o + 5, o + 4)]
        n = int(L * density)
        for k in range(n):
            s = (k + rng.random()) / n * L
            j = min(len(P) - 2, np.searchsorted(cum, s, 'right') - 1)
            t = (s - cum[j]) / seg[j]
            p = P[j] * (1 - t) + P[j + 1] * t
            d, sd = T[j], S[j]
            a = rng.uniform(-1, 1)
            side = math.copysign(abs(a) ** .55, a) * fan
            up = math.sqrt(max(0, 1 - (a * .95) ** 2)) * rng.choice([1, 1, -.5])
            fwd = .62 + .3 * (s / L)
            v = norm(d * fwd + sd * side + np.array([0, 0, 1]) * up * .55 + np.array([0, -droop, 0]))
            ln = length * scale * rng.uniform(.7, 1.12) * (1 - .35 * max(0, s / L - .8) / .2)
            w = width * rng.uniform(.8, 1.2)
            q = norm(np.cross(v, np.array([0, 0, 1])) + 1e-6)
            nn = np.cross(q, v)
            o = len(V)
            c = base_d + (base_l - base_d) * np.clip(.35 + .5 * up + rng.uniform(-.25, .25), 0, 1)
            c = c + (tipc - c) * light * ss(.7, 1, s / L) * .75
            for f, ww, cc in ((0, .5, .55), (.45, 1, .95), (1, .12, 1.25)):
                m = p + v * ln * f
                for e in (-1, 0, 1):
                    V.append(m + q * e * w * ww + nn * (w * .55 * ww if e == 0 else 0)); C.append(c * cc * (1.12 if e == 0 else .92))
            F += [(o, o + 1, o + 4, o + 3), (o + 1, o + 2, o + 5, o + 4), (o + 3, o + 4, o + 7, o + 6), (o + 4, o + 5, o + 8, o + 7)]
    return np.array([np.asarray(v, float) for v in V]), F, np.array(C)


def curve(p, a, L, bend=0.0, n=10, zc=0.0, wob=0.0, rng=None):
    out = [np.array(p, float)]
    for i in range(n):
        a += bend / n + (rng.uniform(-wob, wob) if rng is not None else 0)
        out.append(out[-1] + np.array([math.cos(a), math.sin(a), zc]) * L / n)
    return np.array(out)


def sprays(rng):
    H = math.pi / 2
    big, x0 = [], .25
    main = curve((x0, .015, 0), H, .9, .04, 14, wob=.03, rng=rng)
    big.append((main, 1, 1))
    for i in range(23):
        t = .04 + i / 23 * .9
        k = min(13, int(t * 14)); b = main[k] * (1 - (t * 14 - k)) + main[k + 1] * (t * 14 - k)
        s = 1 if i % 2 else -1
        L = (.235 * math.sin(min(1, (1.03 - t) * 1.75) * H) ** .8 * min(1, .62 + t * 1.6)) * rng.uniform(.85, 1.08)
        a = H - s * rng.uniform(.82, 1.05)
        tw = curve((b[0], b[1], .004 * s), a, L, s * .45, 8, wob=.05, rng=rng)
        big.append((tw, 1, .92))
        if L > .1:
            for q, sg in ((2, 1), (3, -1), (5, 1), (6, -1)):
                big.append((curve(tw[q] + [0, 0, -.004], a + s * .2 + sg * .8, L * .36 * (1 - q * .07), -sg * .3, 5, rng=rng), 1, .8))
    hang = []
    for i in range(13):
        x = .53 + i / 12 * .44
        L = (.2 + .22 * rng.random()) * (.75 + .25 * math.sin(i * 1.9))
        p = curve((x, .99, .01 * (i % 3)), -H + rng.uniform(-.22, .22), L, rng.uniform(-.2, .2), 8, rng=rng)
        hang.append((p, .8, .95))
        for q in (2, 4, 5):
            hang.append((curve(p[q], -H + rng.choice([-1, 1]) * .55, L * .33, 0, 4, rng=rng), .8, .8))
    hang.append((np.array([[.505, .99, .02], [.75, .985, .02], [.995, .99, .02]]), 0, 1))
    tuft = []
    for i in range(9):
        a = H + (i - 4) * .3
        L = .36 - abs(i - 4) * .035
        p = curve((.75 + (i - 4) * .006, .03, -.01 * abs(i - 4)), a, L, (i - 4) * .05, 8, wob=.05, rng=rng)
        tuft.append((p, 1, 1))
        for q, sg in ((3, 1), (4, -1), (6, 1)):
            tuft.append((curve(p[q], a + sg * .6, L * .33, 0, 4, rng=rng), 1, .85))
    # hanging twigs occupy y .5-1, tuft .0-.45
    return big, hang, tuft


def render(kind, V, F, C):
    sc = bpy.context.scene
    me = bpy.data.meshes.new('n'); me.from_pydata(V.tolist(), [], F)
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1))], 1).astype(np.float32).reshape(-1))
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    mt = bpy.data.materials.new('n'); mt.use_nodes = True
    nt = mt.node_tree; nt.nodes.clear()
    out, em = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeEmission')
    nt.links.new(em.outputs[0], out.inputs[0])
    if kind == 'a':
        c = nt.nodes.new('ShaderNodeVertexColor'); c.layer_name = 'Col'
        ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .05
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = .8
        nt.links.new(c.outputs[0], mx.inputs[6]); nt.links.new(ao.outputs[1], mx.inputs[7]); nt.links.new(mx.outputs[2], em.inputs[0])
    else:
        g = nt.nodes.new('ShaderNodeNewGeometry')
        m = nt.nodes.new('ShaderNodeVectorMath'); m.operation = 'MULTIPLY_ADD'
        m.inputs[1].default_value = (.5, .5, .5); m.inputs[2].default_value = (.5, .5, .5)
        nt.links.new(g.outputs['Normal'], m.inputs[0]); nt.links.new(m.outputs[0], em.inputs[0])
    me.materials.append(mt)
    ob = bpy.data.objects.new('n', me); sc.collection.objects.link(ob)
    f = os.path.join(bpy.app.tempdir, f'needle_{kind}.exr')
    sc.render.filepath = f
    sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_mode = 'RGBA'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(f)
    a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a)
    a = a.reshape(im.size[1], im.size[0], 4).astype(float)
    bpy.data.objects.remove(ob)
    al = a[..., 3:4]
    return np.where(al > 1e-3, a[..., :3] / np.maximum(al, 1e-3), 0), al[..., 0]


def bleed(rgb, a):
    """push colour outward so mips do not pick up black"""
    w = a.copy(); c = rgb * a[..., None]
    out, ow = rgb.copy(), a > .02
    for r in (2, 4, 8, 16, 32, 64, 128):
        f = np.exp(-((np.fft.fftfreq(A)[:, None] ** 2 + np.fft.fftfreq(A)[None] ** 2) * A * A) / (2 * (A / (r * 3)) ** 2))
        bw = np.real(np.fft.ifft2(np.fft.fft2(w) * f))
        bc = np.stack([np.real(np.fft.ifft2(np.fft.fft2(c[..., k]) * f)) for k in range(3)], 2)
        ok = (~ow) & (bw > 1e-3)
        out[ok] = (bc / np.maximum(bw, 1e-4)[..., None])[ok]
        ow |= ok
    return np.clip(out, 0, 1)


def build():
    rng = np.random.default_rng(7)
    big, hang, tuft = sprays(rng)
    ms = [needle_mesh(big, rng, 560, .043), needle_mesh(hang, rng, 520, .036, droop=.25), needle_mesh(tuft, rng, 560, .044)]
    # keep each spray inside its cell
    ms[1][0][:, 1] = np.maximum(ms[1][0][:, 1], .505); ms[1][0][:, 0] = np.clip(ms[1][0][:, 0], .503, .998)
    ms[0][0][:, 0] = np.minimum(ms[0][0][:, 0], .497)
    ms[2][0][:, 1] = np.minimum(ms[2][0][:, 1], .495); ms[2][0][:, 0] = np.clip(ms[2][0][:, 0], .503, .998)
    V, F, C, o = [], [], [], 0
    for v, f, c in ms:
        V.append(v); C.append(c); F += [tuple(i + o for i in q) for q in f]; o += len(v)
    V, C = np.concatenate(V), np.concatenate(C)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = False
    sc.render.resolution_x = sc.render.resolution_y = A
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Raw'
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 1
    co = bpy.data.objects.new('c', cam); co.location = (.5, .5, 2); sc.collection.objects.link(co); sc.camera = co
    col, al = render('a', V, F, C)
    nm, _ = render('n', V, F, C)
    al = np.clip(al * 1.25, 0, 1)
    save('needles_a', np.concatenate([srgb(bleed(col, al)), al[..., None]], 2), 'WEBP', 90)
    n = bleed(nm, al)
    save('needles_n', np.stack([n[..., 0], n[..., 1], np.full_like(al, .72)], 2), 'WEBP', 92)
    print('[env] needle coverage', al.mean())
