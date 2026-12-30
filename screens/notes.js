// Sticky notes: up to three tabs at the top of the screen, and nothing there while you have none. They are cards in Keep.
import { ask, h } from "./tools.js";

export function stickyNotes(root, place) {
  let pins = [], open = "", problem = "", shown = "", line = "", sent = 0;
  const isNew = () => open === "new";

  async function send(body) {
    const mine = ++sent;
    try { const got = await ask("POST", "/pins", body); if (mine === sent) pins = got.pins; problem = ""; return true; }
    catch (e) { problem = e.message; return false; }
    finally { draw(true); }
  }
  async function load() {
    try { ({ pins } = await ask("GET", "/pins")); if (open && !isNew() && !pins.some((p) => p.rel === open)) open = ""; draw(); } catch { /* keeps showing what it had */ }
  }
  function turn(what) {
    open = open === what ? "" : what;
    problem = line = "";
    // Only a card that is open may be typed in, so the tabs never take the keyboard from your app.
    place.typing(Boolean(open));
    draw(true);
    root.querySelector(".note input, .note textarea")?.focus();
  }

  function draw(force) {
    const view = JSON.stringify([pins, open, problem]);
    if (!force && (view === shown || open)) return;
    shown = view;
    const card = pins.find((p) => p.rel === open);
    // What you are typing stays while the note around it changes.
    const at = document.activeElement?.closest?.(".more") ? document.activeElement.selectionStart : -1;
    root.replaceChildren(
      h("nav", { class: "tabs", "aria-label": "Sticky notes" },
        pins.map((p) => { const left = p.lines.filter((l) => l.done === false).length; return h("button", { class: `tab ${p.color}`, "aria-expanded": String(open === p.rel), onclick: () => turn(p.rel) }, h("span", {}, p.title), left > 0 && h("small", {}, String(left))); }),
        (pins.length > 0 || place.alone) && pins.length < 3 && h("button", { class: "tab new", "aria-label": "New sticky note", "aria-expanded": String(isNew()), onclick: () => turn("new") }, "+")),
      ...(card ? [note(card)] : isNew() ? [fresh()] : []));
    if (at >= 0) { const m = root.querySelector(".more"); m?.focus(); m?.setSelectionRange(at, at); }
    place.fit();
    if (pins.length || open || place.alone) place.show(); else place.hide();
  }

  function note(p) {
    const more = h("input", { class: "more", value: line, oninput: () => { line = more.value; }, placeholder: "Add a line", "aria-label": "Add a line", autocomplete: "off" });
    return h("section", { class: `note ${p.color}`, "aria-label": p.title }, h("h2", {}, p.title),
      h("ul", {}, p.lines.map((l) => h("li", {}, l.done === undefined ? h("p", {}, l.text)
        : h("button", { role: "checkbox", "aria-checked": String(l.done), onclick: () => send({ do: "tick", rel: p.rel, words: l.text, done: !l.done }) }, h("i", {}), h("span", {}, l.text))))),
      h("form", { onsubmit: async (e) => { e.preventDefault(); const words = more.value; if (!words.trim()) return; line = more.value = ""; if (!(await send({ do: "add", rel: p.rel, words })) && !line) { line = words; draw(true); } root.querySelector(".more")?.focus(); } }, more),
      problem && h("p", { class: "wrong", role: "status" }, problem),
      h("div", { class: "ends" }, h("button", { onclick: async () => { if (await send({ do: "unpin", rel: p.rel })) { open = ""; place.typing(false); draw(true); } } }, "Unpin"), h("button", { onclick: () => turn(p.rel) }, "Fold up")));
  }

  function fresh() {
    const words = h("textarea", { rows: 2, placeholder: "Write it here. More lines make a list.", "aria-label": "New sticky note" });
    const known = h("div", { class: "known" });
    let asked = 0;
    async function pinned(body) { if (await send(body)) { open = ""; place.typing(false); draw(true); } else { const w = words.value; const t = root.querySelector(".note textarea"); if (t) t.value = w; } }
    words.addEventListener("input", async () => {
      place.fit();
      const n = ++asked;
      const found = words.value.includes("\n") ? [] : (await ask("GET", `/pins/find?q=${encodeURIComponent(words.value)}`).catch(() => ({ notes: [] }))).notes;
      if (n !== asked) return;
      known.replaceChildren(...found.map((f) => h("button", { type: "button", onclick: () => pinned({ do: "pin", rel: f.rel }) }, `Pin “${f.name}”`)));
      place.fit();
    });
    const go = () => { if (words.value.trim()) pinned({ do: "new", words: words.value }); };
    words.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); } });
    return h("form", { class: "note butter", onsubmit: (e) => { e.preventDefault(); go(); } }, h("h2", {}, "New sticky note"), words, known,
      problem && h("p", { class: "wrong", role: "status" }, problem),
      h("div", { class: "ends" }, h("button", { type: "button", onclick: () => turn("new") }, "Cancel"), h("button", { type: "submit" }, "Pin to the top")));
  }

  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && open) turn(open); });
  setInterval(() => { if (document.visibilityState === "visible") load(); }, 30_000);
  draw(true);
  load();
  /** Asked for from Find. */
  return { load, ask() { if (!open && pins.length < 3) turn("new"); } };
}
