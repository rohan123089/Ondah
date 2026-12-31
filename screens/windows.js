// All windows: one shelf for each space. Typing turns it into a list beside one large preview.
import { ease, h } from "./tools.js";
import { byGroup } from "./page-windows.js";
import { fits } from "./find.js";

export function allWindows(root, place) {
  let shelves = [], pages = [], studying = false, chosen = "", query = "";
  const input = h("input", { placeholder: "Type to find a window", "aria-label": "Find a window", autocomplete: "off", spellcheck: "false" });
  const note = h("span", { "aria-live": "polite" });
  const body = h("div", { class: "body" });
  root.replaceChildren(h("main", { class: "all" }, h("header", {}, input, note, h("button", { class: "quiet", onclick: () => place.hide() }, "Close")), body));

  const seen = () => byGroup(studying ? shelves.filter((s) => s.study) : shelves, pages);
  const every = () => seen().flatMap((s) => s.windows.map((w) => ({ ...w, space: s.name })));
  const hits = () => {
    const q = query.trim().toLowerCase();
    return every().map((w) => [fits(`${w.title} ${w.app} ${w.space}`, q), w]).filter(([s]) => s).sort((a, b) => b[0] - a[0]).map(([, w]) => w);
  };
  const open = (w) => { place.hide(); place.toWindow(w.id); };
  const face = (w) => h("div", { class: "face", style: `aspect-ratio:${w.shape}` }, h("i", {}), w.picture ? h("img", { src: w.picture, alt: "" }) : h("p", {}, w.app));

  function card(w) {
    // The same name before and after, so a card glides to its new place.
    const el = h("button", { class: "card", "aria-label": `Open ${w.title}`, style: `view-transition-name:w${w.id.replace(/\W/g, "")}`, onclick: () => open(w), "data-id": w.id }, face(w));
    return h("li", { style: `--shape:${w.shape}` }, el, h("div", { class: "cap" }, h("span", { title: w.title }, w.title), h("button", { "aria-label": `Close ${w.title}`, title: "Close this window", onclick: () => { place.close(w.id); } }, "×")));
  }

  function draw() {
    const all = every();
    const aside = shelves.reduce((n, s) => n + s.windows.length, 0) - all.length;
    note.textContent = aside ? `${aside} set aside until you are done` : query && !hits().length ? "Nothing open by that name" : "";
    if (query.trim() && all.length) {
      const found = hits();
      const top = found.find((w) => w.id === chosen) ?? found[0];
      chosen = top?.id ?? "";
      return body.replaceChildren(h("div", { class: "typed" },
        h("ul", { role: "listbox" }, found.map((w) => h("li", { role: "option", "aria-selected": String(w === top), onpointerenter: () => look(w), onclick: () => open(w) }, h("span", {}, w.title), h("small", {}, w.space)))),
        top ? h("button", { class: "large", "aria-label": `Open ${top.title}`, style: `view-transition-name:w${top.id.replace(/\W/g, "")}`, onclick: () => open(top) }, face(top)) : ""));
    }
    chosen = "";
    const list = seen();
    body.replaceChildren(...(all.length || list.length > 1 ? list.map((s) => h("section", { class: `shelf${s.active ? " here" : ""}`, style: `--n:${Math.max(list.length, 2)}` },
      h("h2", {}, h("button", { onclick: () => { place.hide(); if (s.group) place.toPages().catch(console.error); else place.toSpace(s.id); } }, s.name)), s.windows.length ? h("ul", {}, s.windows.map(card)) : h("p", { class: "none" }, "Nothing open here.")))
      : [h("p", { class: "none big" }, "Nothing is open.")]));
  }
  function look(w) { if (w.id !== chosen) { chosen = w.id; draw(); } }

  input.addEventListener("input", () => { const was = Boolean(query.trim()); query = input.value; chosen = ""; if (was !== Boolean(query.trim())) ease(draw); else draw(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { if (query) { input.value = query = ""; ease(draw); input.focus(); } else place.hide(); return; }
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (query.trim()) {
      const found = hits(), i = found.findIndex((w) => w.id === chosen);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (found.length) { chosen = found[(i + step + found.length) % found.length].id; draw(); } }
      if (e.key === "Enter" && !e.isComposing && document.activeElement === input && found[i]) { e.preventDefault(); open(found[i]); }
    } else if (step) {
      const cards = [...body.querySelectorAll(".card")], i = cards.indexOf(document.activeElement);
      e.preventDefault();
      cards.at(i < 0 ? (step > 0 ? 0 : -1) : (i + step) % cards.length)?.focus();
    }
  });
  return {
    async start() { input.value = query = ""; ({ shelves, studying, pages = [] } = await place.shelves()); draw(); input.focus(); },
    /** Something opened, closed or changed while this is showing. */
    async fresh() { ({ shelves, studying, pages = [] } = await place.shelves()); if (!root.contains(document.activeElement) || document.activeElement === input) draw(); else ease(draw); },
  };
}
