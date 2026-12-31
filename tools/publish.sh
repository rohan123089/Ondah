#!/bin/bash
# Puts out the version in setup/VERSION: tests it, builds it, and pushes it to the branch the Update button looks at.
set -euo pipefail
cd "$(dirname "$0")/.."
v=$(tr -d '[:space:]' < setup/VERSION)
npm test > /dev/null || { echo "A test fails, so nothing was put out."; exit 1; }
npm run build > /dev/null
[ -z "$(git status --porcelain)" ] || { echo "Commit first: what goes out has to be what is on main."; exit 1; }
git fetch -q origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse FETCH_HEAD)" ] || { echo "Push main first."; exit 1; }
words=$(awk -v v="## $v" '$0==v{on=1;next} /^## /{on=0} on' CHANGES.md)
grep -q '[^[:space:]]' <<< "$words" || { echo "CHANGES.md says nothing about $v."; exit 1; }
to=$(mktemp -d); trap 'git worktree remove --force "$to/w" 2>/dev/null || true; rm -rf "$to"' EXIT
if git fetch -q origin updates 2>/dev/null; then git worktree add -q --detach "$to/w" FETCH_HEAD
else git worktree add -q --detach "$to/w"; git -C "$to/w" checkout -q --orphan updates-first; git -C "$to/w" rm -rqf .; fi
node tools/pack.mjs "$to/w/ondah.pack"
V=$v WORDS=$words node -e '
const fs = require("fs"), crypto = require("crypto"), dir = process.argv[1];
fs.writeFileSync(`${dir}/latest.json`, JSON.stringify({ version: process.env.V, words: process.env.WORDS.trim(), sha256: crypto.createHash("sha256").update(fs.readFileSync(`${dir}/ondah.pack`)).digest("hex") }, null, 2) + "\n");' "$to/w"
git -C "$to/w" add ondah.pack latest.json
git -C "$to/w" commit -qm "Ondah $v"
git -C "$to/w" push -q origin HEAD:refs/heads/updates
echo "Ondah $v is out."
