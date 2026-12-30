"""Checks the theme against a copy of Seelen UI's source, and optionally draws it.

  python3 tools/check.py <Seelen-UI folder> <compile program> [picture folder]

The compile program is tools/compile, built with `cargo build --release`. It uses the same
style compiler, in the same version, as Seelen.
"""
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
seelen, compiler = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2]).resolve()
problems = []


def compile_theme(theme):
    """Compiles a theme's styles in a scratch folder. Returns {widget id or 'shared': css}."""
    work = pathlib.Path(tempfile.mkdtemp()) / "theme"
    shutil.copytree(theme, work)
    meta = (theme / "metadata.yml").read_text()
    files = {w: p for w, p in re.findall(r'"?(@seelen/[\w-]+)"?:\s*!include\s+(\S+)', meta)}
    files["shared"] = re.search(r"sharedStyles:\s*!include\s+(\S+)", meta)[1]
    out = {}
    for name, path in files.items():
        if not (work / path).exists():
            problems.append(f"{name}: {path} is missing")
            continue
        if path.endswith(".scss"):
            done = subprocess.run([str(compiler), str(work / path)], capture_output=True, text=True)
            if done.returncode:
                problems.append(f"{name}: {done.stdout.strip()}")
                continue
            out[name] = pathlib.Path(str(work / path) + ".css").read_text()
        else:
            out[name] = (work / path).read_text()
    return out


ours = compile_theme(ROOT / "theme")
base = compile_theme(seelen / "src/static/themes/default")

# 1. Every part we style exists in Seelen.
for widget in ours:
    if widget not in base:
        problems.append(f"{widget} is not a part of Seelen")

# 2. Every class we use exists in Seelen's own pages.
source = "\n".join(p.read_text(errors="replace") for folder in ("src", "libs") for p in (seelen / folder).rglob("*")
                   if p.suffix in (".svelte", ".ts", ".tsx", ".css", ".scss", ".yml", ".js") and "node_modules" not in p.parts)
for widget, css in ours.items():
    plain = re.sub(r"url\([^)]*\)|/\*.*?\*/", "", css, flags=re.S)
    for selector in re.findall(r"([^{}]+)\{", plain):
        for name in re.findall(r"\.([a-zA-Z][\w-]*)", selector):
            if not re.search(rf"(?<![\w-]){re.escape(name)}(?![\w-])", source):
                problems.append(f"{widget}: .{name} is not used by Seelen")

# 3. Every color name we read is set somewhere.
known = set(re.findall(r"(--[\w-]+)\s*:", source + "\n".join(ours.values())))
for widget, css in ours.items():
    for name in set(re.findall(r"var\((--[\w-]+)", css)):
        if name not in known:
            problems.append(f"{widget}: {name} is never set")

# 4. Text is readable, day and night (4.5 for text, 3 for marks).
def light(color):
    parts = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    parts = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in parts]
    return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]


def contrast(a, b):
    high, low = sorted((light(a), light(b)), reverse=True)
    return (high + 0.05) / (low + 0.05)


tokens = {n: re.findall(r"#[0-9a-f]{6}", v) for n, v in re.findall(r"(--[\w-]+):\s*([^;]+);", ours["shared"])}
def pair(name):
    value = tokens[name]
    return value if len(value) == 2 else value * 2

for front, back, least in [("--color-gray-900", "--ondah-paper", 4.5), ("--color-gray-600", "--ondah-card", 4.5),
                           ("--color-gray-500", "--ondah-card", 4.5), ("--color-gray-500", "--ondah-paper", 4.5),
                           ("--ondah-band-text", "--ondah-band", 4.5), ("--slu-std-ui-fg-color", "--ondah-accent", 4.5),
                           ("--color-gray-900", "--slu-std-ui-selected-overlay", 4.5), ("--ondah-accent", "--ondah-paper", 3)]:
    for i, time in enumerate(("day", "night")):
        ratio = contrast(pair(front)[i], pair(back)[i])
        if ratio < least:
            problems.append(f"{front} on {back} by {time}: contrast {ratio:.1f}, needs {least}")

# 5. The Chrome theme and the button pictures are complete.
chrome = json.loads((ROOT / "chrome-theme/manifest.json").read_text())
if chrome["theme"]["colors"]["frame"] != [31, 27, 22]:
    problems.append("Chrome's frame is not the ink band color")
for shape in ("minimize", "maximize", "restore", "close"):
    for state in ("", "_hover", "_pressed", "_disabled"):
        if not (ROOT / f"title-bar/pictures/{shape}{state}.png").exists():
            problems.append(f"picture {shape}{state}.png is missing")

print("\n".join(problems) if problems else f"ok: {len(ours)} style files, all parts, classes, colors and pictures check out")

if len(sys.argv) > 3:
    sys.path.insert(0, str(ROOT / "tools"))
    from preview import draw
    draw(seelen, base, ours, pathlib.Path(sys.argv[3]))
sys.exit(bool(problems))
