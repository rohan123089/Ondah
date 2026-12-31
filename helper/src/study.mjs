// One study session at a time. It lives here, so Home and the bar on top always agree.
import fs from "node:fs/promises";
import path from "node:path";
import { isoDay } from "./kula.mjs";
import { folder } from "./settings.mjs";
import { Problem } from "./vault.mjs";

const MIN = 60_000;
/** Left behind by a laptop that slept or was turned off. */
const TOO_LONG = 5 * 60 * MIN;

export class Study {
  #file = path.join(folder(), "study.json");
  #now = null;
  #turn = Promise.resolve();
  /** Told whenever a session starts, stops, or closes other sites than before. */
  changed = () => {};
  /** The extension in Chrome, once the server has one. */
  chrome = { there: false };
  constructor(settings, blocker, clock = () => new Date()) { this.settings = settings; this.blocker = blocker; this.clock = clock; }

  /** After a restart nothing may stay blocked by mistake. */
  async load() {
    try { this.#now = JSON.parse(await fs.readFile(this.#file, "utf8")); } catch { this.#now = null; }
    if (!this.#now || +this.clock() - this.#now.touched > TOO_LONG) { this.#now = null; await this.#save(); await this.blocker.off(); }
    return this;
  }
  async #save() {
    await fs.mkdir(path.dirname(this.#file), { recursive: true });
    await fs.writeFile(this.#file, JSON.stringify(this.#now));
  }

  get shown() {
    const s = this.#now;
    if (!s) return { on: false };
    const left = s.paused ? s.left : s.until - this.clock();
    return { on: true, task: s.task, started: s.started, paused: s.paused, left: Math.max(0, left), problem: s.problem, blocking: !s.paused && (s.blocking || (this.chrome.there && this.#hosts().length > 0)) };
  }

  #hosts() { const mine = this.settings.all.sites.filter((s) => s.study).map((s) => new URL(s.url).hostname.replace(/^www\./, "")); mine.push(...(this.settings.all.studyPages ?? [])); return mine.length ? [...new Set([...mine, ...(this.#now?.extra ?? [])])] : []; }
  /** The only sites that open now, or null when every site does. */
  get hosts() { return this.#now && !this.#now.paused ? this.#hosts() : null; }
  /** One more site, until this session ends. */
  allow(host) {
    const work = this.#turn.then(async () => {
      if (!this.#now) return;
      if (!/^[a-z\d.-]{3,200}$/i.test(host)) throw new Problem("That site can't be opened.", 400);
      this.#now.extra = [...new Set([...(this.#now.extra ?? []), host.toLowerCase()])].slice(-50);
      await this.#save();
      if (this.#now.blocking) await this.#block();
    });
    this.#turn = work.catch(() => {});
    return work.finally(() => this.changed());
  }
  async #block() {
    const hosts = this.#hosts();
    this.#now.problem = await this.blocker.on(hosts);
    this.#now.blocking = this.blocker.there && hosts.length > 0 && !this.#now.problem;
  }

  /** [finish] ticks the task in the plan. */
  do(what, { task = "", finish = async () => {} } = {}) {
    const work = this.#turn.then(async () => {
      const at = +this.clock();
      const s = this.#now;
      let problem = "";
      if (what === "start") {
        if (!String(task).trim()) throw new Problem("Pick something to work on first.", 400);
        if (s) throw new Problem("A session is already running.");
        this.#now = { task: String(task).trim().slice(0, 300), day: isoDay(this.clock()), started: at, until: at + this.settings.all.studyMinutes * MIN, paused: false, left: 0, problem: "", blocking: false, touched: at };
        await this.#save();
        await this.#block();
      } else if (!s) throw new Problem("No session is running.");
      else if (what === "pause" && !s.paused) { Object.assign(s, { paused: true, left: Math.max(0, s.until - at) }); problem = await this.blocker.off(); }
      else if (what === "resume" && s.paused) { Object.assign(s, { paused: false, until: at + s.left }); await this.#block(); }
      else if (what === "more") Object.assign(s, { until: Math.max(s.until, at) + 10 * MIN });
      else if (what === "done" || what === "leave") {
        // Unblocked first, whatever happens to the rest.
        problem = await this.blocker.off();
        this.#now = null;
        await this.#save();
        if (what === "done") await finish(s.task, s.day);
      } else if (what !== "pause" && what !== "resume") throw new Problem("Ondah doesn't know that.", 400);
      if (this.#now) { this.#now.touched = at; if (problem) this.#now.problem = problem; await this.#save(); }
      return { ...this.shown, ...(problem ? { problem } : {}) };
    });
    this.#turn = work.catch(() => {});
    return work.finally(() => this.changed());
  }
}
