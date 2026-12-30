// The Memo box, the same on Home and in the pop-up. Type, press Enter, and it is sorted the way the phone does it.
import { ask, h, kept, newId, Off } from "./tools.js";

const PLACES = ["To-do", "Calendar", "To read", "Keep"];
const SAID = { "To-do": "Added to To-do", Calendar: "Opened in your calendar to save there", "To read": "Added to To read", Keep: "Kept", Claude: "Given to Claude" };

/** Memos typed while the helper was off. They are sent, in order, as soon as it is back. */
let sending = null;
export function sendWaiting(told = () => {}) {
  return (sending ??= (async () => {
    let done = 0;
    for (let all = kept.get("waiting", []); all.length; all = kept.get("waiting", [])) {
      try { await ask("POST", "/memo", { ...all[0], late: true }); }
      catch (e) { if (e instanceof Off || e.status === 503 || e.status === 401 || e.status >= 500) break; }
      kept.set("waiting", kept.get("waiting", []).filter((m) => m.id !== all[0].id));
      done++;
    }
    if (done) told(done);
    return done;
  })().finally(() => { sending = null; }));
}

/**
 * [onSaved] is called when something reached the notes, [onEmpty] when there is nothing left to do here.
 * Returns the element, and ways to start and to put away.
 */
export function memoBox({ hint = "What's on your mind?", onSaved = () => {}, onEmpty = () => {}, onSize = () => {} } = {}) {
  let id = newId();
  let parts = [], ready = [];
  let timer = 0;
  const said = h("p", { class: "said", role: "status", hidden: true });
  const words = h("textarea", { id: "ondah-memo", rows: 1, placeholder: hint, autocomplete: "off", spellcheck: "true" });
  const send = h("button", { type: "submit", class: "plain" }, "Send");
  const line = h("form", { class: "memo-line" }, h("label", { for: "ondah-memo" }, "Memo"), words, send);
  const check = h("form", { class: "memo-check", hidden: true });
  const el = h("div", { class: "memo" }, check, line, said);

  const grow = () => { words.style.height = "44px"; words.style.height = `${Math.min(words.scrollHeight, 200)}px`; onSize(); };
  function say(text, action, act) {
    clearTimeout(timer);
    said.replaceChildren(text, ...(action ? [h("button", { type: "button", onclick: act }, action)] : []));
    said.hidden = !text;
    onSize();
    if (text) timer = setTimeout(() => { said.hidden = true; onSize(); onEmpty(); }, action ? 6000 : 4000);
  }
  function busy(on) { for (const b of el.querySelectorAll("button")) b.disabled = on; words.readOnly = on; }
  function fresh() { id = newId(); parts = []; words.value = ""; kept.set("draft", ""); check.hidden = true; line.hidden = false; grow(); }

  async function go(body) {
    busy(true);
    try {
      const answer = await ask("POST", "/memo", { id, ...body });
      if (answer.check) { parts = answer.check; ready = answer.ready ?? []; return showCheck(); }
      const { filed } = answer;
      fresh();
      onSaved();
      const events = filed.filter((f) => f.event);
      for (const f of events) window.open(f.event, "_blank", "noopener");
      const problem = filed.find((f) => f.problem)?.problem;
      const cards = filed.map((f) => f.card);
      const first = filed[0];
      const what = problem ?? (filed.length > 1 ? `${filed.length} things sorted` : !first.to ? "Waiting in your Inbox" : first.note ? `Added to ${first.note}` : SAID[first.to] ?? "Saved");
      say(what, "Undo", async () => {
        try { await ask("POST", "/memo/undo", { cards }); say("Taken back"); onSaved(); } catch (e) { say(e.message); }
      });
    } catch (e) {
      if (!(e instanceof Off)) return say(e.message);
      // Only cleared once it is safely stored here.
      if (!kept.set("waiting", [...kept.get("waiting", []), { id, ...body }])) return say("Your notes can't be reached, so your words stay here.");
      fresh();
      say("Waiting to save. It goes through by itself.");
    } finally { busy(false); }
  }

  function showCheck() {
    line.hidden = true;
    said.hidden = true;
    check.hidden = false;
    const rows = parts.map((p, i) => {
      const places = [...PLACES, ...ready];
      const own = !places.includes(p.place);
      const pick = (place) => h("button", { type: "button", "aria-pressed": String(p.place === place && !p.into && !p.unsure), onclick: () => { parts[i] = { ...p, place, into: null, unsure: false, named: true }; showCheck(); } }, place);
      const note = p.into ? `Goes in ${p.into.name}.` : own ? `${p.place} isn't set up on this laptop yet, so this waits in your Inbox.` : p.unsure ? "Not sure about this one. Pick a place, or it waits in your Inbox." : p.place === "Claude" ? "Claude reads your notes and writes an answer. It shows on Home." : p.place === "Calendar" ? "Opens your calendar with this filled in." : "";
      return h("li", { class: "part" },
        h("textarea", { rows: 1, "aria-label": `Part ${i + 1}`, value: p.text, oninput: (e) => { p.text = e.target.value; onSize(); } }),
        h("div", { class: "places" }, places.map(pick), parts.length > 1 && h("button", { type: "button", class: "out", onclick: () => { parts.splice(i, 1); showCheck(); } }, "Leave out")),
        note && h("small", {}, note));
    });
    check.replaceChildren(h("h2", {}, parts.length > 1 ? "Is this right?" : "Where does this go?"), h("ul", {}, rows),
      h("div", { class: "row" }, h("button", { type: "submit", class: "go" }, "Send"), h("button", { type: "button", class: "quiet", onclick: back }, "Back to typing")));
    onSize();
    check.querySelector(".go").focus();
  }
  function back() { check.hidden = true; line.hidden = false; onSize(); words.focus(); }

  words.addEventListener("input", () => { kept.set("draft", words.value); grow(); });
  words.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); line.requestSubmit(); } });
  line.addEventListener("submit", (e) => { e.preventDefault(); if (words.value.trim() && !send.disabled) go({ text: words.value.trim() }); });
  check.addEventListener("submit", (e) => { e.preventDefault(); const left = parts.filter((p) => p.text.trim()); if (left.length) go({ parts: left }); else { fresh(); onEmpty(); } });

  words.value = kept.get("draft", "");
  const tell = (n) => { say(n === 1 ? "Your waiting memo is saved" : `${n} waiting memos are saved`); onSaved(); };
  setInterval(() => { if (kept.get("waiting", []).length) sendWaiting(tell); }, 15_000);
  if (kept.get("waiting", []).length) sendWaiting(tell);
  return { el, fill(text) { if (check.hidden) { words.value = text; kept.set("draft", text); } }, start() { grow(); if (check.hidden) words.focus(); }, back, get checking() { return !check.hidden; } };
}
