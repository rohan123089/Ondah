// Every file on this laptop, by name and by what is in it, also in scans. The reader (reader.mjs) fills it in the background, and
// this only asks. It is one database file in your own account, and nothing in it leaves the laptop.
// The way of finding came from Rohan's Organizer (text-index.mjs), which kept it all in memory and needed exact words.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const libraryFile = () => path.join(process.env.ONDAH_INDEX ?? path.join(process.env.LOCALAPPDATA ?? os.homedir(), "OndahIndex"), "files.db");
export const plain = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
/** Without spaces, dashes or dots. For when nothing has the words as they were typed. */
export const tight = (s) => plain(s).replace(/[^\p{L}\p{N}]+/gu, "");
/** State of a file: its words are still to be read, are read, wait for a scan to be read, or there is nothing to read. */
export const TODO = 0, READ = 1, SCAN = 2, NONE = 3;

const TABLES = `
CREATE TABLE IF NOT EXISTS files (id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, name TEXT NOT NULL, plain TEXT NOT NULL, tight TEXT NOT NULL, folder TEXT NOT NULL, ext TEXT NOT NULL, dir INTEGER NOT NULL, size INTEGER NOT NULL, time INTEGER NOT NULL, state INTEGER NOT NULL, sha TEXT, asked INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS waiting ON files (state) WHERE state IN (0, 2);
CREATE TABLE IF NOT EXISTS page (id INTEGER PRIMARY KEY, file INTEGER NOT NULL, page INTEGER NOT NULL, scan INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS page_file ON page (file);
CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5 (text, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');
CREATE VIRTUAL TABLE IF NOT EXISTS vocab USING fts5vocab (words, 'row');
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
PRAGMA user_version = 1;`;

