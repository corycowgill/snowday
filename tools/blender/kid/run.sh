#!/bin/sh
# rebuild kid.glb; prints only the interesting lines
blender -b --factory-startup -P "$(dirname "$0")/build.py" 2>&1 | grep -v "INFO\|^$\|Blender"
