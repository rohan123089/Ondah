"""Draws the theme on copies of Seelen's own page structure and styles. Called by check.py."""
import html
import pathlib
from urllib.parse import quote
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H = 1440, 900


def picture(kind):
    """A small stand-in for a window's preview."""
    lines = lambda x, y, n, w, c: "".join(f'<rect x="{x}" y="{y+i*22}" width="{w-(i*37)%90}" height="7" rx="3" fill="{c}"/>' for i in range(n))
    art = {
        "notes": '<rect width="480" height="270" fill="#fbf8f1"/><rect width="120" height="270" fill="#efe8d9"/><text x="150" y="52" font-family="Georgia" font-size="24" fill="#1f1b16">Renal physiology</text>' + lines(150, 78, 8, 290, "#c6bca9") + lines(16, 30, 7, 88, "#c6bca9"),
        "web": '<rect width="480" height="270" fill="#fff"/><rect x="40" y="30" width="250" height="150" fill="#d3e1ea"/>' + lines(310, 36, 7, 140, "#c9ced2") + lines(40, 200, 3, 400, "#c9ced2"),
        "video": '<rect width="480" height="270" fill="#22302c"/><circle cx="240" cy="125" r="70" fill="#d7e3cb"/><circle cx="240" cy="125" r="34" fill="#c8441b"/><rect x="20" y="245" width="440" height="4" fill="#57635f"/><rect x="20" y="245" width="170" height="4" fill="#f1eadb"/>',
        "music": '<rect width="480" height="270" fill="#1c1c1c"/><rect x="30" y="40" width="120" height="120" fill="#e3a857"/>' + lines(180, 60, 7, 260, "#4a4a4a"),
    }[kind]
    return "data:image/svg+xml," + quote(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270">{art}</svg>')


def app(color, letter):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="{color}"/>'
           f'<text x="24" y="33" text-anchor="middle" font-family="Georgia" font-size="25" fill="#fff">{letter}</text></svg>')
    return "data:image/svg+xml," + quote(svg)


APPS = {"Kula": ("#5e7355", "K"), "Chrome": ("#3f6f8f", "C"), "Spotify": ("#2c2c2c", "S"), "Memo": ("#c8441b", "M"),
        "Explorer": ("#b98a2f", "E"), "Lectures": ("#57466b", "L")}
WINDOWS = [("Kula", "Renal physiology - Kula", "notes"), ("Chrome", "Canvas - Chrome", "web"),
           ("Lectures", "Lecture 14, acid-base", "video"), ("Spotify", "Spotify", "music")]
CLOSE = '<button data-skin="transparent"><div class="svg-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M18 6 6 18M6 6l12 12"/></svg></div></button>'


def icon(name, cls=""):
    return f'<figure class="slu-icon-outer {cls}"><img src="{app(*APPS[name])}"></figure>'


