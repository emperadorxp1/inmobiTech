#!/bin/sh
# Uso: build.sh <proyecto> <opción>. Genera y comprime apps/web/public/models/<proyecto>-<opción>.glb
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
blender=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
out="$root/apps/web/public/models/$1-$2.glb"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
"$blender" --background --factory-startup --python-exit-code 1 \
  --python "$root/tools/blender/generate.py" -- "$root/data/projects/$1/project.json" "$2" "$tmp/model.glb"
"$root/node_modules/.bin/gltf-transform" meshopt "$tmp/model.glb" "$out"
ls -lh "$out"
