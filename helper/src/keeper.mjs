// Decides when files are read again: once after the start, every half hour, and soon after something changes in one of your folders.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { places } from "./library.mjs";

const HALF_HOUR = 30 * 60_000;
const NOISE = /(?:^|[\\/])(?:node_modules|\.git|\.obsidian|\.kula|\.journal|dist|build|target|\.gradle|__pycache__)(?:[\\/]|$)|\.(?:tmp|crdownload|part|partial|lock|log|db-wal|db-shm|db-journal)$|(?:^|[\\/])~/i;

export class Keeper {
  #child = null; #watch = new Map(); #dirs = new Set(); #soon = 0; #again = false; #last = 0;
  constructor(settings, { reader, start = null } = {}) { this.settings = settings; this.reader = reader; this.start_ = start; }
  get roots() { return places(this.settings.all).filter((p) => p.on && fs.existsSync(p.path)).map((p) => p.path); }

  start() { setTimeout(() => this.all(), 20_000).unref(); setInterval(() => this.all(), HALF_HOUR).unref(); this.watch(); }
  all() { this.#dirs.clear(); this.#run(null); }
  /** Which folders Find looks in was changed. */
  changed() { this.watch(); this.#again = true; if (!this.#child) this.all(); }

  watch() {
    const want = new Set(this.roots);
    for (const [p, w] of this.#watch) if (!want.has(p)) { w.close(); this.#watch.delete(p); }
    for (const p of want) if (!this.#watch.has(p)) try {
      const w = fs.watch(p, { recursive: true, persistent: false }, (_e, name) => { if (name && !NOISE.test(name)) this.#touched(path.dirname(path.join(p, name))); });
      w.on("error", () => { w.close(); this.#watch.delete(p); });
      this.#watch.set(p, w);
    } catch { /* the half hour finds it */ }
  }
  #touched(dir) {
    this.#dirs.add(dir);
    if (this.#dirs.size > 60) { this.#dirs.clear(); this.#again = true; }
    // Soon for the first, and not over and over while something keeps writing.
    if (!this.#soon) { this.#soon = setTimeout(() => { this.#soon = 0; const some = [...this.#dirs].filter((d) => fs.existsSync(d)); this.#dirs.clear(); if (some.length) this.#run(some); }, Math.max(4000, 15_000 - (Date.now() - this.#last))); this.#soon.unref?.(); }
  }
  #run(only) {
    if (this.#child) { if (only) for (const d of only) this.#dirs.add(d); else this.#again = true; return; }
    this.#last = Date.now();
    if (this.start_) return this.start_({ roots: this.roots, only });
    const c = spawn(process.execPath, ["--no-warnings", this.reader], { windowsHide: true, stdio: ["pipe", "ignore", "pipe"] });
    this.#child = c;
    c.stderr.on("data", (d) => console.error(`Reading files: ${String(d).trim().slice(0, 300)}`));
    c.stdin.on("error", () => {});
    c.stdin.write(`${JSON.stringify({ roots: this.roots, only })}\n`);
    c.on("error", () => {});
    c.on("close", () => { this.#child = null; if (this.#again) { this.#again = false; this.all(); } else if (this.#dirs.size) this.#touched([...this.#dirs][0]); });
  }
  stop() { this.#child?.stdin.end(); for (const w of this.#watch.values()) w.close(); this.#watch.clear(); }
}