def draw(seelen, base, ours, out):
    out.mkdir(parents=True, exist_ok=True)
    unlayered = "".join((seelen / f"libs/core/styles/{n}.css").read_text() for n in ("reset", "colors", "radius", "shadows", "spacings"))
    accent = ":root{" + "".join(f"--system-accent-{n}color:#0067c0;" for n in ("", "dark-", "darker-", "darkest-", "light-", "lighter-", "lightest-")) + "}"

    def page(widget, body, structure="", extra=""):
        css = "@layer reset,a,b,c,d;" + accent + unlayered + structure
        for layer, text in (("a", base["shared"]), ("b", base[widget]), ("c", ours["shared"]), ("d", ours[widget])):
            css += "\n@layer " + layer + "{" + text + "}"
        return f'<!doctype html><meta charset="utf-8"><html><style>{css}\n{extra}</style><body><div id="root">{body}</div></body></html>'

    def styles(folder, setup):
        return "".join(p.read_text() for p in sorted((seelen / "src").rglob("*.css")) if folder in str(p)) + setup

    def text(value, click=True):
        return f'<div class="ft-bar-item {"ft-bar-item-clickable" if click else ""}"><div class="ft-bar-item-content"><span>{value}</span></div></div>'

    bar_css = next(p for p in (seelen / "src").rglob("*.css") if ".ft-corner-button" in p.read_text() and "themes" not in p.parts).read_text()
    bar = page("@seelen/fancy-toolbar", '<div class="ft-bar top"><div class="ft-bar-left">' + text("Study") + text("Renal physiology - Kula", False)
               + '</div><div class="ft-bar-center">' + text("Wed 30 Dec  12:04") + '</div><div class="ft-bar-right">' + text("Memo") + text("82%") + "</div></div>",
               ":root{--config-item-size:18px;--config-margin:0px;--config-padding:5px;}" + bar_css)
    dock_css = (next((seelen / "src").rglob("weg/**/global.css"))).read_text()
    items = ""
    for i, name in enumerate(APPS):
        state = "weg-item-open-sign-active" if i in (0, 1, 2) else ""
        state += " weg-item-open-sign-focused" if i == 0 else ""
        badge = '<div class="weg-item-badge">3</div>' if name == "Memo" else ""
        items += f'<div class="weg-item-drag-container"><div class="weg-item-overlay"><div class="weg-item">{icon(name, "weg-item-icon")}</div>{badge}<div class="weg-item-open-sign {state}"></div></div></div>'
    dock = page("@seelen/weg", f'<div class="taskbar bottom horizontal" data-has-margin="true" data-size="min-content"><div class="weg-items-container"><div class="weg-items"><div class="weg-items-center">{items}</div></div></div></div>',
                dock_css + ":root{--config-item-size:44px;--config-margin:8px;--config-padding:8px;--config-space-between-items:8px;}")
    notes = page("@seelen/notifications", '<div class="slu-std-popover notifications-popup"><div class="notifications-popup-header"><span>Notifications</span><button data-skin="transparent">Clear all</button></div><div class="notifications-popup-body">'
                 + "".join(f'<div class="notification"><div class="notification-header"><div class="notification-header-info"><span>{a}</span><span>{t}</span></div></div><div class="notification-body"><div class="notification-body-content"><p>{b}</p></div></div></div>'
                           for a, t, b in (("Canvas", "11:52", "Renal quiz opens tomorrow at 8:00"), ("Calendar", "11:30", "SEVA clinic, Saturday 9:00")))
                 + "</div></div>", extra="body{background:transparent}#root{padding:8px;width:max-content}")
    windows = "".join(f'<div class="window"><div class="window-header">{icon(a)}<div class="window-title">{t}</div>{CLOSE}</div><div class="window-preview-container" style="aspect-ratio:16/9"><img class="window-preview" src="{picture(k)}"></div></div>' for a, t, k in WINDOWS)
    spaces = "".join(f'<div class="workspace {c}"><div class="workspace-header"><input class="workspace-name-input" value="{n}"></div><div class="workspace-preview"></div></div>'
                     for n, c in (("Study", "workspace-active workspace-viewing"), ("Everyday", ""), ("AI", "")))
    overview = page("@seelen/workspaces-viewer", f'<div class="workspaces-viewer"><div class="monitor" style="position:fixed;inset:0"><div class="active-wallpaper"></div><div class="workspaces" style="--column-count:3;--row-count:1">{spaces}<button class="add-workspace-column">+</button><button class="add-workspace-row">+</button></div><div class="windows">{windows}</div></div></div>', extra="body{overflow:hidden}")
    tasks = "".join(f'<div class="task" tabindex="0"><div class="task-header">{icon(a, "task-icon")}<div class="task-title">{t}</div>{CLOSE}</div><div class="task-preview-container"><img class="task-preview" src="{picture(k)}"></div></div>' for a, t, k in WINDOWS)
    switcher = page("@seelen/task-switcher", f'<div class="task-switcher-window"><div class="task-switcher-monitor" style="height:100%"><div class="task-switcher">{tasks}</div></div></div>', extra="body{background:transparent}")

    drop = lambda n: f'<img width="14" height="14" src="data:image/svg+xml,{quote((ROOT / f"title-bar/source/{n}.svg").read_text())}">'
    def window(x, y, w, h, title, kind, front):
        return (f'<div class="w {"" if front else "back"}" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px"><div class="band"><span>{title}</span>{drop("minimize")}{drop("maximize")}{drop("close")}</div>'
                f'<img class="fill" src="{picture(kind)}"></div>')
    frame = lambda doc, css: f'<iframe style="{css}" srcdoc="{html.escape(doc, quote=True)}"></iframe>'
    desk_css = """:root{color-scheme:light dark}body{margin:0;overflow:hidden;background:light-dark(#f6f1e7,#17140f)}iframe{position:absolute;border:0;background:none}
      .w{position:absolute;border-radius:8px;overflow:hidden;box-shadow:0 14px 40px rgb(31 27 22/.22)}.fill{width:100%;height:calc(100% - 20px);object-fit:cover;object-position:left top;display:block}
      .band{height:20px;background:light-dark(#1f1b16,#3d352b);color:#f1eadb;font:500 11px "Segoe UI",sans-serif;display:flex;align-items:center;gap:12px;padding:0 10px}.band span{flex:1}.back .band{background:light-dark(#5a5146,#2a251e)}"""
    desk = lambda more="": (f'<!doctype html><meta charset="utf-8"><style>{desk_css}</style>' + window(110, 84, 760, 560, "Renal physiology - Kula", "notes", not more)
                            + window(620, 250, 640, 440, "Lecture 14, acid-base", "video", False) + frame(bar, f"left:0;top:0;width:{W}px;height:30px")
                            + frame(dock, f"left:0;top:{H-110}px;width:{W}px;height:110px") + (more or frame(notes, f"left:{W-390}px;top:34px;width:390px;height:260px")))
    scenes = {"desktop": desk(), "switch": desk(frame(switcher, f"inset:0;width:{W}px;height:{H}px")), "all-windows": overview}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for time, scheme in (("day", "light"), ("night", "dark")):
            tab = browser.new_page(viewport={"width": W, "height": H}, color_scheme=scheme)
            for name, doc in scenes.items():
                tab.set_content(doc)
                tab.wait_for_timeout(500)
                if name == "switch":
                    tab.frames[-1].locator(".task").first.focus()
                tab.screenshot(path=str(out / f"{name}-{time}.png"))
        browser.close()
