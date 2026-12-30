"""Writes theme/shared/_fonts.scss from the two font files.

A Seelen theme can't point to a font file from CSS, so the fonts are written into the styles.
Usage: python3 tools/fonts.py <newsreader.woff2> <ibm-plex-sans.woff2>
"""
import base64
import pathlib
import sys

FACE = '''@font-face {{
  font-family: "{name}";
  font-style: normal;
  font-weight: {weights};
  font-display: swap;
  src: url("data:font/woff2;base64,{data}") format("woff2");
}}
'''

root = pathlib.Path(__file__).resolve().parent.parent
faces = [("Ondah Newsreader", "200 800", sys.argv[1]), ("Ondah Plex", "100 700", sys.argv[2])]
text = "// Made by tools/fonts.py. Don't edit by hand. Licenses are in licenses/.\n"
for name, weights, path in faces:
    data = base64.b64encode(pathlib.Path(path).read_bytes()).decode()
    text += FACE.format(name=name, weights=weights, data=data)
(root / "theme/shared/_fonts.scss").write_text(text)