/** Null where this Node has no database in it. Then Find still has the notes. */
export async function openLibrary(file = libraryFile(), { write = false } = {}) {
  let sqlite;
  try { sqlite = await import("node:sqlite"); } catch { return null; }
  if (write) fs.mkdirSync(path.dirname(file), { recursive: true }); else if (!fs.existsSync(file)) return null;
  const db = new sqlite.DatabaseSync(file, write ? {} : { readOnly: true });
  db.exec("PRAGMA busy_timeout = 4000;");
  if (write) { db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;"); db.exec(TABLES); }
  return db;
}

/** One letter wrong, missing, extra or swapped, what scans often mix up (l and 1, o and 0, rn and m), and ph for f or oedema for edema. */
const shape = (w) => w.replace(/ph/g, "f").replace(/[ao]e/g, "e").replace(/0/g, "o").replace(/[1|!]/g, "l").replace(/5/g, "s").replace(/rn/g, "m").replace(/vv/g, "w").replace(/i/g, "l");
export function close(a, b) {
  if (a === b || shape(a) === shape(b)) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

const CODE = new Set("js mjs cjs ts tsx jsx css scss py rs java kt c h cpp cs go php rb json lock map xml yml yaml toml gradle svg woff woff2 dll sys dat bin db log tmp ini cfg".split(" "));
const like = (w) => `%${w.replace(/[%_\\]/g, "\\$&")}%`;
const MARK = ["\u0001", "\u0002"];

export class Library {
  #db = null; #look = 0;
  constructor({ file = libraryFile(), now = () => Date.now() } = {}) { this.file = file; this.now = now; }
  async #open() {
    // It may not be there yet: the reader makes it.
    if (!this.#db && this.now() - this.#look > 3000) { this.#look = this.now(); this.#db = await openLibrary(this.file).catch(() => null); }
    return this.#db;
  }
  close() { this.#db?.close(); this.#db = null; }

  async state() {
    const db = await this.#open();
    if (!db) return { files: 0, left: 0, scans: 0, looked: 0, reading: false, hub: false };
    const meta = Object.fromEntries(db.prepare("SELECT key, value FROM meta").all().map((r) => [r.key, r.value])), n = (sql) => db.prepare(sql).get().n;
    return { files: n("SELECT count(*) n FROM files WHERE dir = 0"), left: n("SELECT count(*) n FROM files WHERE state = 0"), scans: n("SELECT count(*) n FROM files WHERE state = 2"), looked: Number(meta.looked ?? 0), reading: this.now() - Number(meta.busy ?? 0) < 60_000, hub: meta.hub === "1", battery: meta.battery === "1" };
  }

  #age(t) { return Math.max(0, 1 - (this.now() - t) / (365 * 86_400_000)); }

  /** By name. Quick enough to ask at every key. */
  async names(said, most = 8) {
    const db = await this.#open(), q = plain(said.trim()), parts = q.split(/\s+/).filter(Boolean), one = tight(q);
    if (!db || q.length < 2) return { files: [], more: false };
    const age = (t) => this.#age(t);

    // A space parts words: each has to begin a word in the name or a folder above it, and at least one is in the name.
    // A space at the end means that word is finished, so "art " isn't "article".
    const cols = "path, name, plain, tight, folder, ext, dir, time", done = /\s$/.test(said);
    const has = parts.map((w, i) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${done && i === parts.length - 1 ? "(?![\\p{L}\\p{N}])" : ""}`, "u"));
    let rows = db.prepare(`SELECT ${cols} FROM files WHERE ${parts.map(() => "(plain LIKE ? ESCAPE '\\' OR folder LIKE ? ESCAPE '\\')").join(" AND ")} AND (${parts.map(() => "plain LIKE ? ESCAPE '\\'").join(" OR ")}) ORDER BY time DESC LIMIT 1500`).all(...parts.flatMap((w) => [like(w), like(w)]), ...parts.map(like));
    if (parts.length > 1 || done) rows = rows.filter((r) => { const at = plain(r.folder); return has.every((re) => re.test(r.plain) || re.test(at)) && has.some((re) => re.test(r.plain)); });
    // Only when nothing has them apart: "FileExtensions" for "file extensions", and the other way round.
    if (!rows.length && one.length > 2 && !(done && parts.length === 1)) rows = db.prepare(`SELECT ${cols} FROM files WHERE tight LIKE ? ORDER BY time DESC LIMIT 300`).all(`%${one}%`);
    // Nothing by that name: one letter may be wrong.
    if (!rows.length && one.length > 3 && !done) { const slips = parts.map((w) => { const t = tight(w); return t.length < 4 ? [`%${t}%`] : [...t].flatMap((_, i) => [`%${t.slice(0, i)}_${t.slice(i + 1)}%`, `%${t.slice(0, i)}${t.slice(i + 1)}%`, `%${t.slice(0, i)}_${t.slice(i)}%`]); });
      rows = db.prepare(`SELECT ${cols} FROM files WHERE ${slips.map((s) => `(${s.map(() => "tight LIKE ?").join(" OR ")})`).join(" AND ")} ORDER BY time DESC LIMIT 300`).all(...slips.flat()).map((r) => ({ ...r, slip: true })); }
    const starts = parts.map((w) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u"));
    const named = rows.map((r) => {
      const bare = r.dir ? r.plain : r.plain.replace(/\.[^.]+$/, "");
      let score = bare === q || r.plain === q ? 100 : bare.startsWith(q) ? 80 : bare.includes(q) ? 65 : r.tight.startsWith(one) ? 62 : r.tight.includes(one) ? 58 : parts.every((w) => r.plain.includes(w)) ? 55 : 35;
      score += 8 * starts.filter((re) => re.test(r.plain)).length / parts.length + 10 * age(r.time) - (CODE.has(r.ext) ? 30 : 0) - Math.min(r.folder.split(/[\\/]/).length, 14) * 0.4;
      return { ...r, score };
    }).sort((a, b) => b.score - a.score);
    return { files: named.slice(0, most).map(({ path: p, name, folder, dir, time }) => ({ path: p, name, folder: path.basename(folder.replace(/[\\/]+$/, "")) || folder, dir: Boolean(dir), time })), near: named.some((r) => r.slip), more: named.length > most };
  }

  /** By what is inside, scans too. [skip] leaves out what is already listed by name. */
  async inside(said, { most = 8, skip = () => false } = {}) {
    const db = await this.#open(), q = plain(said.trim()), parts = q.split(/\s+/).filter(Boolean);
    if (!db || q.length < 2) return { inside: [], more: false };
    const age = (t) => this.#age(t);
    const words = parts.map((w) => w.replace(/[^\p{L}\p{N}]+/gu, " ").trim()).filter(Boolean).join(" ").split(" ").filter(Boolean);
    const ask = (match) => { try { return db.prepare(`SELECT p.file, p.page, p.scan, f.path, f.name, f.ext, f.time, h.r, h.s FROM (SELECT rowid id, bm25(words) r, snippet(words, 0, '${MARK[0]}', '${MARK[1]}', '…', 14) s FROM words WHERE words MATCH ? ORDER BY rank LIMIT 240) h JOIN page p ON p.id = h.id JOIN files f ON f.id = p.file`).all(match); } catch { return []; } };
    const quoted = (w, last) => `"${w}"${last ? "*" : ""}`;
    const hits = new Map(), splits = [], done = /\s$/.test(said);
    const take = (found, plus, near = "") => { for (const r of found) {
      if (skip(r.path)) continue;
      const score = plus - r.r + 3 * age(r.time) - (CODE.has(r.ext) ? 4 : 0), had = hits.get(r.path);
      if (!had || score > had.score) hits.set(r.path, { ...r, score, near, pages: (had?.pages ?? 0) + 1 }); else had.pages++;
    } };
    if (words.length && words.join("").length > 1) {
      if (words.length > 1) { take(ask(`"${words.join(" ")}"${done ? "" : "*"}`), 12); }
      else if (words[0].length > 5) splits.push(() => {
        // Two words written as one.
        const is = db.prepare("SELECT doc FROM vocab WHERE term = ?"), w = words[0];
        for (let i = 3; i <= w.length - 3; i++) if (is.get(w.slice(0, i)) && is.get(w.slice(i))) take(ask(`"${w.slice(0, i)} ${w.slice(i)}"`), 4);
      });
      take(ask(words.map((w, i) => quoted(w, i === words.length - 1 && !done)).join(" AND ")), 0);
      // Written together or apart only counts when nothing has it as you typed it.
      if (!hits.size) { if (words.length > 1) take(ask(quoted(words.join(""), !done)), 0); for (const f of splits) f(); }
      // Nothing, or nearly: a word may be misspelled, here or by the scan.
      if (hits.size < 3) {
        const near = words.map((w, i) => (w.length < 4 ? [w] : this.#near(db, w)));
        if (near.some((n, i) => n.length > 1 || n[0] !== words[i])) take(ask(near.map((n) => `(${n.map((x) => quoted(x)).join(" OR ")})`).join(" AND ")), -6, near.flat().find((x) => !words.includes(x)) ?? "");
      }
    }
    const inside = [...hits.values()].sort((a, b) => b.score - a.score);
    return { inside: inside.slice(0, most).map((r) => ({ path: r.path, name: r.name, page: r.page, scan: Boolean(r.scan), near: r.near, line: r.s.replace(/\s+/g, " ").trim() })), more: inside.length > most };
  }
  /** Words in the files that are close to this one. They start with the same letter, so only that part of the list is read. */
  #near(db, w) {
    const n = w.length, part = db.prepare("SELECT term, doc FROM vocab WHERE term >= ? AND term < ?"), next = (c) => String.fromCodePoint(c.codePointAt(0) + 1);
    const first = new Set([[...w][0], ...(/^[ao]e/.test(w) ? ["e"] : w[0] === "e" ? ["o"] : [])]);
    const all = [...first].flatMap((c) => part.all(c, next(c))).filter((r) => Math.abs(r.term.length - n) < 3);
    const found = all.filter((r) => close(r.term, w)).sort((a, b) => b.doc - a.doc).slice(0, 6).map((r) => r.term);
    return found.length ? [...new Set([...(all.some((r) => r.term === w) ? [w] : []), ...found])] : [w];
  }

  /** The file, only if it is one it knows and it is still there. */
  async has(p) { const db = await this.#open(); return Boolean(db?.prepare("SELECT 1 FROM files WHERE path = ?").get(String(p))) && fs.existsSync(p); }
}

const HOME_SKIP = new Set(["appdata", "application data", "local settings", "cookies", "recent", "sendto", "start menu", "templates", "nethood", "printhood", "favorites", "contacts", "searches", "links", "saved games", "3d objects", "intelgraphicsprofiles", "node_modules", "my documents", "ondah backup"]);
/** Your own folders: everything in your home folder that isn't Windows' own, and the notes. */
export function homeFolders(home = os.homedir()) {
  let all = [];
  try { all = fs.readdirSync(home, { withFileTypes: true }); } catch { /* none */ }
  return all.filter((e) => e.isDirectory() && !e.name.startsWith(".") && !HOME_SKIP.has(e.name.toLowerCase())).map((e) => path.join(home, e.name));
}
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const DRIVE_SKIP = /^(?:windows(?:\.old)?|winnt|program files.*|programdata|perflogs|recovery|system volume information|documents and settings|users|msocache|intel|amd|nvidia|drivers|dell|hp|swsetup|config\.msi|onedrivetemp|inetpub|esd|xboxgames|\$.*|\..*)$/i;
/** Folders on C: that aren't Windows' own, such as C:\Projects. */
export function driveFolders(drive = `${process.env.SystemDrive ?? "C:"}\\`, there = process.platform === "win32") {
  if (!there) return [];
  try { return fs.readdirSync(drive, { withFileTypes: true }).filter((e) => e.isDirectory() && !DRIVE_SKIP.test(e.name)).map((e) => path.join(drive, e.name)); } catch { return []; }
}
/** What Find looks through: your folders, less the ones you turned off, and those you added. */
export function places({ notes, lookOff = [], lookAlso = [] }, home = [...homeFolders(), ...driveFolders()]) {
  const all = [...home, ...(notes ? [notes] : []), ...lookAlso].filter((p, i, a) => a.findIndex((x) => same(x, p)) === i);
  return all.map((p) => ({ path: p, name: path.basename(p) || p, on: !lookOff.some((x) => same(x, p)), own: lookAlso.some((x) => same(x, p)) }));
}
