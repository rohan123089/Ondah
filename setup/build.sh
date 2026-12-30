#!/bin/sh
# Makes the one-file Ondah Setup. Needs makensis (NSIS 3).
#   setup/build.sh <Seelen's setup.exe> <node.exe for Windows x64> <where to write it>
# Both programs are checked against the exact files Ondah was tested with.
set -e
cd "$(dirname "$0")"
seelen=$1 node=$2 out=$3
check() { echo "$2  $1" | sha256sum -c --quiet; }
check "$seelen" 64a190d7be44426a95b900c524a15d71044957160a245300c9ee98e2ad2be906 # Seelen UI 2.9.0, signed by SignPath Foundation
check "$node" 48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e   # Node 24.24.0, signed by OpenJS Foundation
rm -rf stage && mkdir stage
cp -r ../dist ../theme ../licenses ../install.ps1 setup.ps1 switches.mjs ondah.ico back.ico stage/
cp ../licenses/Seelen-lib-AGPL.txt stage/LICENSE.txt
cp "$seelen" stage/seelen-setup.exe
cp "$node" stage/node.exe
cat > stage/licenses/Programs.txt <<'T'
Ondah Setup carries these programs unchanged:

Seelen UI 2.9.0, AGPL-3.0. Source: https://github.com/eythaann/Seelen-UI/tree/v2.9.0
Node.js 24.24.0, MIT and others. License and source: https://github.com/nodejs/node/blob/v24.24.0/LICENSE
T
# Windows PowerShell reads a script as plain ASCII unless it says otherwise.
for f in stage/*.ps1; do if LC_ALL=C grep -nP '[^\x00-\x7F]' "$f"; then echo "$f has a letter Windows PowerShell would misread"; exit 1; fi; done
makensis -V2 -WX -DVERSION="$(cat VERSION)" -DOUT="$out" ondah.nsi
rm -rf stage
ls -la "$out"; sha256sum "$out"
