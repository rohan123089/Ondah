// Finds notes, PDFs and other files in the notes folder, by name and by words. It only reads.
import fs from "node:fs/promises";
import path from "node:path";

const OPENS = /\.(?:md|pdf|html?|docx|pptx|xlsx|txt|csv|png|jpe?g)$/i;
/** The same folders Kula never looks in, and the ones it keeps from every assistant. */
const SKIP = new Set([".git", ".obsidian", ".trash", ".journal", ".versions", ".claude", ".kula", "node_modules", "dist", "win-unpacked", "_quarantine", "_backups", "photos", "receipts"]);
const FRESH = 60_000, IDLE = 5 * 60_000, MOST = 40_000, BIG = 200_000;

const plain = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** Kula's .kulaignore, for whole folders and file names. */
export function ignoring(text) {
  const rules = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => {
    const no = l.startsWith("!");
    const p = (no ? l.slice(1) : l).replace(/\/$/, "");
    const fixed = p.startsWith("/") || p.includes("/");
    const src = p.replace(/^\//, "").replace(/[\\.[\]{}()+^$|]/g, "\\$&").replace(/\*\*\/|\*\*|\*|\?/g, (m) => ({ "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]" })[m]);
    return { no, re: new RegExp(`${fixed ? "^" : "(?:^|/)"}${src}(?:/|$)`, "i") };
  });
  return (rel) => rules.reduce((out, r) => (r.re.test(rel) ? !r.no : out), false);
}

export class Search {
  #files = new Map();
  #at = 0;
  #busy = null;
  #forget = 0;
  /** For an assistant: [skip] closes more folders, and notes that [hide] says yes to are left out completely. */
  constructor(root, { skip = () => false, hide = null } = {}) { this.root = root; this.skip = skip; this.hide = hide; }

  async #walk() {
    const ignored = ignoring(await fs.readFile(path.join(this.root, ".kulaignore"), "utf8").catch(() => "**/_Backups/\n**/_backups*/"));
    const seen = new Map(), dirs = [""];
    while (dirs.length && seen.size < MOST) {
      const dir = dirs.pop();
      for (const e of await fs.readdir(path.join(this.root, dir), { withFileTypes: true }).catch(() => [])) {
        const rel = dir ? `${dir}/${e.name}` : e.name;
        if (e.name.startsWith(".") || SKIP.has(e.name.toLowerCase()) || ignored(rel) || this.skip(rel) || e.name.includes(".sync-conflict-")) continue;
        if (e.isDirectory()) dirs.push(rel);
        else if (e.isFile() && OPENS.test(e.name)) seen.set(rel, this.#files.get(rel) ?? { name: plain(e.name.replace(/\.[^.]+$/, "")), stamp: "", words: "" });
      }
    }
    // Only notes that changed are read again, a few at a time.
    const notes = [...seen].filter(([rel]) => /\.md$/i.test(rel));
    for (let i = 0; i < notes.length; i += 32) {
      await Promise.all(notes.slice(i, i + 32).map(async ([rel, f]) => {
        const full = path.join(this.root, rel);
        const s = await fs.stat(full).catch(() => null);
        const stamp = s ? `${s.mtimeMs}|${s.size}` : "";
        if (!s || stamp === f.stamp) return;
        f.stamp = stamp; f.time = s.mtimeMs;
        const text = s.size > BIG && !this.hide ? "" : await fs.readFile(full, "utf8").catch(() => null);
        f.hidden = Boolean(this.hide) && (text === null || this.hide(text));
        if (f.hidden || text === null || s.size > BIG) { f.words = ""; return; }
        f.words = /^privacy:\s*"?local/im.test(text.slice(0, 600)) ? "" : text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
      }));
    }
    for (const [rel, f] of seen) if (this.hide && /\.md$/i.test(rel) && (f.hidden || !f.stamp)) seen.delete(rel);
    this.#files = seen;
    this.#at = Date.now();
  }
  async #ready() {
    if (Date.now() - this.#at > FRESH) { this.#busy ??= this.#walk().finally(() => { this.#busy = null; }); if (!this.#files.size) await this.#busy; }
    // Nothing is kept in memory while nobody is searching.
    clearTimeout(this.#forget);
    this.#forget = setTimeout(() => { this.#files = new Map(); this.#at = 0; }, IDLE);
    this.#forget.unref?.();
  }

  async find(said, most = 8) {
    const q = plain(said.trim());
    if (q.length < 2) return [];
    await this.#ready();
    const words = q.split(/\s+/);
    const hits = [];
    for (const [rel, f] of this.#files) {
      let score = 0;
      if (f.name === q) score = 100;
      else if (f.name.startsWith(q)) score = 80;
      else if (words.every((w) => f.name.includes(w))) score = words.every((w) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u").test(f.name)) ? 60 : 45;
      else if (f.words) { f.low ??= plain(f.words); if (f.low.length !== f.words.length) f.words = f.low; if (f.low.includes(q)) score = 30; else if (words.length > 1 && words.every((w) => f.low.includes(w))) score = 20; }
      if (score) hits.push({ rel, f, score: score - Math.min(rel.split("/").length, 9) * 0.1 + (f.time ?? 0) / 1e14 });
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, most).map(({ rel, f, score }) => {
      let line = "";
      if (score < 40) {
        const at = Math.max(f.low.indexOf(q), 0) || Math.max(f.low.indexOf(words[0]), 0);
        const from = f.words.lastIndexOf("\n", at) + 1, end = f.words.indexOf("\n", at);
        const whole = f.words.slice(from, end < 0 ? undefined : end).trim().replace(/^[#>\-*\s]+/, "").replace(/^\[[ xX]] /, "").replace(/\s*\[\w+::[^\]]*]/g, "").replace(/\s*[✅📅➕]\s*\d{4}-\d{2}-\d{2}/gu, "").trim();
        line = whole.length > 110 ? `${at - from > 60 ? "…" : ""}${f.words.slice(at - from > 60 ? at - 40 : from, (at - from > 60 ? at - 40 : from) + 108).trim()}…` : whole;
      }
      const slash = rel.lastIndexOf("/");
      return { rel, name: rel.slice(slash + 1).replace(/\.md$/i, ""), folder: rel.slice(0, Math.max(slash, 0)), line };
    });
  }
  /** Every path it knows, and whether it knows one: false for anything that search itself would not show. */
  async all() { await this.#ready(); await this.#busy; return [...this.#files.keys()]; }
  async has(rel) { await this.#ready(); await this.#busy; return this.#files.has(rel); }
}
