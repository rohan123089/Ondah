// The only code that touches the notes folder. It never deletes or renames a note.
import fs from "node:fs/promises";
import { readFileSync, renameSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import * as K from "./kula.mjs";
import { message, tagged, todo, todoLine, toNote } from "./memo.mjs";
import { pageKey, reading, readList, savedNote, tickRead } from "./article.mjs";
import { known, spelled, suggest } from "./labels.mjs";
import { PAGES_PATH } from "./pages.mjs";
import merge from "./kula-sync/merge3.cjs";

/** Folders it may write in. Everything else is never touched. */
const MAY_WRITE = ["Inbox/", "Todo/", "Read/", "Keep/", "Saved/", "Pages/"];
const PLACES = ["To-do", "To read", "Keep", "Calendar"];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Something the person can understand and act on. */
export class Problem extends Error {
  constructor(words, status = 409) { super(words); this.status = status; }
}

export class Vault {
  #root;
  #turn = Promise.resolve();
  #notes = new Map();
  /** What the change being made did to each note, and the last few changes, so they can be taken back. */
  #log = null;
  #undo = new Map();

  constructor(root, device = "laptop") { this.#root = path.resolve(root); this.device = device; }

  /** One change at a time, so two memos sent together can't undo each other. */
  #alone(work) {
    const run = this.#turn.then(work);
    this.#turn = run.catch(() => {});
    return run;
  }

  #file(rel) {
    const full = path.resolve(this.#root, rel);
    const inside = path.relative(this.#root, full);
    if (!inside || inside.startsWith("..") || path.isAbsolute(inside)) throw new Problem("That is outside your notes.", 400);
    return full;
  }

  async read(rel) {
    try { return await fs.readFile(this.#file(rel), "utf8"); }
    catch (e) { if (e.code === "ENOENT") return null; throw e; }
  }

  async #list(folder) {
    try { return (await fs.readdir(this.#file(folder))).filter((n) => /\.md$/i.test(n) && !/^[_.]/.test(n) && !n.includes(".sync-conflict-")); }
    catch (e) { if (e.code === "ENOENT") return []; throw e; }
  }

  /** Writes a temporary file and swaps it in, so losing power never leaves half a note. [before] is null for a new note. */
  async #put(rel, text, before) {
    if (!MAY_WRITE.some((f) => rel.startsWith(f))) throw new Problem("Ondah doesn't write there.", 400);
    const full = this.#file(rel);
    // Without its main folder the notes are not really there, such as an unplugged drive.
    await fs.access(this.#root).catch(() => { throw new Problem("Your notes folder can't be found.", 503); });
    await fs.mkdir(path.dirname(full), { recursive: true });
    const temp = path.join(path.dirname(full), `.ondah-${crypto.randomBytes(6).toString("hex")}.tmp`);
    try {
      const f = await fs.open(temp, "wx");
      try { await f.writeFile(text, "utf8"); await f.sync(); } finally { await f.close(); }
      const now = () => { try { return readFileSync(full, "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; } };
      // Another program may hold the file for a moment.
      for (let n = 0; ; n++) {
        // Looked at and swapped in one go, so something that just arrived from the phone is never written over.
        try { if (now() !== before) return false; renameSync(temp, full); return true; }
        catch (e) { if (n >= 5 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e; await wait(60 * 2 ** n); }
      }
    } finally { await fs.rm(temp, { force: true }).catch(() => {}); }
  }

  /** Reads, changes and writes a note. If it changed meanwhile, it starts again from the new text. */
  async #change(rel, change) {
    for (let n = 0; n < 5; n++) {
      const now = await this.read(rel);
      const next = change(now);
      if (next === null) return false;
      if (next === now) return true;
      if (await this.#put(rel, next, now)) { this.#log?.push({ rel, before: now, after: next }); return true; }
    }
    throw new Problem("That note keeps changing somewhere else. Try again in a moment.");
  }

  async #create(rel, text) {
    for (let n = 1; n < 100; n++) {
      const to = n === 1 ? rel : rel.replace(/\.md$/, `-${n}.md`);
      if ((await this.read(to)) === null && (await this.#put(to, text, null))) { this.#log?.push({ rel: to, before: null, after: text }); return to; }
    }
    throw new Problem("Couldn't make a new note.");
  }

  // ---- Keep ----

  /** The notes in Keep you could name in a memo. Files that didn't change are not read again. */
  async notes() {
    const seen = new Map();
    for (const name of await this.#list("Keep")) {
      const rel = `Keep/${name}`;
      const s = await fs.stat(this.#file(rel)).catch(() => null);
      if (!s) continue;
      const old = this.#notes.get(rel);
      const stamp = `${s.mtimeMs}|${s.size}`;
      seen.set(rel, old?.stamp === stamp ? old : { stamp, note: K.keepNote(rel, (await this.read(rel)) ?? "") });
    }
    this.#notes = seen;
    return [...seen.values()].map((n) => n.note).filter(Boolean);
  }

  // ---- To read ----

  async reads() { return readList(await this.read(K.READ_PATH)); }
  /** The web pages you sorted yourself. [change] gets the note and gives the new one. */
  async pages(change) { if (change) await this.#alone(() => this.#change(PAGES_PATH, change)); return this.read(PAGES_PATH); }
  async addReads(pages, now = new Date()) { return this.#alone(() => this.#change(K.READ_PATH, (t) => pages.map((p) => K.readPage(p.title, p.url, K.isoDay(now))).reduce(K.addRead, t))); }
  async finishRead(raw, done) { return this.#alone(async () => { if (!(await this.#change(K.READ_PATH, (t) => tickRead(t, raw, done)))) throw new Problem("That line changed on another device. Look again."); }); }
  #saved = new Map();
  /** A page that was kept before, by Ondah, calm ports or Satchel. */
  async savedPage(url) {
    const key = K.linkKey(url), seen = new Map();
    for (const name of await this.#list("Saved")) {
      const rel = `Saved/${name}`, s = await fs.stat(this.#file(rel)).catch(() => null);
      if (!s) continue;
      const old = this.#saved.get(rel), stamp = `${s.mtimeMs}|${s.size}`;
      seen.set(rel, old?.stamp === stamp ? old : { stamp, key: pageKey((await this.read(rel)) ?? "") });
    }
    this.#saved = seen;
    const rel = [...seen].find(([, v]) => v.key === key)?.[0];
    return rel ? reading(await this.read(rel)) : null;
  }
  async savePage(url, page, now = new Date()) {
    return this.#alone(async () => { const had = await this.savedPage(url); if (had) return had; const [rel, text] = savedNote(url, page, now); await this.#create(rel, text); return reading(text); });
  }

  // ---- memos ----

  async #sendOn(card, place, words, today, note) {
    if (place === "Claude") return { to: place, line: await this.#create(K.taskPath(message(words), new Date()), K.taskText(message(words), new Date())) };
    if (place === "To-do") {
      const line = todoLine(todo(words, today));
      await this.#change(K.TODO_PATH, (t) => K.appendLine(t, line));
      return { to: place, line };
    }
    if (place === "To read") {
      const lines = K.readLines(message(words), today);
      await this.#change(K.READ_PATH, (t) => lines.reduce(K.addRead, t));
      return { to: place, line: lines.length === 1 ? lines[0] : "" };
    }
    if (place === "Keep" && note) {
      const line = toNote(words, [note])?.words ?? K.cardWords((await this.read(card)) ?? "");
      if ((await this.read(note.rel)) === null) throw new Problem(`The note ${note.name} is no longer there.`);
      await this.#change(note.rel, (t) => K.noteWith(t, line));
      return { to: place, line, into: note.rel };
    }
    if (place === "Keep") {
      const rel = `Keep/${path.posix.basename(card)}`;
      const text = (await this.read(card)) ?? "";
      const ranks = (await this.notes()).map((n) => n.rank);
      if ((await this.read(rel)) === null) await this.#create(rel, K.keepText(text, K.rankAfter(ranks)));
      else await this.#change(rel, (t) => K.setFields(t, { archived: "false" }));
      return { to: place, line: "" };
    }
    return { to: place, line: "" };
  }

  /**
   * A memo always goes to the Inbox first, and from there to its place, so its words are safe before anything else happens.
   * One that isn't clear, or is for an assistant that isn't set up yet, waits in the Inbox.
   */
  file(p, { now = new Date(), ready = [] } = {}) {
    return this.#alone(async () => {
      const today = K.isoDay(now);
      const keep = p.place === "Keep" && !p.into ? tagged(p.text) : { text: p.text, labels: [] };
      const card = await this.#create(K.cardPath(keep.text, this.device, now), K.cardText(keep.text, { source: "ondah-memo", labels: keep.labels, now }));
      const known = ["To-do", "To read", "Keep", "Calendar", ...ready].includes(p.place);
      if (p.unsure || !known) return { card, to: "" };
      try {
        const sent = await this.#sendOn(card, p.place, keep.text, today, p.into);
        await this.#change(card, (t) => t && K.cardSent(t, sent.to, sent.line, sent.into, now));
        return { card, to: sent.to, note: p.into?.name };
      } catch (e) {
        return { card, to: "", problem: e instanceof Problem ? e.message : "It couldn't reach its place, so it waits in your Inbox." };
      }
    });
  }

  /** Takes a memo out of its place again and puts its card away. */
  undo(rel) {
    return this.#alone(async () => {
      const card = await this.#card(rel);
      await this.#takeBack(card);
      await this.#change(rel, (t) => t && K.cardLetGo(K.cardWaiting(t)));
    });
  }

  async #card(rel) {
    if (!/^Inbox\/[^/\\]+\.md$/.test(rel)) throw new Problem("That isn't in your Inbox.", 400);
    const text = await this.read(rel);
    const card = text === null ? null : K.readCard(rel, text);
    if (!card) throw new Problem("That is no longer in your Inbox.");
    return card;
  }

  async #takeBack(card) {
    const changed = new Problem("It was changed since, so it stays where it is.");
    if (card.to === "Claude") {
      const task = await this.read(card.line);
      if (task && K.readTask(card.line, task)) await this.#change(card.line, (t) => t && K.setFields(t, { status: "archived" }));
      return;
    }
    if (card.to === "To-do" && !(await this.#change(K.TODO_PATH, (t) => t && K.withoutLine(t, card.line)))) throw changed;
    if (card.to === "To read" && card.line && !(await this.#change(K.READ_PATH, (t) => t && K.withoutLine(t, card.line)))) throw changed;
    if (card.to === "Keep" && card.into && !(await this.#change(card.into, (t) => t && K.noteWithout(t, K.spread(card.line))))) throw changed;
    if (card.to === "Keep" && !card.into) await this.#change(`Keep/${path.posix.basename(card.rel)}`, (t) => t && K.setFields(t, { archived: "true" }));
  }

  // ---- the Inbox ----

  async #cards(most = 300) {
    const names = (await this.#list("Inbox")).sort().reverse().slice(0, most);
    const cards = await Promise.all(names.map(async (n) => K.readCard(`Inbox/${n}`, (await this.read(`Inbox/${n}`)) ?? "---\nstatus: archived\n---\n")));
    return cards.filter(Boolean);
  }
  /** Cards still waiting for a place, newest first. */
  async waiting() { return (await this.#cards()).filter((c) => !c.to).map(({ rel, words, created }) => ({ rel, words, created })); }

  /** What needs a place, what went where in the last week, and the notes in Keep something can be added to. */
  async inbox(now = new Date()) {
    const today = K.isoDay(now), from = K.addDays(today, -7);
    const [cards, notes, todos] = [await this.#cards(), await this.notes(), await this.todos()];
    const open = new Set(todos.map((t) => t.title)), names = new Map(notes.map((n) => [n.rel, n.name]));
    const tag = (c) => {
      if (c.to === "Keep") return names.get(c.into) ?? "";
      if (c.to !== "To-do" || !c.line) return "";
      const t = K.parseTask(c.line.replace(/^- \[ ] /, ""));
      return open.has(t.title) ? K.dayLabel(t.due, today) : "Done";
    };
    return {
      cards: cards.filter((c) => !c.to).map((c) => ({ rel: c.rel, words: c.words, created: c.created, labels: suggest(c.words, notes) })),
      sorted: cards.filter((c) => c.to && c.created.slice(0, 10) >= from).slice(0, 60).map((c) => ({ rel: c.rel, words: c.words.slice(0, 600), to: c.to, tag: tag(c) })),
      notes: notes.filter((n) => n.name).map(({ rel, name }) => ({ rel, name })),
    };
  }

  /**
   * Sends a card to a place, also one that already went somewhere: it is taken out of there first. "Inbox" brings it back and
   * "Away" deletes it. [words] are the card's own, put right. Everything it did can be taken back with the number it gives.
   */
  sort(rel, place, { now = new Date(), ready = [], into = "", words = "", labels = [] } = {}) {
    return this.#alone(async () => {
      let card = await this.#card(rel);
      if (![...PLACES, "Inbox", "Away", ...ready].includes(place)) throw new Problem("Pick a place for it.", 400);
      const note = into ? (await this.notes()).find((n) => n.rel === into) : null;
      if (into && !note) throw new Problem("That note is no longer in Keep.");
      if (card.to === place && (!into || card.into === into)) throw new Problem("It is already there.");
      const log = (this.#log = []);
      let left = "";
      try {
        if (card.to) {
          // Deleting a card leaves what was finished or changed since. Moving it must not make a second one.
          try { await this.#takeBack(card); } catch (e) { if (place !== "Away" || !(e instanceof Problem)) throw e; left = card.to; }
          if (place !== "Away") await this.#change(rel, (t) => t && K.cardWaiting(t));
        }
        if (place === "Away") await this.#change(rel, (t) => t && K.cardLetGo(t));
        else if (place !== "Inbox") {
          const said = String(words).trim().slice(0, 20_000);
          if (said && !card.to && said !== card.words) { await this.#change(rel, (t) => t && K.cardReworded(t, said)); card = await this.#card(rel); }
          const names = known(await this.notes());
          if (place === "Keep" && !note && labels.length) await this.#change(rel, (t) => t && K.cardLabelled(t, [...new Set(labels.slice(0, 8).map((l) => spelled(String(l).slice(0, 40), names)).filter(Boolean))]));
          const sent = await this.#sendOn(rel, place, card.words, K.isoDay(now), note);
          await this.#change(rel, (t) => t && K.cardSent(t, sent.to, sent.line, sent.into, now));
        }
      } catch (e) {
        // Halfway is worse than not at all.
        this.#log = null;
        await this.#back(log).catch(console.error);
        throw e;
      } finally { this.#log = null; }
      const id = crypto.randomUUID();
      this.#undo.set(id, log);
      if (this.#undo.size > 20) this.#undo.delete(this.#undo.keys().next().value);
      return { undo: id, left, words: card.words };
    });
  }

  /** Puts every note back as it was, keeping what others changed in it meanwhile. */
  async #back(log) {
    const next = [];
    // First all of it is worked out, so either everything goes back or nothing does.
    const texts = new Map();
    for (const { rel, before, after } of [...log].reverse()) {
      const now = texts.has(rel) ? texts.get(rel) : await this.read(rel);
      let to = null;
      if (now === null) to = null;
      // A note that was made is put away, never deleted. A job may be under way by now, and is stopped.
      else if (before === null) to = rel.startsWith(`${K.TASKS}/`) ? K.setFields(now, { status: "archived" }) : now !== after ? null : rel.startsWith("Keep/") ? K.setFields(now, { archived: "true" }) : now.slice(0, now.length - K.split(now).body.length);
      else if (now === after) to = before;
      else to = merge.merge3(after, before, now);
      if (to === null) throw new Problem("Something changed there since, so it can't be undone.");
      texts.set(rel, to);
      if (!next.some((n) => n.rel === rel)) next.push({ rel, now: await this.read(rel) });
    }
    for (const { rel, now } of next) if (texts.get(rel) !== now && !(await this.#put(rel, texts.get(rel), now))) throw new Problem("Something changed there just now. Try once more.");
  }
  takeBack(id) {
    return this.#alone(async () => {
      const log = this.#undo.get(id);
      if (!log) throw new Problem("That can't be undone any more.");
      await this.#back(log);
      this.#undo.delete(id);
    });
  }

  // ---- jobs for Claude ----

  async tasks() {
    const names = (await this.#list(K.TASKS)).sort().reverse().slice(0, 200);
    const all = await Promise.all(names.map(async (n) => K.readTask(`${K.TASKS}/${n}`, (await this.read(`${K.TASKS}/${n}`)) ?? "")));
    return all.filter(Boolean);
  }
  /** The jobs with their answers, newest first, for the screen. */
  async shownTasks() {
    return Promise.all((await this.tasks()).slice(0, 40).map(async ({ rel, status, words, question, problem, created }) => ({
      rel, status, words, created, ...(question ? { question } : {}), ...(problem ? { problem } : {}),
      ...(status === "finished" ? { answer: K.split((await this.read(K.resultPath(rel))) ?? "").body.trim().slice(0, 20_000), result: K.resultPath(rel) } : {}),
    })));
  }
  #task(rel, from, change) {
    return this.#alone(async () => {
      if (!/^Read\/Claude\/Tasks\/[^/\\]+\.md$/.test(rel)) throw new Problem("That isn't a job for Claude.", 400);
      return this.#change(rel, (t) => { const task = t && K.readTask(rel, t); return task && from.includes(task.status) ? change(t, task) : null; });
    });
  }
  /** Marks it as being worked on and gives its words, or null when it was taken back meanwhile. */
  async startTask(rel) {
    let words = null;
    await this.#task(rel, ["waiting"], (t, task) => { words = task.whole; return K.setFields(t, { status: "working", tries: String(task.tries + 1) }); });
    return words;
  }
  /** The answer is saved before the job says it is finished. */
  async endTask(rel, { done, words, problem, again }, now = new Date()) {
    if (again) return this.#task(rel, ["working"], (t, task) => K.setFields(t, { status: "waiting", tries: String(Math.max(0, task.tries - 1)) }));
    if (problem) return this.#task(rel, ["working"], (t) => K.setFields(t, { status: "failed", problem: K.yamlValue(problem.replace(/\s+/g, " ")) }));
    if (!done) return this.#task(rel, ["working"], (t) => K.taskAsks(t, words));
    if (!(await this.tasks()).some((t) => t.rel === rel && t.status === "working")) return false;
    await this.#alone(() => this.#change(K.resultPath(rel), () => K.resultText(rel, words, now)));
    return this.#task(rel, ["working"], (t) => K.setFields(t, { status: "finished" }));
  }
  /** Left in the middle when the laptop turned off: start again, or say so when that keeps happening. */
  async resumeTasks(most) {
    for (const { rel, status, tries } of await this.tasks()) {
      if (status === "working") await this.#task(rel, ["working"], (t) => K.setFields(t, tries < most ? { status: "waiting" } : { status: "failed", problem: K.yamlValue("The laptop turned off each time Claude worked on this.") }));
    }
  }
  async retryTask(rel, answer = "") {
    const said = String(answer).trim().slice(0, 20_000);
    if (!(await this.#task(rel, said ? ["needs-you"] : ["failed"], (t) => K.setFields(said ? K.taskAnswered(t, said) : t, { status: "waiting", tries: "0" })))) throw new Problem("That job changed meanwhile.");
  }
  /** Off the list. The note and its answer stay in the notes. */
  async putTaskAway(rel) {
    if (!(await this.#task(rel, ["waiting", "working", "needs-you", "finished", "failed"], (t) => K.setFields(t, { status: "archived" })))) throw new Problem("That job is no longer there.");
  }

  // ---- sticky notes ----

  async pins(today) {
    const out = [];
    for (const n of await this.notes()) { const p = K.screenNote(n.rel, (await this.read(n.rel)) ?? "", today); if (p) out.push(p); }
    return out.sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0));
  }
  pin({ rel, words }, now = new Date()) {
    return this.#alone(async () => {
      if ((await this.pins(K.isoDay(now))).length >= 3) throw new Problem("Three is the most. Unpin one first.");
      if (rel) return void (await this.#keep(rel, (t) => K.setFields(t, { screen_pin: "true", ...("screen_pin_until" in K.split(t).fm ? { screen_pin_until: '""' } : {}) })));
      const text = String(words ?? "").trim().slice(0, 5000);
      if (!text) throw new Problem("Write something first.", 400);
      await this.#create(K.cardPath(text.split("\n")[0], this.device, now).replace("Inbox/", "Keep/"), K.newScreenCard(text, K.rankAfter((await this.notes()).map((n) => n.rank)), now));
    });
  }
  unpin(rel) { return this.#alone(() => this.#keep(rel, (t) => K.withPin(t, false))); }
  tick(rel, item, done) { return this.#alone(() => this.#keep(rel, (t) => K.withTick(t, item, done))); }
  addLine(rel, words) { return this.#alone(() => this.#keep(rel, (t) => K.noteWith(t, String(words).trim()))); }

  async #keep(rel, change) {
    if (!/^Keep\/[^/\\]+\.md$/.test(rel)) throw new Problem("That isn't in Keep.", 400);
    if (!(await this.#change(rel, (t) => t && change(t)))) throw new Problem("That note changed somewhere else.");
  }

  /** Ticks something in the plan by its words, if it is still open there. */
  async finish(title, day) {
    const was = await this.plan(day);
    const at = was.findIndex((i) => i.text === title && !i.done);
    if (at >= 0) await this.setPlan(day, was.map((i, n) => (n === at ? { ...i, done: true } : i)), was);
  }

  // ---- the day plan ----

  async plan(day) { return K.readPlan(await this.read(K.planPath(day))); }

  /** Changes the plan. [was] is what the screen showed, so a plan changed on the phone meanwhile is never lost. */
  setPlan(day, items, was) {
    return this.#alone(async () => {
      const before = await this.plan(day);
      if (JSON.stringify(before) !== JSON.stringify(was)) throw new Problem("The plan changed somewhere else, so here is the newest one.");
      const clean = items.map((i) => ({ text: String(i.text ?? "").replace(/\s+/g, " ").trim().slice(0, 300), slot: String(i.slot ?? "").replace(/[*\s]+/g, " ").trim().slice(0, 40), done: i.done === true, ...(i.skipped === true && i.done !== true ? { skipped: true } : {}) })).filter((i) => i.text);
      if (clean.length > 30 || clean.some((i) => !i.slot)) throw new Problem("That plan can't be saved.", 400);
      await this.#change(K.planPath(day), (t) => K.writePlan(t, day, clean));
      const open = new Set(before.filter((i) => !i.done).map((i) => i.text));
      for (const i of clean) if (i.done && open.has(i.text)) await this.#tick(i.text);
      return this.plan(day);
    });
  }

  /** Finishing something in the plan also ticks the to-do it came from, when there is exactly one. */
  async #tick(title) {
    const same = (await this.todos()).filter((t) => t.title === title);
    if (same.length === 1) await this.#change(same[0].rel, (t) => t && K.tickByText(t, same[0].raw));
  }

  async todos() {
    const out = [];
    for (const name of await this.#list("Todo")) for (const t of K.openTasks((await this.read(`Todo/${name}`)) ?? "")) out.push({ ...t, rel: `Todo/${name}` });
    return out;
  }

  /** To-dos to pick from when planning a day: what is left of the day before, then what is due, then the rest. */
  async ideas(day) {
    const left = (await this.plan(K.addDays(day, -1))).filter((i) => !i.done).map((i) => i.text);
    const due = (t) => (!t.due ? "9" : t.due <= day ? `0${t.due}` : `5${t.due}`);
    const todos = (await this.todos()).sort((a, b) => (due(a) < due(b) ? -1 : due(a) > due(b) ? 1 : 0)).map((t) => t.title);
    return [...new Set([...left, ...todos])].slice(0, 12);
  }
}
