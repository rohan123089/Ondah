// Home: what comes first, today's events, your sites and the Memo line.
import { ask, clockLeft, ease, h, kept, Off } from "./tools.js";
import { leaveButton } from "./leave.js";
import { inboxSheet } from "./inbox.js";
import { readerSheet } from "./reader.js";
import { memoBox } from "./memo-box.js";
import { MINUTES, welcome } from "./welcome.js";
import { prose } from "./prose.js";

const SLOTS = [["first", "First"], ["then", "Then"], ["later", "Later"]];
const two = (n) => String(n).padStart(2, "0");
const clockOf = (d) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const timeOf = (hhmm) => { const [a, b] = hhmm.split(":"); return clockOf(new Date(2000, 0, 1, a, b)); };
const dayOf = (iso) => { const [y, m, d] = iso.split("-"); return new Date(y, m - 1, d); };
const localDay = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const nextDay = (iso) => { const d = dayOf(iso); d.setDate(d.getDate() + 1); return localDay(d); };

/** [poke] tells another part of Ondah, by name, that something changed. */
export function home(root, { poke = () => {} } = {}) {
  let data = kept.get("today", null);
  if (data && data.today !== localDay(new Date())) data = { ...data, plan: [], events: [], exam: null, today: localDay(new Date()), day: localDay(new Date()) };
  let seen = kept.get("seen", 0);
  let off = Boolean(data);
  let picking = false; // how long to study
  let planning = null; // { day, plan, ideas, lines }
  let studyAt = Date.now(); // when data.study was read, to count down from there
  let shownNow = "", shownDay = "", shownSites = "";

  const now = h("main", { class: "now" });
  const day = h("aside", { class: "day", "aria-label": "Today" });
  const sites = h("nav", { class: "sites", "aria-label": "Your sites" });
  const wait = h("button", { class: "wait inbox", hidden: true, onclick: () => openInbox() });
  const apart = h("button", { class: "quiet apart", hidden: true, onclick: () => openSettings("phone") });
  const jobs = h("button", { class: "wait jobs", hidden: true, onclick: () => openJobs() });
  const reads = h("button", { class: "wait still", onclick: () => readerSheet({ show, head, root, close }) }, "To read");
  const memo = memoBox({ onSaved: () => load() });
  const panel = h("div", { class: "panel", role: "dialog", "aria-modal": "true" });
  const page = h("div", {}, h("div", { class: "home" }, now, day, sites, h("footer", { class: "foot" }, memo.el, apart, jobs, reads, wait)), h("div", { class: "veil", onclick: close }), panel);
  root.replaceChildren(page);

  // ---- getting and saving ----

  async function load() {
    try {
      data = await ask("GET", "/today");
      seen = studyAt = Date.now();
      off = false;
      kept.set("today", data);
      kept.set("seen", seen);
    } catch (e) { off = e.message; }
    draw();
  }
  let saving = false;
  async function save(dayIso, items, was) {
    if (saving) return false;
    saving = true;
    try {
      const { plan } = await ask("PUT", "/today", { day: dayIso, items, was });
      if (dayIso === data.day) data = { ...data, plan };
      return true;
    } catch (e) { note(e.message); if (!(e instanceof Off)) await load(); return false; }
    finally { saving = false; }
  }
  function note(text) { now.querySelector(".off")?.remove(); now.append(h("p", { class: "off", role: "status" }, text)); }

  // ---- the first questions ----

  const isNew = () => Boolean(data?.settings && data.settings.welcomed === false && !off);
  const first = welcome({ get: () => data.settings, look: (dark) => ask("POST", "/look", { dark }),
    set: async (want) => { data = { ...data, settings: (await ask("PUT", "/settings", want)).settings }; kept.set("today", data); },
    redraw: () => { drawNow(true); now.querySelector(".welcome input")?.focus(); }, done: () => { page.querySelector(".home").classList.remove("new"); load(); } });

  // ---- what comes first ----

  const hello = () => { const t = new Date().getHours(); const part = t < 4 ? "evening" : t < 12 ? "morning" : t < 18 ? "afternoon" : "evening"; const name = data?.settings?.name; return `Good ${part}${name ? `, ${name}` : ""}`; };
  const isOpen = (i) => !i.done && !i.skipped;
  const open = () => data.plan.filter(isOpen);
  /** What a line is called: its own name when you gave it one on the phone, or else its turn. */
  const ownName = (i) => (SLOTS.some(([s]) => s === i.slot) ? "" : i.slot);

  function drawNow(force) {
    const view = JSON.stringify([data?.plan, data?.ideas, data?.guess, off, hello(), planning?.day, data?.study?.on, data?.study?.paused, data?.study?.problem, data?.study?.blocking, timeUp(), data?.today, data?.app?.name, isNew() && first.key, data?.settings?.studyMinutes, picking]);
    page.querySelector(".home").classList.toggle("new", isNew());
    // Never redraw under someone's hands.
    if (!force && (view === shownNow || (now.contains(document.activeElement) && document.activeElement.tagName === "INPUT"))) return;
    shownNow = view;
    const parts = isNew() ? first.parts() : [h("p", { class: "hello" }, hello())];
    if (isNew()) { /* nothing else until the questions are done */ }
    else if (!data) parts.push(h("h1", { class: "long" }, off || "One moment"));
    else if (data.study?.on) parts.push(...studying());
    else if (planning) parts.push(...planner());
    else if (!data.plan.length && data.guess && !off) parts.push(...suggested());
    else if (!data.plan.length) { planning = { day: data.day, plan: [], ideas: data.ideas, lines: ["", "", ""], first: true }; parts.push(...planner()); }
    else parts.push(...current());
    if (off && data) parts.push(h("p", { class: "off", role: "status" }, `${off === true ? "Your notes can't be reached right now." : off} This is from ${clockOf(new Date(seen))}. Memos still work and go through later.`));
    const change = () => now.replaceChildren(...parts);
    if (now.childElementCount) ease(change); else change();
  }

  function current() {
    const [first, ...rest] = open();
    const evening = new Date().getHours() >= 20;
    const plan = h("button", { class: "quiet more", onclick: () => startPlanning(evening ? nextDay(data.today) : data.day) }, evening ? "Plan tomorrow" : "Change the plan");
    if (!first) return [h("h1", {}, "That's everything for today."), h("div", { class: "acts" }, h("button", { class: "plain", onclick: () => startPlanning(data.day) }, "Add one more"), evening && h("button", { class: "go", onclick: () => startPlanning(nextDay(data.today)) }, "Plan tomorrow"))];
    const done = h("button", { onclick: () => finish(first) }, "Done");
    // The length sits beside Start, so it can fit the day.
    const minutes = data.settings.studyMinutes, length = h("button", { class: "quiet length", "aria-expanded": String(picking), title: "Change how long", onclick: () => { picking = !picking; drawNow(true); now.querySelector(picking ? ".lengths [aria-pressed=true], .lengths input" : ".length")?.focus(); } }, `${minutes} min`);
    const choose = async (n) => { try { data = { ...data, settings: (await ask("PUT", "/settings", { studyMinutes: n })).settings }; kept.set("today", data); picking = false; drawNow(true); now.querySelector(".length")?.focus(); } catch (e) { note(e.message); } };
    const other = h("input", { type: "number", min: 5, max: 180, "aria-label": "Another number of minutes", placeholder: "Other", value: MINUTES.includes(minutes) ? "" : minutes });
    const lengths = picking && h("form", { class: "lengths", onsubmit: (e) => { e.preventDefault(); if (other.value) choose(other.value); }, onkeydown: (e) => { if (e.key === "Escape") length.click(); } }, MINUTES.map((n) => h("button", { type: "button", class: "pick", "aria-pressed": String(n === minutes), onclick: () => choose(n) }, `${n} min`)), other, h("button", { class: "plain" }, "Set"));
    const start = h("button", { class: "go", onclick: (e) => { e.target.disabled = true; study("start", first.text); } }, "Start");
    return [
      h("h1", { class: first.text.length > 46 ? "long" : "" }, first.text),
      h("div", { class: "acts" }, start, length, done,
        rest.length > 0 && h("button", { class: "quiet", onclick: () => later(first) }, "Not this one")),
      lengths,
      rest.length > 0 && h("ul", { class: "next" }, rest.map((i, n) => h("li", {}, h("span", {}, ownName(i) || (n ? "Later" : "Then")), h("p", {}, i.text)))),
      plan,
    ].filter(Boolean);
  }

  // ---- what today is probably for ----

  function suggested() {
    const g = data.guess;
    const own = () => { planning = { day: data.day, plan: [], ideas: data.ideas, lines: ["", "", ""], first: true }; drawNow(true); now.querySelector(".planner input")?.focus(); };
    if (g.rest) return [h("h1", { class: "long" }, "Nothing you have to do today."), h("div", { class: "acts" }, h("button", { class: "plain", onclick: own }, "Plan something anyway"))];
    // Its question ends the line, so the buttons answer it.
    const at = g.line.lastIndexOf(". ") + 1;
    return [h("h1", { class: "long" }, g.line.slice(0, at)), h("p", { class: "ask" }, g.line.slice(at).trim(), g.free && h("span", {}, ` You're free until ${g.free}.`)),
      h("div", { class: "acts" }, h("button", { class: "go", onclick: () => answer("yes") }, "Yes"), h("button", { onclick: () => answer("else", own) }, "Something else"))];
  }
  async function answer(what, then) {
    const { key, kind } = data.guess;
    try { const { plan } = await ask("POST", "/guess", { key, answer: what }); data = { ...data, plan, guess: what === "yes" && kind === "rest" ? { rest: true } : null }; }
    catch (e) { await load(); return note(e.message); }
    if (then) then(); else draw();
  }

  // ---- studying ----

  const left = () => (data?.study?.paused ? data.study.left : (data?.study?.left ?? 0) - (Date.now() - studyAt));
  const timeUp = () => Boolean(data?.study?.on) && left() <= 0;
  const clock = h("p", { class: "timer", role: "timer" });
  async function study(what, task) {
    try {
      const s = await ask("POST", "/study", { do: what, task });
      data = { ...data, study: s };
      studyAt = Date.now();
      if (what === "done") await load();
      drawNow(true);
      if (!s.on && s.problem) note(s.problem);
    } catch (e) { note(e.message); await load(); drawNow(true); }
    poke("study");
  }
  function studying() {
    const s = data.study;
    tickClock();
    const up = timeUp();
    return [
      h("h1", { class: s.task.length > 46 ? "long" : "" }, s.task), clock,
      h("div", { class: "acts" }, h("button", { class: "go", onclick: () => study("done") }, "Done"),
        up && h("button", { onclick: () => study("more") }, "10 more minutes"),
        !up && (s.paused ? h("button", { onclick: () => study("resume") }, "Go on") : h("button", { onclick: () => study("pause") }, "Pause")),
        leaveButton(() => study("leave")), data.app && h("button", { class: "app", onclick: () => ask("POST", "/apps", { start: data.app.rel }).catch((e) => note(e.message)) }, `Open ${data.app.name}`)),
      h("p", { class: "off" }, s.problem || (s.paused ? "Paused. Every site is open until you go on." : s.blocking ? "Only your study sites open until you are done." : "")),
    ].filter(Boolean);
  }
  function tickClock() { clock.textContent = timeUp() ? "Time's up" : clockLeft(left()); clock.classList.toggle("still", Boolean(data?.study?.paused)); }
  setInterval(() => { if (data?.study?.on && document.visibilityState === "visible") { const was = clock.textContent; tickClock(); if (was !== clock.textContent && timeUp()) drawNow(true); } }, 500);
  setInterval(() => { if (data?.study?.on && document.visibilityState === "visible") load(); }, 10_000);

  async function finish(item) {
    const was = data.plan;
    if (await save(data.day, was.map((i) => (i === item ? { ...i, done: true } : i)), was)) draw();
  }
  /** Moves the first one to the end, and the others up. */
  async function later(item) {
    const was = data.plan;
    const left = [...open().filter((i) => i !== item), item].map((i, n) => ({ ...i, slot: ownName(i) || SLOTS[Math.min(n, 2)][0] }));
    if (await save(data.day, [...was.filter((i) => !isOpen(i)), ...left], was)) draw();
  }

  // ---- planning a day ----

  async function startPlanning(which) {
    let from = data;
    if (which !== data.day) { try { from = await ask("GET", `/today?day=${which}`); } catch (e) { return note(e.message); } }
    const undone = from.plan.filter(isOpen);
    planning = { day: which, plan: from.plan, ideas: from.ideas, lines: SLOTS.map((_, n) => undone[n]?.text ?? ""), names: SLOTS.map((_, n) => (undone[n] && ownName(undone[n])) || ""), extra: undone.slice(3) };
    drawNow(true);
    now.querySelector(".planner input").focus();
  }
  function planner() {
    const p = planning;
    const tomorrow = p.day !== data.today;
    const inputs = SLOTS.map(([, label], n) => h("input", { value: p.lines[n], "aria-label": p.names?.[n] || label, maxlength: 300, autocomplete: "off", oninput: (e) => { p.lines[n] = e.target.value; ideas(); } }));
    const box = h("div", {});
    function ideas() {
      const used = p.lines.map((l) => l.trim().toLowerCase());
      const left = p.ideas.filter((i) => !used.includes(i.toLowerCase()) && !p.extra?.some((x) => x.text === i)).slice(0, 7);
      box.replaceChildren(...left.map((i) => h("button", { type: "button", title: i, onclick: () => {
        const at = document.activeElement?.parentElement?.closest(".planner") && p.at !== undefined && !p.lines[p.at].trim() ? p.at : p.lines.findIndex((l) => !l.trim());
        if (at < 0) return;
        p.lines[at] = inputs[at].value = i;
        ideas();
        (inputs[p.lines.findIndex((l) => !l.trim())] ?? go).focus();
      } }, i)));
      box.parentElement?.toggleAttribute("hidden", !left.length);
    }
    inputs.forEach((i, n) => i.addEventListener("focus", () => { p.at = n; }));
    const go = h("button", { type: "submit", class: "go" }, tomorrow ? "Set tomorrow" : "Set today");
    const suggested = h("div", { class: "ideas" }, h("p", {}, "From your to-dos"), box);
    const form = h("form", { class: "planner", onsubmit: async (e) => {
      e.preventDefault();
      const lines = p.lines.map((l, n) => ({ text: l.trim(), slot: p.names?.[n] })).filter((l) => l.text);
      if (!lines.length && !p.plan.length) return inputs[0].focus();
      const items = [...p.plan.filter((i) => !isOpen(i)), ...[...lines, ...(p.extra ?? []).map((i) => ({ text: i.text, slot: ownName(i) }))].map((i, n) => ({ text: i.text, slot: i.slot || SLOTS[Math.min(n, 2)][0], done: false }))];
      go.disabled = true;
      const ok = await save(p.day, items, p.plan);
      go.disabled = false;
      if (!ok) return;
      planning = null;
      drawNow(true);
      if (tomorrow) note("Tomorrow is set.");
    } },
    SLOTS.map(([, label], n) => h("label", {}, h("span", {}, p.names?.[n] || label), inputs[n])), suggested,
    h("div", { class: "acts" }, go, !p.first && h("button", { type: "button", class: "quiet", onclick: () => { planning = null; drawNow(true); } }, "Cancel")));
    ideas();
    return [h("h1", { class: "long" }, tomorrow ? "What comes first tomorrow?" : p.first ? "What comes first today?" : "Today's plan"), form];
  }

  // ---- today ----

  function drawDay() {
    const at = new Date();
    const view = JSON.stringify([data?.events, data?.exam, data?.problem, at.getHours(), at.getMinutes(), data?.settings?.calendars]);
    if (!data || view === shownDay) return;
    shownDay = view;
    const timed = data.events.filter((e) => !e.allDay);
    const line = [];
    const mark = h("li", { class: "clock" }, `Now, ${clockOf(at)}`);
    let marked = false;
    for (const e of timed) {
      if (!marked && e.to > +at) { line.push(mark); marked = true; }
      const over = e.to <= +at;
      const mins = (e.to - e.from) / 60000;
      line.push(h("li", { class: `event${over ? " over" : ""}`, style: over ? null : `min-height:${Math.round(Math.min(Math.max(56, mins * 0.8), 112))}px` }, e.title, h("small", {}, over ? "Over" : `${timeOf(e.start)} to ${timeOf(e.end)}`)));
    }
    if (!marked) line.push(mark);
    const all = data.events.filter((e) => e.allDay);
    const none = !data.settings.calendars.length
      ? [h("p", { class: "none" }, "Your events can show here."), h("button", { class: "more", onclick: () => openSettings("calendar") }, "Add your calendar")]
      : [!data.events.length && h("p", { class: "none" }, "Nothing else today.")];
    const exam = data.exam;
    day.replaceChildren(...[h("h2", {}, "Today"), all.map((e) => h("p", {}, e.title)), h("ol", {}, line), none,
      data.problem && h("p", { class: "none" }, data.problem),
      exam && h("p", { class: "exam" }, h("b", {}, exam.days === 0 ? "Today" : exam.days === 1 ? "Tomorrow" : `${exam.days} days`), h("span", {}, `${exam.title}, ${dayOf(exam.day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}`))].flat(2).filter(Boolean));
  }

  function drawSites() {
    if (!data) return;
    const all = data.settings.sites;
    if (JSON.stringify(all) === shownSites) return;
    shownSites = JSON.stringify(all);
    sites.replaceChildren(h("button", { onclick: () => ask("POST", "/apps", { start: "@pages" }).catch((e) => note(e.message)) }, "Pages"), ...all.map((s) => h("button", { title: s.url, onclick: () => window.open(s.url, "_blank", "noopener") }, s.name)),
      h("button", { class: "quiet", onclick: () => openSettings("sites") }, all.length ? "Change" : "Add the sites you open every day"));
  }

  const DAY = 86_400_000;
  /** Says something only when the phone and the laptop have drifted apart. */
  function drift(s) {
    if (!s) return "";
    if (s.on) return s.problem && (Date.now() - s.since > 3_600_000 || !s.last || /Connect again/.test(s.problem)) ? "Not in step with your phone" : "";
    return s.last && Date.now() - s.last > DAY ? `Your phone last matched on ${new Date(s.last).toLocaleDateString("en-US", { month: "long", day: "numeric" })}` : "";
  }
  function draw() {
    apart.textContent = data?.study?.on ? "" : drift(data?.sync);
    apart.hidden = !apart.textContent;
    drawNow();
    drawDay();
    drawSites();
    wait.hidden = !data;
    wait.textContent = data?.waiting ? `${data.waiting} in your Inbox` : "Inbox";
    wait.classList.toggle("still", !data?.waiting);
    const n = (s) => (data?.jobs ?? []).filter((x) => x === s).length;
    const asks = n("needs-you"), over = n("finished") + n("failed"), busy = n("working") + n("waiting");
    jobs.hidden = !(asks || over || busy);
    jobs.textContent = asks ? "Claude has a question" : over ? `${over} from Claude` : "Claude is working";
    jobs.classList.toggle("still", !asks && !over);
  }

  // ---- the side sheet ----

  let before = null;
  function show(...inside) {
    if (!page.classList.contains("open")) before = document.activeElement;
    panel.replaceChildren(...inside);
    page.classList.add("open");
  }
  function close() { page.classList.remove("open"); before?.focus?.(); }
  const head = (title) => h("div", { class: "head" }, h("h2", {}, title), h("button", { onclick: close }, "Close"));

  const openInbox = () => inboxSheet({ show, head, panel, changed: load, failed: note });

  let jobsOpen = 0;
  async function openJobs() {
    let got;
    try { got = await ask("GET", "/tasks"); } catch (e) { return note(e.message); }
    const list = h("section", { class: "answers" });
    const wrong = h("p", { class: "wrong", role: "status" });
    const mine = ++jobsOpen;
    let shown = "";
    const drafts = new Map(); // answers being written, so a redraw never loses one
    async function act(e, what, rel, words) {
      e?.target.closest(".job").querySelectorAll("button").forEach((b) => { b.disabled = true; });
      try { got = await ask("POST", "/tasks", { do: what, rel, words }); wrong.textContent = ""; drafts.delete(rel); load(); } catch (x) { wrong.textContent = x.message; }
      shown = ""; ease(() => fill(true));
    }
    const SAYS = { waiting: "Waiting its turn", working: "Working on it", "needs-you": "Has a question", finished: "Finished", failed: "Didn't work" };
    const order = ["needs-you", "finished", "failed", "working", "waiting"];
    function job(t) {
      const reply = h("textarea", { class: "field", rows: 2, "aria-label": "Your answer", placeholder: "Your answer", value: drafts.get(t.rel) ?? "", oninput: () => drafts.set(t.rel, reply.value) });
      const away = h("button", { class: "quiet", onclick: (e) => act(e, "away", t.rel) }, t.status === "working" || t.status === "waiting" ? "Stop" : "Put away");
      return h("article", { class: "job" }, h("small", {}, SAYS[t.status]), h("h3", {}, t.words),
        t.problem && h("p", {}, t.problem), t.question && h("p", {}, t.question), t.question && reply,
        t.answer && h("div", { class: "answer" }, prose(t.answer)),
        h("div", { class: "row" }, t.question && h("button", { class: "go", onclick: (e) => (reply.value.trim() ? act(e, "reply", t.rel, reply.value) : reply.focus()) }, "Send"),
          t.status === "failed" && h("button", { class: "plain", onclick: (e) => act(e, "again", t.rel) }, "Try again"),
          t.result && h("button", { class: "plain", onclick: () => ask("POST", "/open", { rel: t.result }).catch((x) => { wrong.textContent = x.message; }) }, "Open the note"), away));
    }
    function fill(force) {
      const now = JSON.stringify(got.tasks);
      // Never redraw under someone's hands.
      if (!force && (now === shown || (document.activeElement?.tagName === "TEXTAREA" && list.contains(document.activeElement)))) return;
      shown = now;
      list.replaceChildren(...(got.tasks.length ? [...got.tasks].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)).map(job) : [h("p", {}, "Nothing here. Write “Ask Claude to…” in Memo.")]));
    }
    fill();
    show(head("Claude"), wrong, list);
    panel.querySelector("button").focus();
    const timer = setInterval(async () => {
      if (mine !== jobsOpen || !page.classList.contains("open") || !list.isConnected) return clearInterval(timer);
      if (document.visibilityState !== "visible" || !got.tasks.some((t) => ["waiting", "working"].includes(t.status))) return;
      try { got = await ask("GET", "/tasks"); fill(); } catch { /* it tries again */ }
    }, 4000);
  }

  function openSettings(where) {
    let list = data.settings.sites.map((s) => ({ ...s }));
    const wrong = {};
    const say = (at, text) => { wrong[at].textContent = text; };
    async function put(at, want) {
      try { data = { ...data, settings: (await ask("PUT", "/settings", want)).settings }; kept.set("today", data); say(at, ""); draw(); return true; }
      catch (e) { say(at, e.message); return false; }
    }
    for (const at of ["you", "sites", "calendar", "phone"]) wrong[at] = h("p", { class: "wrong", role: "status" });

    const rows = h("div", {});
    async function saveSites(next) {
      if (!(await put("sites", { sites: next }))) return false;
      list = data.settings.sites.map((s) => ({ ...s }));
      return true;
    }
    function fillSites(focus) {
      rows.replaceChildren(...list.map((s, i) => {
        const change = (what) => async (e) => { if (e.target.value.trim() === s[what]) return; if (await saveSites(list.map((x, n) => (n === i ? { ...x, [what]: e.target.value } : x)))) fillSites(); };
        const move = (by) => async () => { const next = [...list]; [next[i], next[i + by]] = [next[i + by], next[i]]; if (await saveSites(next)) ease(() => fillSites([i + by, by])); };
        return h("div", { class: "site" }, h("input", { value: s.name, "aria-label": "Name", onchange: change("name") }), h("input", { value: s.url, "aria-label": `Address of ${s.name}`, onchange: change("url") }),
          h("div", {}, h("button", { class: "allow", "aria-pressed": String(Boolean(s.study)), title: s.study ? "Open while you study" : "Closed while you study", onclick: async () => { if (await saveSites(list.map((x, n) => (n === i ? { ...x, study: !x.study } : x)))) fillSites(); } }, "Study"), h("button", { "aria-label": `Move ${s.name} earlier`, title: "Earlier", disabled: i === 0, onclick: move(-1) }, "↑"), h("button", { "aria-label": `Move ${s.name} later`, title: "Later", disabled: i === list.length - 1, onclick: move(1) }, "↓"),
            h("button", { "aria-label": `Remove ${s.name}`, title: "Remove", onclick: async () => { if (await saveSites(list.filter((_, n) => n !== i))) ease(() => fillSites()); } }, "×")));
      }));
      if (focus) { const b = rows.children[focus[0]]?.querySelectorAll("button:not(.allow)"); (b?.[focus[1] < 0 ? 0 : 1].disabled ? b[focus[1] < 0 ? 1 : 0] : b?.[focus[1] < 0 ? 0 : 1])?.focus(); }
    }
    fillSites();
    // Any folder app from the notes can be the one that goes with studying.
    const forStudy = h("div", {});
    async function fillApps() {
      const { apps } = await ask("GET", "/apps").catch(() => ({ apps: [] }));
      const can = apps.filter((a) => !a.inKula), now = data.app?.rel ?? "none";
      if (can.length) forStudy.replaceChildren(h("p", {}, "Opens beside you while you study"), h("div", { class: "row" }, [...can, { rel: "none", name: "Nothing" }].map((a) => h("button", { class: "allow", "aria-pressed": String(a.rel === now), onclick: async () => { if (await put("sites", { studyApp: a.rel })) { await load(); fillApps(); } } }, a.name))));
    }
    fillApps();
    // Chrome only takes an extension from your own hands, so this says how.
    const inChrome = h("div", {});
    async function fillChrome() {
      const { there, folder } = await ask("GET", "/chrome").catch(() => ({}));
      if (!folder || !inChrome.isConnected && inChrome.childElementCount) return;
      if (there) return inChrome.replaceChildren(h("p", { class: "none" }, "Chrome is connected."));
      if (data.canBlock) return inChrome.replaceChildren(h("p", { class: "none" }, "Sites close while Chrome is open with Ondah in it."));
      const copy = (text, label) => h("button", { class: "plain", onclick: async (e) => { try { await navigator.clipboard.writeText(text); e.target.textContent = "Copied"; } catch { e.target.replaceWith(h("span", {}, text)); } } }, label);
      inChrome.replaceChildren(h("p", {}, "To close other sites and sort your tabs, add Ondah to Chrome once:"),
        h("ol", { class: "steps" }, h("li", {}, "Paste this address in Chrome. ", copy("chrome://extensions", "Copy address")), h("li", {}, "Turn on Developer mode, at the top right, and leave it on."), h("li", {}, "Choose Load unpacked, and paste this folder at the top of the window. ", copy(folder, "Copy folder"))));
    }
    fillChrome();
    const watch = setInterval(() => { if (!inChrome.isConnected) clearInterval(watch); else if (!inChrome.querySelector(".none")) ask("GET", "/chrome").then((c) => { if (c.there) { data.canBlock = true; fillChrome(); } }, () => {}); }, 4000);
    const address = h("input", { class: "field", placeholder: "canvas.edu", "aria-label": "Address of a new site", autocomplete: "off" });
    const addSite = h("form", { class: "add", onsubmit: async (e) => { e.preventDefault(); if (!address.value.trim()) return; if (await saveSites([...list, { url: address.value }])) { address.value = ""; ease(() => fillSites()); address.focus(); } } }, address, h("button", { class: "plain" }, "Add"));

    const cals = h("div", {});
    const fillCals = () => cals.replaceChildren(...data.settings.calendars.map((c) => h("div", { class: "add" }, h("span", {}, c.from), h("button", { class: "quiet", onclick: async () => { if (await put("calendar", { dropCalendar: c.id })) { fillCals(); load(); } } }, "Remove"))));
    fillCals();
    const link = h("input", { class: "field", type: "password", placeholder: "Paste its private link", "aria-label": "Private calendar link", autocomplete: "off" });
    const addCal = h("form", { class: "add", onsubmit: async (e) => { e.preventDefault(); if (!link.value.trim()) return; if (await put("calendar", { addCalendar: link.value })) { link.value = ""; fillCals(); await load(); } } }, link, h("button", { class: "plain" }, "Add"));
    const field = (label, name, at) => h("label", {}, h("p", {}, label), h("input", { class: "field", value: data.settings[name], onchange: (e) => put(at, { [name]: e.target.value }).then(load) }));

    // Windows' own setting, so other apps follow it.
    const looks = h("div", {});
    const fillLooks = () => { const dark = matchMedia("(prefers-color-scheme: dark)").matches; looks.replaceChildren(h("p", {}, "Light or dark, for all of Windows"), h("div", { class: "row" }, [["Light", false], ["Dark", true]].map(([name, d]) => h("button", { class: "allow", "aria-pressed": String(d === dark), onclick: async () => { try { await ask("POST", "/look", { dark: d }); say("you", ""); setTimeout(fillLooks, 700); } catch (e) { say("you", e.message); } } }, name)))); };
    fillLooks();
    const phone = h("div", {});
    async function pair(e, body) {
      e.preventDefault();
      for (const b of phone.querySelectorAll("button")) b.disabled = true;
      say("phone", body.do === "pair" ? "Connecting" : "");
      try { const { sync } = await ask("POST", "/sync", body); data = { ...data, sync }; say("phone", ""); } catch (x) { say("phone", x.message); }
      fillPhone(); draw();
    }
    function fillPhone() {
      const s = data.sync ?? { on: false };
      const when = (t) => (Date.now() - t < 120_000 ? "just now" : new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }));
      if (s.on) return phone.replaceChildren(h("p", { class: "none" }, s.problem || s.last ? `In step. Last checked ${when(s.last)}.` : "Connected. Comparing your notes for the first time."),
        h("div", { class: "row" }, h("button", { class: "plain", onclick: (e) => pair(e, { do: "now" }) }, "Check now"), h("button", { class: "quiet", onclick: (e) => pair(e, { do: "stop" }) }, "Stop")));
      const code = h("textarea", { class: "field code", rows: 3, placeholder: "Paste the code from Kula", "aria-label": "Code from Kula", autocomplete: "off", spellcheck: "false" });
      phone.replaceChildren(...[s.problem && h("p", { class: "none" }, s.problem), s.elsewhere && h("p", { class: "none" }, `Kula syncs another folder: ${s.elsewhere}`),
        h("form", { class: "add", onsubmit: (e) => (code.value.trim() ? pair(e, { do: "pair", code: code.value }) : e.preventDefault()) }, code, h("button", { class: "plain" }, "Connect"))].filter(Boolean));
    }
    fillPhone();
    show(head("Change Home"),
      h("section", { id: "sites" }, h("h3", {}, "Your sites"), h("p", {}, "Mark the ones you need while studying. The rest of the web closes until you are done."), rows, addSite, wrong.sites,
        inChrome, field("Minutes in one session", "studyMinutes", "sites"), forStudy),
      h("section", { id: "calendar" }, h("h3", {}, "Your calendars"), h("p", {}, "In Google Calendar: Settings, pick a calendar, then “Secret address in iCal format”. The link stays on this laptop, and Ondah only reads from it."), cals, addCal, wrong.calendar, field("Count the days to events with this word", "examWord", "calendar")),
      h("section", { id: "phone" }, h("h3", {}, "Your phone"), h("p", {}, "Keep, your to-dos, the Inbox, To read, your day plan and Claude’s answers stay the same on both, even when Kula is closed. In Kula: Settings, “Pair phone or another computer”, then “Copy pairing text”. Treat that code like a password."), phone, wrong.phone),
      h("section", { id: "you" }, h("h3", {}, "You"), field("Name in the greeting", "name", "you"), looks, wrong.you,
        h("button", { class: "quiet again", onclick: async () => { if (await put("you", { welcomed: false })) { first.again(); close(); drawNow(true); } } }, "Ask me the first questions again")));
    (where === "calendar" ? link : address).focus({ preventScroll: true });
    if (where !== "sites") panel.querySelector(`#${where}`).scrollIntoView();
    if (where === "phone") phone.querySelector("textarea, button")?.focus({ preventScroll: true });
  }

  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (page.classList.contains("open")) close(); else if (memo.checking) memo.back(); } });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") load(); });
  window.addEventListener("focus", () => load());
  setInterval(() => { if (document.visibilityState === "visible") load(); }, 60_000);
  if (data) draw();
  load();
  return { load };
}
