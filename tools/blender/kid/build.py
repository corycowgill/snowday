"""blender -b --factory-startup -P build.py : builds, rigs, bakes AO and exports public/models/kid.glb (add `-- --blend` to keep a .blend)."""
import sys, os, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import bpy, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from lib import *
import skel, head, hat, jacket, limbs
OUT = os.path.abspath(os.path.join(HERE, '../../../public/models/kid.glb')); t0 = time.time()
for o in list(bpy.data.objects): bpy.data.objects.remove(o)

def orient(p):
    """Faces outward: from an explicit centre for shells, by signed volume for closed forms."""
    v = p.v; c = getattr(p, 'out', getattr(p, 'inn', None)); n = 0
    for q in p.f[:getattr(p, 'lead', None)]:
        a = v[list(q)]; m = a.mean(0)
        n += np.dot(np.cross(a[1] - a[0], a[-1] - a[0]), m - (v.mean(0) if c is None else c))
    if hasattr(p, 'inn'): n = -n
    if n < 0: p.f = [q[::-1] for q in p.f]
    return p
def both(ps):
    out = []
    for p in ps:
        m = orient(p).mirror(); out += [p, m]
        if hasattr(p, 'aofree'): m.aofree = p.aofree
    return out

skin = head.build_skin(); skin.out = head.C; lid, lash = head.build_lid()
P = [orient(skin)] + both([lid, lash, head.build_brow(), head.build_eye()])
P += [orient(p) for p in head.build_mouth() + head.build_hair() + hat.build_hat() + hat.build_pom() + jacket.build_torso() + jacket.build_trim()
      + jacket.build_hood() + jacket.build_patch() + jacket.build_scarf() + limbs.build_trousers()]
P += both([jacket.build_sleeve()] + limbs.build_mitten() + limbs.build_boot())
print('parts', len(P), round(time.time() - t0, 1), 's')

# ── welded smooth normals and ambient occlusion
AV, AF, o = [], [], 0
for p in P:
    if p.mat != 'eye': AV.append(p.v); AF += [tuple(i + o for i in q) for q in p.f]; o += len(p.v)
AV.append(np.array([[-1., 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]])); AF.append((o, o + 1, o + 2, o + 3))
bvh = BVHTree.FromPolygons(np.concatenate(AV).tolist(), AF); H = nrm(np.random.RandomState(1).normal(size=(22, 3)))
for p in P:
    key = np.round(p.v * 1e5).astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
    a = np.zeros((inv.max() + 1, 3)); np.add.at(a, inv, normals(p.v, p.f)); p.n = nrm(a[inv]) if getattr(p, 'nrm', None) is None else p.nrm; ao = np.ones(len(p.v))
    if p.mat != 'eye':
        for i, (v, n) in enumerate(zip(p.v, p.n)):
            d = H * np.where(H @ n < 0, -1, 1)[:, None]; w = d @ n; s = Vector(v + n * .0025); a = 0
            for k in range(len(H)):
                r = bvh.ray_cast(s, Vector(d[k]), .16)
                if r[0] is not None: a += w[k] * (1 - (r[3] / .16) ** .7)
            ao[i] = 1 - a / w.sum()
        if p.mat != 'fur':                                       # one relaxation pass removes ray noise
            acc = ao.copy(); c = np.ones(len(ao))
            for q in p.f: acc[list(q)] += ao[list(q)].mean(); c[list(q)] += 1
            ao = acc / c
    k = np.clip(ao, 0, 1)[:, None] ** (.55 if p.mat in ('skin', 'mouth') else .95)
    k = lerp(k, 1.0, p.aofree[:, None]) if hasattr(p, 'aofree') else k
    p.col = np.clip(p.col ** 1.35 * .16 * (1 - k) + p.col * k, 0, 1)
print('ao', round(time.time() - t0, 1), 's')

# ── armature
def B(v): v = np.asarray(v); return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)
arm = bpy.data.armatures.new('kid_rig'); rig = bpy.data.objects.new('kid_rig', arm); bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; rig.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
for k, (par, h) in skel.J.items():
    b = arm.edit_bones.new(k); b.head = B(h); b.tail = b.head + Vector((0, 0, .04)); b.align_roll(Vector((0, -1, 0)))
    if par: b.parent = arm.edit_bones[par]
bpy.ops.object.mode_set(mode='OBJECT')

# ── one skinned mesh per material
tot = 0
for m in dict.fromkeys(p.mat for p in P):
    ps = [p for p in P if p.mat == m]; n = np.concatenate([p.n for p in ps]); g = join(ps); me = bpy.data.meshes.new('kid_' + m); me.from_pydata(B(g.v).tolist(), [], g.f)
    ob = bpy.data.objects.new('kid_' + m, me); bpy.context.scene.collection.objects.link(ob); ob.parent = rig
    li = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', li); me.uv_layers.new(name='UVMap').data.foreach_set('uv', g.uv[li].ravel())
    ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.concatenate([g.col, np.ones((len(g.v), 1))], 1).astype(np.float32).ravel())
    me.color_attributes.active_color = ca; me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.normals_split_custom_set_from_vertices(B(n).tolist())
    me.materials.append(bpy.data.materials.new('kid_' + m)); W = np.array(list(g.w.values())); np.put_along_axis(W, np.argsort(-W, 0)[4:], 0, 0); s = W.sum(0)
    if (s < 1e-4).any(): print('UNWEIGHTED', m, (s < 1e-4).sum())
    W /= np.maximum(s, 1e-9)
    for k, w in zip(g.w, W):
        if w.max() <= 0: continue
        vg = ob.vertex_groups.new(name=k)
        for i in np.nonzero(w > .004)[0]: vg.add([int(i)], float(w[i]), 'REPLACE')
    if g.keys:
        ob.shape_key_add(name='Basis')
        for k, kv in g.keys.items():
            sk = ob.shape_key_add(name=k, from_mix=False); sk.value = 0; sk.data.foreach_set('co', B(kv).astype(np.float32).ravel())
    ob.modifiers.new('rig', 'ARMATURE').object = rig; tr = sum(len(q) - 2 for q in g.f); tot += tr; print(f'{m:9s} verts {len(g.v):6d} tris {tr:6d} keys {len(g.keys)}')
print('TOTAL TRIS', tot)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_skins=True, export_morph=True, export_morph_normal=False, export_animations=False,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_materials='EXPORT', export_rest_position_armature=True)
if '--blend' in sys.argv: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'kid.blend'))
print('done', os.path.getsize(OUT) // 1024, 'KB', round(time.time() - t0, 1), 's')
