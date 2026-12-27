"""blender.exe -b --factory-startup -P tools/blender/decor/build.py [-- item ...]   ->  public/models/decor.glb
   With item names, only those are rebuilt; the rest are reused from the .blend cache next to this file."""
import sys, os, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import bpy
import lib, items_nature, items_toys, items_cloth
from lib import bake
ORDER = 'carrot coal button pebble stick mitten scarf tophat beanie earmuffs bucket sunglasses pipe pinecone broom umbrella bowtie lights boots birdie'.split()
REACH = dict(carrot=.02, coal=.02, button=.012, pebble=.02, stick=.03, mitten=.05, scarf=.06, tophat=.10, beanie=.07, earmuffs=.05, bucket=.12, sunglasses=.03, pipe=.03, pinecone=.02, broom=.05, umbrella=.25, bowtie=.035, lights=.02, boots=.09, birdie=.03)
CACHE = os.path.join(HERE, 'decor_cache.blend'); OUT = os.path.join(HERE, '../../../public/models/decor.glb')
want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if want and os.path.exists(CACHE): bpy.ops.wm.open_mainfile(filepath=CACHE)
else:
    want = want or ORDER
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
total = 0
for nm in want:
    t0 = time.time(); fn = next(getattr(m, nm) for m in (items_nature, items_toys, items_cloth) if hasattr(m, nm)); items = fn(); obs = {}
    for o in [o for o in bpy.data.objects if o.get('src') == nm]: bpy.data.objects.remove(o)
    for m in [m for m in bpy.data.meshes if not m.users]: bpy.data.meshes.remove(m)
    variants = nm in ('coal', 'pebble')
    for it in items:
        ob, tr = bake(it, [] if variants else [x for x in items if x is not it], reach=REACH[nm]); ob['src'] = nm; ob.name = it.name; obs[it.name] = ob; total += tr
        o = it.origin
        if it.parent: q = next(x for x in items if x.name == it.parent).origin; ob.parent = obs[it.parent]; o = o - q
        ob.location = (o[0], -o[2], o[1])
    print(f'{nm}: {time.time() - t0:.1f}s', flush=True)
bpy.ops.wm.save_as_mainfile(filepath=CACHE, compress=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=False, export_materials='EXPORT', export_image_format='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                          export_active_vertex_color_when_no_material=True, export_animations=False, export_extras=False, export_tangents=False)
print('TOTAL rebuilt tris', total, ' GLB', round(os.path.getsize(OUT) / 1e6, 2), 'MB')
