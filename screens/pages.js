// Pages: starts empty. You add web pages, name them, and sort them into groups. Each opens in a window of its own.
import { ease, h } from "./tools.js";

async function ask(body) {
  let r;
  try { r = await fetch("/__ondah/pages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) }); } catch { throw new Error("Ondah isn't running, so nothing was changed."); }
  const a = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(a.error || "That didn't work.");
  return a;
}
const isStudy = (name) => name.trim().toLowerCase() === "study";

export function pages(root) {
  let data = null, editing = "", menu = "", dragging = null, picking = false, said = null, timer = 0;
  const address = h("input", { id: "address", placeholder: "Paste an address to add a page", "aria-label": "Address of a new page", autocomplete: "off", spellcheck: "false" });
  const into = h("select", { "aria-label": "Group for the new page" });
  const tabs = h("button", { class: "quiet", onclick: () => { picking = !picking; draw(); } });
  const add = h("form", { class: "add", onsubmit: async (e) => { e.preventDefault(); if (address.value.trim() && await change({ do: "add", url: address.value, group: into.value || "Everyday" })) { address.value = ""; address.focus(); } } }, address, into, h("button", { class: "plain" }, "Add"), tabs);
  const status = h("div", { class: "status", role: "status" }), list = h("div", { class: "groups" }), tray = h("div", { class: "tray" });
  root.replaceChildren(h("main", {}, h("h1", {}, "Pages"), add, tray, status, list));

  function tell(text, undo = false) { clearTimeout(timer); said = text ? { text, undo } : null; status.replaceChildren(...(said ? [h("span", {}, text), undo && h("button", { onclick: () => change({ do: "undo" }) }, "Undo")].filter(Boolean) : [])); if (said) timer = setTimeout(() => tell(""), 9000); }
  async function change(want, words = "") {
    try { data = await ask(want); editing = menu = ""; tell(words, Boolean(words)); ease(draw); return true; }
    catch (e) { tell(e.message); return false; }
  }
  async function open(p) {
    if (p.closed) return tell(`${p.name} opens again when you are done studying.`);
    try { data = await ask({ do: "open", url: p.url }); draw(); setTimeout(load, 3000); } catch (e) { tell(e.message); }
  }
  async function load() { if (editing || dragging) return; try { const next = await ask({ do: "look" }); if (JSON.stringify(next) !== JSON.stringify(data)) { data = next; draw(); } if (said?.text.startsWith("Ondah isn't")) tell(""); } catch (e) { tell(e.message); } }

  const id = (g, p) => `${g.name}|${p?.url ?? ""}`;
  function pageRow(g, p) {
    if (editing === id(g, p)) {
      const name = h("input", { value: p.name, "aria-label": "Name" }), url = h("input", { value: p.url, "aria-label": "Address", spellcheck: "false" });
      return h("li", { class: "edit" }, h("form", { onsubmit: (e) => { e.preventDefault(); change({ do: "rename", group: g.name, url: p.url, name: name.value, ...(url.value !== p.url ? { address: url.value } : {}) }); }, onkeydown: (e) => { if (e.key === "Escape") { editing = ""; draw(); } } }, name, url,
        h("div", { class: "row" }, h("button", { class: "go" }, "Save"), h("button", { type: "button", onclick: () => { editing = ""; draw(); } }, "Cancel"))));
    }
    const shown = menu === id(g, p), i = g.pages.indexOf(p), n = data.groups.indexOf(g);
    const move = (to, at) => change({ do: "move", group: g.name, url: p.url, to: data.groups[to].name, at });
    const el = h("li", { class: `page${p.closed ? " closed" : ""}`, "data-url": p.url },
      h("button", { class: "open", title: p.url, onclick: () => { if (!dragged) open(p); }, onkeydown: (e) => {
        // The same moves as dragging, for the keyboard.
        if (!e.altKey) return;
        const go = { ArrowUp: i > 0 && [n, i - 1], ArrowDown: i < g.pages.length - 1 && [n, i + 1], ArrowLeft: n > 0 && [n - 1], ArrowRight: n < data.groups.length - 1 && [n + 1] }[e.key];
        if (go) { e.preventDefault(); move(...go).then(() => [...list.querySelectorAll(".page")].find((x) => x.dataset.url === p.url)?.querySelector("button").focus()); }
      } }, h("b", {}, p.name), h("small", {}, p.closed ? "After studying" : p.open ? `${p.host}, open now` : p.host)),
      h("button", { class: "more", "aria-label": `Change ${p.name}`, "aria-expanded": String(shown), onclick: () => { menu = shown ? "" : id(g, p); draw(); } }, "⋯"),
      shown && h("div", { class: "menu" }, h("button", { onclick: () => { editing = id(g, p); menu = ""; draw(); list.querySelector(".edit input").select(); } }, "Rename"),
        ...data.groups.filter((x) => x !== g).map((x) => h("button", { onclick: () => change({ do: "move", group: g.name, url: p.url, to: x.name }) }, `Move to ${x.name}`)),
        h("button", { onclick: () => change({ do: "remove", group: g.name, url: p.url }, `${p.name} is off the page.`) }, "Remove")));
    el.querySelector(".open").addEventListener("pointerdown", (e) => grab(e, g, p, el));
    return el;
  }
  function groupBox(g, n) {
    const key = id(g), shown = menu === key;
    const head = editing === key
      ? h("form", { class: "name", onsubmit: (e) => { e.preventDefault(); change({ do: "rename-group", group: g.name, name: e.target[0].value }); }, onkeydown: (e) => { if (e.key === "Escape") { editing = ""; draw(); } } }, h("input", { value: g.name, "aria-label": "Name of the group" }), h("button", { class: "plain" }, "Save"))
      : h("header", {}, h("h2", {}, g.name), h("button", { class: "more", "aria-label": `Change the group ${g.name}`, "aria-expanded": String(shown), onclick: () => { menu = shown ? "" : key; draw(); } }, "⋯"));
    return h("section", { "data-group": g.name }, head,
      shown && h("div", { class: "menu" }, h("button", { onclick: () => { editing = key; menu = ""; draw(); list.querySelector(".name input").select(); } }, "Rename"),
        g.pages.length > 1 && h("button", { onclick: () => change({ do: "sort", group: g.name }, `${g.name} is sorted by name.`) }, "Sort A to Z"),
        n > 0 && h("button", { onclick: () => change({ do: "move-group", group: g.name, at: n - 1 }) }, "Move earlier"), n < data.groups.length - 1 && h("button", { onclick: () => change({ do: "move-group", group: g.name, at: n + 1 }) }, "Move later"),
        h("button", { onclick: () => change({ do: "remove-group", group: g.name }, `${g.name} is gone${g.pages.length ? `, with ${g.pages.length === 1 ? "its page" : `its ${g.pages.length} pages`}` : ""}.`) }, "Remove")),
      isStudy(g.name) && h("p", {}, "These stay open while you study."),
      h("ul", {}, g.pages.map((p) => pageRow(g, p))), !g.pages.length && h("p", { class: "none" }, "Drag a page here."));
  }

  // ---- dragging ----
  let dragged = false;
  function grab(e, g, p, el) {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const from = { x: e.clientX, y: e.clientY }; let line = null, spot = null;
    dragged = false;
    const go = (m) => {
      if (!dragging && Math.hypot(m.clientX - from.x, m.clientY - from.y) < 6) return;
      if (!dragging) { dragging = p; dragged = true; el.classList.add("lifted"); line = h("li", { class: "line" }); document.body.classList.add("dragging"); }
      el.style.translate = `${m.clientX - from.x}px ${m.clientY - from.y}px`;
      const box = document.elementsFromPoint(m.clientX, m.clientY).map((x) => x.closest("section[data-group]")).find(Boolean);
      if (!box) { line.remove(); spot = null; return; }
      const rows = [...box.querySelectorAll(".page")].filter((x) => x !== el), at = rows.findIndex((x) => { const r = x.getBoundingClientRect(); return m.clientY < r.top + r.height / 2; });
      spot = { to: box.dataset.group, at: at < 0 ? rows.length : at };
      const ul = box.querySelector("ul"); if (at < 0) ul.append(line); else rows[at].before(line);
    };
    const end = (drop) => () => {
      removeEventListener("pointermove", go); removeEventListener("pointerup", up); removeEventListener("pointercancel", off); removeEventListener("keydown", key);
      if (!dragging) return;
      dragging = null; line.remove(); document.body.classList.remove("dragging"); el.classList.remove("lifted"); el.style.translate = "";
      setTimeout(() => { dragged = false; });
      if (drop && spot) change({ do: "move", group: g.name, url: p.url, ...spot });
    };
    const up = end(true), off = end(false), key = (k) => { if (k.key === "Escape") off(); };
    addEventListener("pointermove", go); addEventListener("pointerup", up); addEventListener("pointercancel", off); addEventListener("keydown", key);
  }

  function draw() {
    if (!data) return;
    const was = into.value; into.replaceChildren(...data.groups.map((g) => h("option", { value: g.name }, g.name))); into.hidden = data.groups.length < 2; if (data.groups.some((g) => g.name === was)) into.value = was;
    tabs.hidden = !data.tabs.length; tabs.textContent = picking ? "Hide open tabs" : "Add from open tabs"; if (!data.tabs.length) picking = false;
    tray.replaceChildren(...(picking ? [h("ul", {}, data.tabs.map((t) => h("li", {}, h("span", {}, h("b", {}, t.title || t.host), h("small", {}, t.host)), h("button", { class: "plain", "aria-label": `Add ${t.title || t.host}`, onclick: () => change({ do: "add", url: t.url, name: t.title, group: into.value || "Everyday" }) }, "Add"))))] : []));
    const group = h("form", { class: "new", onsubmit: (e) => { e.preventDefault(); const i = e.target[0]; const name = i.value; if (!name.trim()) return; i.value = ""; change({ do: "group", name }).then((ok) => { const n = list.querySelector(".new input"); if (!ok) n.value = name; n.focus(); }); } }, h("input", { placeholder: "New group", "aria-label": "Name of a new group", autocomplete: "off" }), h("button", { class: "plain" }, "Add group"));
    const typed = document.activeElement?.closest?.(".new") ? list.querySelector(".new input")?.value : null;
    list.replaceChildren(...(data.groups.length ? [...data.groups.map(groupBox), group] : [h("p", { class: "empty" }, "Nothing here yet. Add the first page above, and give it any name you like.")]));
    if (typed !== null && data.groups.length) { const i = list.querySelector(".new input"); i.value = typed; i.focus(); }
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menu) { menu = ""; draw(); } });
  document.addEventListener("pointerdown", (e) => { if (menu && !e.target.closest(".menu, .more")) { menu = ""; draw(); } });
  addEventListener("focus", load);
  setInterval(() => { if (document.visibilityState === "visible" && !menu && !list.contains(document.activeElement)) load(); }, 5000);
  load().then(() => { if (!data?.groups.length) address.focus(); });
}
