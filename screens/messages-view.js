// The drop's list of messages.
import { h, kept } from "./tools.js";
import { inShort, organize, said, SECTIONS, snoozes } from "./messages.js";

export function messages({ open, clear, back, all }) {
  let list = [], rows = [], sorting = kept.get("senders", {}), unfolded = new Set(), picked = "", later = false, problem = "", shown = "";
  const root = h("div", { class: "mail" });
  const when = (at) => { const d = new Date(at), days = (new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000;
    return !at ? "" : days <= 0 ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : days < 6.5 ? d.toLocaleDateString("en-US", { weekday: "short" }) : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
  const say = (who, what, until) => { sorting = said(sorting, who, what, until); kept.set("senders", sorting); picked = ""; later = false; draw(); };
  const doing = async (act) => { problem = ""; const ok = await act(); if (!ok) { problem = "That didn't work. Open the app itself."; draw(); } };

  function row(r) {
    const on = picked === r.key;
    return h("li", { class: on ? "on" : null },
      h("button", { class: "who", "aria-expanded": String(on), onclick: () => { picked = on ? "" : r.key; later = false; draw(); root.querySelector(".on")?.scrollIntoView({ block: "nearest" }); } },
        h("b", {}, r.who), h("time", {}, when(r.at)), r.reason && h("em", {}, r.reason), r.last && h("span", {}, r.last)),
      on && h("div", { class: "acts" }, h("small", {}, r.items.length > 1 ? `${r.items.length} from ${r.apps}` : r.apps),
        later ? snoozes().map(([label, until]) => h("button", { onclick: () => say(r.who, "later", until) }, label)) : [
          h("button", { class: "go", onclick: () => doing(() => open(r.items.at(-1).n)) }, "Open"),
          r.section === "later" ? h("button", { onclick: () => say(r.who, "later") }, "Bring back") : h("button", { onclick: () => { later = true; draw(); root.querySelector(".on")?.scrollIntoView({ block: "nearest" }); } }, "Later"),
          h("button", { "aria-pressed": String(r.important), onclick: () => say(r.who, "important") }, "Important"),
          h("button", { "aria-pressed": String(r.quiet), onclick: () => say(r.who, "quiet") }, "Quiet"),
          h("button", { onclick: () => doing(() => clear(r.items.map((i) => i.id))) }, "Clear")]));
  }
  function draw(force = true) {
    rows = organize(list, sorting);
    const look = JSON.stringify(rows.map((r) => [r.key, r.section, r.at, r.last, r.items.length, when(r.at)]));
    if (!force && look === shown) return;
    shown = look;
    const top = root.querySelector(".list")?.scrollTop ?? 0, had = document.activeElement?.closest?.(".mail") && [...root.querySelectorAll("button")].indexOf(document.activeElement);
    const body = h("div", { class: "list" }, problem && h("p", { class: "bad", role: "status" }, problem), !rows.length && h("p", { class: "none" }, "Nothing waiting."),
      SECTIONS.map(([id, name, folds]) => {
        const here = rows.filter((r) => r.section === id), out = !folds || unfolded.has(id);
        return here.length > 0 && h("section", {},
          folds ? h("div", { class: "fold" }, h("button", { "aria-expanded": String(out), onclick: () => { out ? unfolded.delete(id) : unfolded.add(id); draw(); } }, h("b", {}, name), h("span", {}, here.length)),
            out && id !== "later" && h("button", { onclick: () => doing(() => clear(here.flatMap((r) => r.items.map((i) => i.id)))) }, "Clear all")) : h("h2", {}, name),
          out && h("ul", {}, here.map(row)));
      }));
    root.replaceChildren(h("header", {}, h("button", { onclick: back }, "Back"), h("button", { onclick: all }, "As Windows shows them")), body);
    body.scrollTop = top;
    if (had >= 0 && had !== false) root.querySelectorAll("button")[Math.min(had, root.querySelectorAll("button").length - 1)]?.focus();
  }
  draw();
  return { root, set(next) { list = next; draw(false); }, fresh() { picked = ""; problem = ""; later = false; unfolded = new Set(); draw(); }, again: () => draw(false), short: (studying) => inShort(rows, studying) };
}
