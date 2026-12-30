#!/bin/sh
# Makes the one-file Ondah Setup. Needs makensis (NSIS 3).
#   setup/build.sh <folder with the four programs> <where to write it>
# The folder holds seelen.exe, node.exe (Windows x64), focuser.exe and handy.exe, as their makers publish them.
# Each is checked against the exact file Ondah was tested with.
set -e
cd "$(dirname "$0")"
from=$1 out=$2
check() { echo "$2  $1" | sha256sum -c --quiet; }
check "$from/seelen.exe" 64a190d7be44426a95b900c524a15d71044957160a245300c9ee98e2ad2be906 # Seelen UI 2.9.0, signed by SignPath Foundation
check "$from/node.exe" 48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e   # Node 24.24.0, signed by OpenJS Foundation
check "$from/focuser.exe" 53d96374d94ac172f5a9f4507bc55c87febdbb424e5d06eb4717866ef7c054b8 # Focuser 0.11.5, not signed by its maker
check "$from/handy.exe" aefe94ed92b2caa89813827fbc08e230b2809edda9c381a0f7e576353d7d437a   # Handy 0.10.3, signed by YNYNG LLC
rm -rf stage && mkdir stage
cp -r ../dist ../theme ../licenses ../install.ps1 setup.ps1 switches.mjs ondah.ico back.ico stage/
cp ../licenses/Seelen-lib-AGPL.txt stage/LICENSE.txt
cp "$from/seelen.exe" stage/seelen-setup.exe
cp "$from/node.exe" stage/node.exe
cp "$from/focuser.exe" stage/focuser-setup.exe
cp "$from/handy.exe" stage/handy-setup.exe
cat > stage/licenses/Programs.txt <<'T'
Ondah Setup carries these programs unchanged:

Seelen UI 2.9.0, AGPL-3.0. Source: https://github.com/eythaann/Seelen-UI/tree/v2.9.0
Node.js 24.24.0, MIT and others. License and source: https://github.com/nodejs/node/blob/v24.24.0/LICENSE
Focuser 0.11.5, MIT. Copyright Focuser Contributors. License and source: https://github.com/aadeshrao123/Focuser/tree/v0.11.5
Handy 0.10.3, MIT. Copyright CJ Pais. License and source: https://github.com/cjpais/Handy/tree/v0.10.3
T
# Windows PowerShell reads a script as plain ASCII unless it says otherwise.
for f in stage/*.ps1; do if LC_ALL=C grep -nP '[^\x00-\x7F]' "$f"; then echo "$f has a letter Windows PowerShell would misread"; exit 1; fi; done
makensis -V2 -WX -DVERSION="$(cat VERSION)" -DOUT="$out" ondah.nsi
rm -rf stage
ls -la "$out"; sha256sum "$out"
