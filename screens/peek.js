// Point at a name in the dock and see its windows. A still picture shows at once; the living one goes on top when Seelen can.
import { h } from "./tools.js";

const STILL = 2000, MOST = 16;

export function peek(place, { leave }) {
  const root = h("section", { class: "peek", "aria-label": "Open windows", inert: true });
  let app = null, at = 0, stills = {}, session = "", settle = 0, again = 0, drawn = "", scrolling = 0;
  const shape = (w) => { const p = stills[w.id], r = w.rect, s = p ? p.width / p.height : r ? (r.right - r.left) / (r.bottom - r.top) : 1.6; return Math.min(Math.max(s || 1.6, 0.7), 2.2); };

  function draw() {
    const look = JSON.stringify([app.key, app.windows.map((w) => [w.id, w.title, w.isIconic, shape(w), stills[w.id]?.hash])]);
    if (look === drawn) return false;
    drawn = look;
    // Many windows get smaller pictures first, and only then a row that scrolls.
    const wide = app.windows.reduce((n, w) => n + shape(w), 0), room = innerWidth - 48 - 12 * app.windows.length - 20;
    const tall = Math.round(Math.max(76, Math.min(132, room / wide))), left = root.scrollLeft;
    root.style.setProperty("--tall", `${tall}px`);
    root.replaceChildren(...app.windows.map((w) => {
      const p = stills[w.id], title = w.title || app.name, open = () => { place.toWindow(w.id, false); leave(); };
      return h("div", { class: "seen", style: `width:${Math.round(tall * shape(w))}px`, onauxclick: (e) => { if (e.button === 1) place.close(w.id); } },
        h("header", {}, h("span", { title }, title), h("button", { "aria-label": `Close ${title}`, title: "Close this window", onclick: () => place.close(w.id) }, "×")),
        h("button", { class: "face", "aria-label": `Go to ${title}`, "data-window": w.id, onclick: open }, p ? h("img", { src: `data:image/webp;base64,${p.data}`, alt: "" }) : h("i", {}, w.isIconic ? "Put away" : app.name)));
    }));
    root.scrollLeft = left;
    const half = root.offsetWidth / 2;
    root.style.left = `${Math.round(Math.min(Math.max(at, half + 12), innerWidth - half - 12) - half)}px`;
    return true;
  }
  const still = async () => { const mine = app?.key, got = await place.pictures(); if (got && app?.key === mine && mine) { stills = got; if (draw()) live(); } };

  /** Windows itself paints these over the pictures, so they are asked for only once everything stands still. */
  async function live() {
    if (!app || !session) return;
    const mine = session, box = root.getBoundingClientRect(), r = devicePixelRatio || 1, px = (v) => Math.round(v * r);
    const edges = { left: Math.ceil((box.left + 1) * r), top: px(box.top), right: Math.floor((box.right - 1) * r), bottom: px(box.bottom) };
    const targets = [...root.querySelectorAll(".face")].map((el) => { const b = el.getBoundingClientRect(); return { id: app.windows.find((w) => String(w.id) === el.dataset.window)?.id, rect: { left: px(b.left), top: px(b.top), right: px(b.right), bottom: px(b.bottom) } }; })
      .filter((t) => t.id !== undefined && t.rect.right > edges.left && t.rect.left < edges.right).slice(0, MOST)
      .map((t) => ({ ...t, clip: { ...t.rect, left: Math.max(t.rect.left, edges.left), right: Math.min(t.rect.right, edges.right) } }));
    const lit = await place.live(mine, targets);
    if (mine !== session) return void place.dark(mine); // it closed while we were asking
    clearTimeout(again);
    // What can't be shown living gets a fresh still now and then, only while you look.
    if (!lit || lit.length < targets.length) again = setTimeout(async () => { await still(); live(); }, STILL);
  }
  function off() { clearTimeout(settle); clearTimeout(again); if (session) { const old = session; session = ""; place.dark(old); } }
  root.addEventListener("scroll", () => { cancelAnimationFrame(scrolling); scrolling = requestAnimationFrame(live); });
  root.addEventListener("wheel", (e) => { if (!e.deltaX) { root.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });

  return {
    root,
    get key() { return app?.key ?? ""; },
    show(next, x) {
      off();
      app = next; at = x; drawn = "";
      session = `ondah-${crypto.randomUUID()}`;
      draw();
      root.classList.add("on"); root.inert = false;
      settle = setTimeout(live, 180);
      still();
    },
    /** The same app, after one of its windows opened, closed or changed. */
    fresh(next) { if (!app) return; if (!next?.windows.length) return this.hide(); app = next; if (draw()) live(); },
    hide() { if (!app) return; off(); app = null; stills = {}; root.classList.remove("on"); root.inert = true; },
  };
}
