#!/bin/sh
# Rebuilds the horse: ./horse.sh <folder for results>
cd "$(dirname "$0")/.."; B="$(ls -d /Applications/Blender*.app | head -1)/Contents/MacOS/Blender"
"$B" --background --disable-autoexec --python-exit-code 1 models/horse/riggedHorse.blend --python build/horse.py -- "$1/horse.json" && "$B" --background --python-exit-code 1 --python build/look_horse2.py -- "$1/horse.json" "$1"
