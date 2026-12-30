// The Inbox: what still needs a place, and where the rest went. The same cards as on the phone, so both always show the same.
import { ask, ease, h } from "./tools.js";

const PLACES = ["To-do", "Keep", "To read", "Calendar"];
const DID = { "To-do": "Added to To-do", Keep: "Kept", "To read": "Added to To read", Calendar: "Opened in your calendar to save there", Claude: "Given to Claude", Inbox: "Back in your Inbox", Away: "Deleted" };

/** [show] opens the side sheet, [changed] is told after every change. */
export async function inboxSheet({ show, head, panel, changed, failed }) {
  let box;
  try { box = await ask("GET", "/inbox"); } catch (e) { return failed(e.message); }
  const drafts = new Map(); // Words you are putting right, by card.
  let keeping = "", chosen = [], held = "", place = "", undo = "", busy = false;
  const did = h("p", { class: "did", role: "status" });
  const body = h("div");

  const say = (words) => did.replaceChildren(h("span", {}, words), undo ? h("button", { onclick: () => act({ undo }) }, "Undo") : "");
  async function act(body_) {
    if (busy) return;
    busy = true;
    // The words of the card being sent go along, if you changed them.
    const words = drafts.get(body_.card);
    try {
      const next = await ask("POST", "/inbox", { ...body_, ...(words ? { words } : {}) });
      box = next;
      undo = next.undo ?? "";
      drafts.delete(body_.card);
      if (next.event) window.open(next.event, "_blank", "noopener");
      const note = body_.into && next.notes.find((n) => n.rel === body_.into)?.name;
      say(body_.undo ? "Undone" : next.left ? `Deleted here. It stays in ${next.left}, because it was finished or changed since.` : note ? `Added to ${note}` : DID[body_.place]);
      keeping = held = "";
      changed();
    } catch (e) { undo = ""; say(e.message); }
    busy = false;
    ease(draw);
  }
  const send = (card, where, more = {}) => act({ card: card.rel, place: where, ...more });

  /** The buttons for where a card can go. */
  function where(card) {
    const places = [...PLACES, ...box.ready].filter((p) => p !== card.to || p === "Keep");
    return h("div", { class: "where" },
      places.map((p) => (p === "Keep"
        ? h("button", { class: "plain", "aria-expanded": String(keeping === card.rel), onclick: () => { keeping = keeping === card.rel ? "" : card.rel; chosen = []; draw(); panel.querySelector(".pick input")?.focus(); } }, "Keep")
        : h("button", { class: "plain", onclick: () => send(card, p) }, p))),
      card.to && h("button", { class: "plain", onclick: () => send(card, "Inbox") }, "Back to New"),
      h("button", { class: "quiet", onclick: () => send(card, "Away") }, "Delete"));
  }
  /** A new note with labels that fit, or the end of one you have. */
  function pick(card) {
    const found = h("div");
    const search = h("input", { class: "field", placeholder: "Find a note to add it to", "aria-label": "Find a note to add it to", autocomplete: "off", oninput: fill });
    function fill() {
      const q = search.value.trim().toLowerCase();
      const hits = q ? box.notes.filter((n) => n.name.toLowerCase().includes(q)).sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q))).slice(0, 5) : [];
      found.replaceChildren(...hits.map((n) => h("button", { onclick: () => send(card, "Keep", { into: n.rel }) }, n.name)), ...(q && !hits.length ? [h("p", { class: "off" }, "No note by that name.")] : []));
    }
    const label = (l) => { const b = h("button", { class: "plain", "aria-pressed": "false", onclick: () => { chosen = chosen.includes(l) ? chosen.filter((x) => x !== l) : [...chosen, l]; b.setAttribute("aria-pressed", String(chosen.includes(l))); } }, l); return b; };
    return h("div", { class: "pick" }, search, found, card.to !== "Keep" || card.into
      ? h("div", { class: "row" }, h("button", { class: "go", onclick: () => send(card, "Keep", { labels: chosen }) }, "New note"), (card.labels ?? []).map(label)) : "");
  }

  function draw() {
    const at = panel.scrollTop;
    const fresh = box.cards.map((c) => h("div", { class: "card" },
      h("textarea", { rows: 1, "aria-label": "Words, change them here", value: drafts.get(c.rel) ?? c.words, oninput: (e) => drafts.set(c.rel, e.target.value) }), where(c), keeping === c.rel && pick(c)));
    const groups = [...new Set([...PLACES, ...box.sorted.map((c) => c.to)])].map((p) => [p, box.sorted.filter((c) => c.to === p)]).filter(([, all]) => all.length);
    body.replaceChildren(
      h("section", {}, fresh.length ? fresh : h("p", {}, "Nothing new. Memos that aren't clear wait here.")),
      groups.length ? h("section", { class: "sorted" }, h("h3", {}, "Sorted this week"), groups.flatMap(([p, all]) => [
        h("button", { class: "went all", "aria-expanded": String(place === p), onclick: () => { place = place === p ? "" : p; held = ""; draw(); } }, h("span", {}, p), h("small", {}, String(all.length))),
        place === p && all.map((c) => [
          h("button", { class: "went", "aria-expanded": String(held === c.rel), onclick: () => { held = held === c.rel ? "" : c.rel; keeping = ""; draw(); } }, h("span", {}, c.words.split("\n")[0] || "A file"), c.tag && h("small", {}, c.tag)),
          held === c.rel && where(c), held === c.rel && keeping === c.rel && pick(c)]),
      ].flat(3))) : "");
    panel.scrollTop = at;
  }
  draw();
  show(head("Inbox"), did, body);
  panel.querySelector("button").focus();
}
