// Jobs given to Claude. Each is a note, so none is lost when the laptop turns off, and each ends finished or explained.
const TRIES = 3;

export class Tasks {
  #busy = null; #more = false; #closed = false; #stop = null;
  /** [notes] gives the vault, or throws while there is none. */
  constructor(claude, notes) { this.claude = claude; this.notes = notes; }

  /** After a restart: what was being worked on starts again. Reading twice harms nothing. */
  async wake() {
    try { await this.notes().resumeTasks(TRIES); } catch (e) { return console.error(e.message); }
    this.kick();
  }
  get busy() { return Boolean(this.#stop); }
  /** One at a time, oldest first. */
  kick() {
    if (this.#closed) return;
    this.#more = true;
    this.#busy ??= (async () => { while (this.#more && !this.#closed) { this.#more = false; await this.#work(); } })().catch((e) => console.error(e)).finally(() => { this.#busy = null; });
    return this.#busy;
  }
  async #work() {
    const v = this.notes();
    for (;;) {
      if (this.#closed || !this.claude.there) return;
      const job = (await v.tasks()).filter((t) => t.status === "waiting").sort((a, b) => (a.rel < b.rel ? -1 : 1))[0];
      if (!job) return;
      const stop = (this.#stop = Object.assign(new AbortController(), { rel: job.rel }));
      const text = await v.startTask(job.rel);
      if (text === null) continue;
      let got;
      try { got = await this.claude.run(text, stop.signal); }
      catch (e) { got = { problem: e.message }; }
      finally { this.#stop = null; }
      // Closing isn't the job's fault, so it waits for the next start.
      if (this.#closed) return void (await v.endTask(job.rel, { again: true }));
      if (!stop.away) await v.endTask(job.rel, got);
    }
  }
  /** "away" on one that is running stops it too. */
  async do(what, rel, words) {
    const v = this.notes();
    if (what === "away") { await v.putTaskAway(rel); if (this.#stop?.rel === rel) { this.#stop.away = true; this.#stop.abort(); } }
    else await v.retryTask(rel, what === "reply" ? words : "");
    this.kick();
  }
  /** A job taken back while it was being worked on is stopped. */
  async check() {
    const at = this.#stop;
    if (at && !(await this.notes().tasks()).some((t) => t.rel === at.rel && t.status === "working")) { at.away = true; at.abort(); }
  }
  async close() { this.#closed = true; this.#stop?.abort(); await this.#busy; }
}
