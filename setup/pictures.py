"""Draws the pictures for Ondah Setup from the same ink drop as the window buttons.

Usage: python3 setup/pictures.py   (needs Playwright with Chromium, and Pillow)
"""
import io, pathlib, re
from PIL import Image
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
fonts = (HERE.parent / "theme/shared/_fonts.scss").read_text()
DROP = "M6.2.8C9.1.7 11.3 3 11.1 6C11 9.2 8.9 11.2 5.9 11.1C2.8 11 .8 8.8.9 5.9C1 2.9 3.2.9 6.2.8Z"
BAR = "M1 8.6C2.6 7.8 9.2 7.7 11 8.5C11.4 9.8 10.6 10.6 9.4 10.7H2.6C1.3 10.6.6 9.7 1 8.6Z"

def icon(inner):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="256" height="256">'
            f'<path fill="#F6F1E7" d="M5 1.2C9.6.7 14.6.8 19 1.2C21.4 1.4 22.6 2.7 22.8 5C23.2 9.6 23.2 14.4 22.8 19C22.6 21.3 21.4 22.6 19 22.8C14.4 23.2 9.6 23.2 5 22.8C2.6 22.6 1.4 21.3 1.2 19C.8 14.4.8 9.6 1.2 5C1.4 2.7 2.6 1.4 5 1.2Z"/>'
            f'<g transform="translate(5.2 5.2) scale(1.13)">{inner}</g></svg>')

with sync_playwright() as p:
    b = p.chromium.launch()
    def shot(html, w, h, clear=False, scale=1):
        page = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=scale)
        page.set_content(f'<style>{fonts}*{{margin:0;box-sizing:border-box}}</style>{html}')
        page.evaluate("document.fonts.ready"); page.wait_for_timeout(150)
        return Image.open(io.BytesIO(page.screenshot(omit_background=clear)))
    for name, inner in {"ondah": f'<path fill="#C8441B" d="{DROP}"/>', "back": f'<path fill="none" stroke="#1F1B16" stroke-width="1" d="M1.6 1.6H10.6V7H1.6Z"/><path fill="#1F1B16" d="{BAR}"/>'}.items():
        big = shot(icon(inner), 256, 256, True)
        big.save(HERE / f"{name}.ico", sizes=[(s, s) for s in (16, 20, 24, 32, 40, 48, 64, 128, 256)])
    side = f'''<div style="width:164px;height:314px;background:#1F1B16;color:#F1EADB;position:relative;overflow:hidden">
      <svg viewBox="0 0 12 12" style="position:absolute;width:210px;left:-74px;top:112px"><path fill="#C8441B" d="{DROP}"/></svg>
      <div style="position:absolute;left:20px;top:22px;font:400 30px/1 'Ondah Newsreader'">Ondah</div></div>'''
    shot(side, 164, 314, scale=3).convert("RGB").save(HERE / "side.bmp")
    head = f'<div style="width:150px;height:57px;background:#F6F1E7"><svg viewBox="0 0 12 12" style="position:absolute;width:26px;right:18px;top:15px"><path fill="#C8441B" d="{DROP}"/></svg></div>'
    shot(head, 150, 57, scale=3).convert("RGB").save(HERE / "head.bmp")
