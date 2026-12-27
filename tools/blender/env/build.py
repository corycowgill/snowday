"""blender -b --factory-startup -P tools/blender/env/build.py -- <targets>
targets: textures needles trees house yard yard2 dress | all, or single asset names (e.g. house:bench)"""
import importlib
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['all']
ALL = ['textures', 'needles', 'trees', 'house', 'yard', 'yard2', 'dress']
if args == ['all']:
    args = ALL
for a in args:
    mod, _, only = a.partition(':')
    t = time.time()
    kit.reset()
    m = importlib.import_module(mod)
    m.build(*([only.split('+')] if only else []))
    print(f'[env] == {a} {time.time() - t:.1f}s', flush=True)
