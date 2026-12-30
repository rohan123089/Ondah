"""Draws the ink-drop window buttons as see-through pictures (64 x 64).

Usage: python3 title-bar/make_pictures.py   (needs Playwright with Chromium)
"""
import pathlib
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
RING = "M6 1.3C9 1.1 10.9 3.2 10.7 6C10.6 9 8.7 10.8 5.9 10.7C3 10.6 1.2 8.7 1.3 5.9C1.4 3.1 3.2 1.4 6 1.3Z"
SHAPES = {
    "minimize": '<path fill="{c}" d="M1 7.6C2.6 6.8 9.2 6.7 11 7.5C11.4 8.8 10.6 9.6 9.4 9.7H2.6C1.3 9.6.6 8.7 1 7.6Z"/>',
    "maximize": f'<path fill="none" stroke="{{c}}" stroke-width="1.4" d="{RING}"/>',
    # Half full: the window can go back to its own size.
    "restore": f'<path fill="none" stroke="{{c}}" stroke-width="1.4" d="{RING}"/>'
               '<path fill="{c}" d="M1.4 6C3.2 5.5 8.6 6.5 10.6 6C10.6 9 8.7 10.8 5.9 10.7C3 10.6 1.3 8.7 1.4 6Z"/>',
    "close": '<path fill="{c}" d="M6.2.8C9.1.7 11.3 3 11.1 6C11 9.2 8.9 11.2 5.9 11.1C2.8 11 .8 8.8.9 5.9C1 2.9 3.2.9 6.2.8Z"/>',
}
STATES = {"": ("#F1EADB", 1), "_hover": ("#E8643A", 1), "_pressed": ("#C8441B", 1), "_disabled": ("#F1EADB", 0.35)}

with sync_playwright() as p:
    page = p.chromium.launch().new_page(viewport={"width": 64, "height": 64})
    for shape, path in SHAPES.items():
        for state, (color, opacity) in STATES.items():
            # A little empty space around the drop keeps it small inside a thin bar.
            svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 14 14" width="64" height="64" '
                   f'opacity="{opacity}">{path.format(c=color)}</svg>')
            if not state:
                (HERE / "source" / f"{shape}.svg").write_text(svg + "\n")
            page.set_content(f'<body style="margin:0;background:transparent">{svg}</body>')
            page.screenshot(path=str(HERE / "pictures" / f"{shape}{state}.png"), omit_background=True)
