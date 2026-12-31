// The first start: a few questions, one at a time. Each can be skipped, and all of it can be changed later on Home.
import { h, kept } from "./tools.js";

const WORDS = [["exam", "Exams"], ["deadline", "Deadlines"], ["due", "Things that are due"]];
export const MINUTES = [25, 50, 60, 90];

/** [get] gives the settings, [set] saves some, [look] switches light and dark, [done] ends it. */
export function welcome({ get, set, look, redraw, done }) {
  let at = Math.min(kept.get("welcome", 0), 5), wrong = "", busy = false;
  const go = (n) => { at = n; wrong = ""; kept.set("welcome", n); redraw(); };
  /** Saves and moves on, or says what is wrong and stays. */
  async function put(want, then) {
    if (busy) return;
    busy = true;
    try { await set(want); wrong = ""; } catch (e) { wrong = e.message; } finally { busy = false; }
    if (wrong || !then) redraw(); else then();
  }
  const pick = (on, label, act) => h("button", { type: "button", class: "pick", "aria-pressed": String(on), onclick: act }, label);
  const line = (props) => h("input", { autocomplete: "off", spellcheck: "false", ...props });

  const steps = [
    () => {
      const name = line({ value: get().name, "aria-label": "Your name", placeholder: "Your first name", maxlength: 60 });
      return { title: "What should Ondah call you?", body: [name], next: () => put({ name: name.value }, () => go(at + 1)) };
    },
    () => {
      const { examWord: word, studyMinutes: minutes } = get(), other = line({ type: "number", min: 5, max: 180, value: MINUTES.includes(minutes) ? "" : minutes, "aria-label": "Another number of minutes", placeholder: "Other" }), own = line({ value: WORDS.some(([w]) => w === word) ? "" : word, "aria-label": "Another word", placeholder: "Another word" });
      return { title: "What are you working toward?", note: "Ondah counts the days to the next one in your calendar.",
        body: [h("div", { class: "picks" }, WORDS.map(([w, label]) => pick(w === word, label, () => put({ examWord: w }))), own),
          h("p", { class: "note" }, "How long do you like to work before a break?"), h("div", { class: "picks" }, MINUTES.map((n) => pick(n === minutes, `${n} minutes`, () => put({ studyMinutes: n }))), other)],
        next: () => put({ ...(own.value.trim() ? { examWord: own.value } : {}), ...(other.value ? { studyMinutes: other.value } : {}) }, () => go(at + 1)) };
    },
    () => {
      const all = get().sites, url = line({ "aria-label": "Address of a site", placeholder: all.length ? "Another one" : "canvas.edu" });
      const add = (then) => put({ sites: [...all, { url: url.value }] }, then);
      return { title: "Which sites do you open every day?", note: "They get a button on Home. Mark the ones that should stay open while you study.",
        body: [all.length > 0 && h("ul", { class: "mine" }, all.map((s, i) => h("li", {}, h("span", {}, s.name), pick(Boolean(s.study), "Study", () => put({ sites: all.map((x, n) => (n === i ? { ...x, study: !x.study } : x)) })), h("button", { type: "button", class: "quiet", "aria-label": `Remove ${s.name}`, onclick: () => put({ sites: all.filter((_, n) => n !== i) }) }, "×")))),
          h("div", { class: "row" }, url, h("button", { type: "button", class: "plain", onclick: () => url.value.trim() && add() }, "Add"))],
        // Enter adds the one you typed, and with an empty line it goes on.
        next: () => (url.value.trim() ? add() : go(at + 1)) };
    },
    () => {
      const { calendars } = get(), link = line({ type: "password", "aria-label": "Private calendar link", placeholder: "Paste its private link" });
      return { title: "Where is your calendar?", note: "In Google Calendar: Settings, pick a calendar, then “Secret address in iCal format”. The link stays on this laptop, and Ondah only reads from it.",
        body: [calendars.length > 0 && h("p", { class: "have" }, `Connected: ${calendars.map((c) => c.from).join(", ")}`), link], next: () => (link.value.trim() ? put({ addCalendar: link.value }, () => go(at + 1)) : go(at + 1)) };
    },
    () => {
      const dark = matchMedia("(prefers-color-scheme: dark)").matches;
      const paper = (name, on, d) => h("button", { type: "button", class: `paper ${name.toLowerCase()}`, "aria-pressed": String(on), onclick: async () => { try { await look(d); wrong = ""; } catch (e) { wrong = e.message; } setTimeout(redraw, 700); } }, h("i", {}), h("i", {}), h("span", {}, name));
      return { title: "Light or dark?", note: "This is Windows' own setting, so your other apps follow it too.", body: [h("div", { class: "papers" }, paper("Light", !dark, false), paper("Dark", dark, true))], next: () => go(at + 1) };
    },
    () => ({ title: get().name ? `Ready, ${get().name}.` : "Ready.", last: true,
      body: [h("ul", { class: "keys" }, [["Alt Space", "Find or open anything"], ["Ctrl Alt Space", "Write down a thought"], ["Ctrl Win W", "See every window"], ["Bottom edge", "Your apps"], ["Bottom right corner", "Wi-Fi, sound, battery and messages"], ["On the desktop", "“Back to normal Windows”, any time"]].map(([k, what]) => h("li", {}, h("b", {}, k), h("span", {}, what))))],
      next: () => { kept.set("welcome", 0); put({ welcomed: true }, done); } }),
  ];

  return {
    again() { at = 0; wrong = ""; kept.set("welcome", 0); },
    get key() { return `${at}|${wrong}`; },
    parts() {
      const s = steps[at](), form = h("form", { class: "welcome", onsubmit: (e) => { e.preventDefault(); s.next(); } },
        s.note && h("p", { class: "note" }, s.note), s.body, h("p", { class: "wrong", role: "status" }, wrong),
        h("div", { class: "acts" }, h("button", { class: "go" }, s.last ? "Open Home" : "Next"), at > 0 && h("button", { type: "button", onclick: () => go(at - 1) }, "Back"),
          !s.last && h("button", { type: "button", class: "quiet", onclick: () => go(at + 1) }, "Skip"), !s.last && h("button", { type: "button", class: "quiet", onclick: () => go(5) }, "Skip all")));
      return [h("p", { class: "hello" }, s.last ? "That's all" : `Welcome to Ondah. ${at + 1} of 5`), h("h1", { class: "long" }, s.title), form];
    },
  };
}
