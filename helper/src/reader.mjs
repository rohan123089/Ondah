// Reads files for Find, in the background and out of the way: at the lowest priority, resting as long as it works, and only names
// while the laptop runs on its battery. It is a program of its own that ends when there is nothing left to read.
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { NONE, openLibrary, plain, READ, SCAN, tight, TODO } from "./library.mjs";

const SKIP = new Set("node_modules .git .svn .hg .cache .gradle .venv venv env __pycache__ site-packages dist build out target obj bin win-unpacked .next .obsidian .trash .journal .versions .claude .kula .stversions .stfolder _quarantine $recycle.bin appdata".split(" "));
const JUNK = /^(?:~\$|\._)|^(?:thumbs\.db|desktop\.ini|\.ds_store)$|\.(?:tmp|crdownload|part|partial|lnk1)$|\.sync-conflict-|^~syncthing~/i;
const PICTURE = new Set("png jpg jpeg webp gif bmp".split(" ")), TEXT = new Set("txt md csv html htm rtf".split(" ")), OFFICE = new Set("docx pptx xlsx".split(" "));
/** Photos have nothing to read. Screenshots do. */
const PHOTOS = /[\\/](?:photos?|camera(?: roll)?|dcim|takeout|google photos|lightroom|wallpapers?)[\\/]/i, SHOT = /screen ?shot|scan|receipt|whiteboard|slide|page/i;
const SECRET = /[\\/][^\\/]*(?:signing|secret|password|credential|keystore|\.ssh|\.gnupg)[^\\/]*[\\/]|(?:password|secret|credential|recovery.?code|private.?key|seed.?phrase)[^\\/]*$/i;
const MB = 1024 * 1024, MOST = 300_000, LONG = 400_000, PAGE = 20_000;
const rest = (ms) => new Promise((r) => setTimeout(r, ms));
/** A page has to be read as a picture when it has hardly any letters of its own. */
export const isBlank = (t) => t.replace(/\s+/g, "").length < 25;
const tidy = (t) => t.replace(/(\p{L})[-\u00ad]\s*\n\s*(?=\p{Ll})/gu, "$1").replace(/[ \t\r\f\v\u00a0]+/g, " ").replace(/ ?\n[ \n]*/g, "\n").trim();

export function wants(file, ext, size) {
  if (SECRET.test(file)) return false;
  if (ext === "pdf") return size < 150 * MB;
  if (OFFICE.has(ext)) return size < 80 * MB;
  if (TEXT.has(ext)) return size < 5 * MB;
  return PICTURE.has(ext) && size > 8_000 && size < 40 * MB && (SHOT.test(file) || !PHOTOS.test(file));
}

// ---- Word, PowerPoint and Excel are zip files with text inside ----

export function unzip(buf, wanted) {
  let end = buf.length - 22; while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) return new Map();
  const out = new Map(); let at = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0 && at + 46 <= buf.length && buf.readUInt32LE(at) === 0x02014b50; n--) {
    const how = buf.readUInt16LE(at + 10), packed = buf.readUInt32LE(at + 20), full = buf.readUInt32LE(at + 24), a = buf.readUInt16LE(at + 28), b = buf.readUInt16LE(at + 30), c = buf.readUInt16LE(at + 32), head = buf.readUInt32LE(at + 42);
    const name = buf.toString("utf8", at + 46, at + 46 + a);
    if (wanted.test(name) && full < 60 * MB) {
      const from = head + 30 + buf.readUInt16LE(head + 26) + buf.readUInt16LE(head + 28), data = buf.subarray(from, from + packed);
      out.set(name, how === 0 ? data.toString("utf8") : inflateRawSync(data, { maxOutputLength: 60 * MB }).toString("utf8"));
    }
    at += 46 + a + b + c;
  }
  return out;
}
const letters = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&(?:apos|#39);/g, "'").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff))).replace(/&amp;/g, "&");
const xml = (s, line) => letters(s.replace(line, "\n").replace(/<(?:w:tab|w:br|a:br)\b[^>]*>/g, " ").replace(/<[^>]+>/g, ""));
export function office(buf, ext) {
  if (ext === "docx") { const z = unzip(buf, /^word\/(?:document|footnotes|header\d*|footer\d*)\.xml$/); return [["word/document.xml", ...[...z.keys()].filter((k) => k !== "word/document.xml")].map((k) => xml(z.get(k) ?? "", /<\/w:p>/g)).join("\n")]; }
  if (ext === "pptx") {
    const z = unzip(buf, /^ppt\/(?:slides\/slide|notesSlides\/notesSlide)\d+\.xml$/), pages = [];
    for (const [k, v] of z) { const n = Number(/(\d+)\.xml$/.exec(k)[1]) - 1; if (n < 3000) pages[n] = `${k.includes("notes") ? `${pages[n] ?? ""}\n${xml(v, /<\/a:p>/g)}` : `${xml(v, /<\/a:p>/g)}\n${pages[n] ?? ""}`}`; }
    return Array.from(pages, (p) => p ?? "");
  }
  const z = unzip(buf, /^xl\/(?:sharedStrings|worksheets\/sheet\d+)\.xml$/), shared = [...(z.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xml(m[1], /<\/si>/g));
  return [...z].filter(([k]) => k.includes("sheet") && !k.includes("shared")).map(([, v]) => [...v.matchAll(/<row\b[\s\S]*?<\/row>/g)].map(([r]) => [...r.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)].map(([, a, c]) => { const x = /<v>([^<]*)<\/v>/.exec(c)?.[1]; return /t="s"/.test(a) ? shared[Number(x)] ?? "" : x ?? xml(c, /<\/is>/g); }).join(" ")).join("\n"));
}
const web = (s) => letters(s.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<\/(?:p|div|li|h\d|tr)>|<br[^>]*>/gi, "\n").replace(/<[^>]+>/g, " "));
const rtf = (s) => s.replace(/\\'[0-9a-f]{2}|\{\\\*[^{}]*\}/gi, " ").replace(/\\par[d]?\b/g, "\n").replace(/\\[a-z]+-?\d* ?|[{}]/gi, "");

async function pdf(buf) {
  const { getDocumentProxy } = await import("unpdf");
  const doc = await getDocumentProxy(new Uint8Array(buf), { verbosity: 0 });
  try {
    const pages = []; let long = 0;
    for (let n = 1; n <= doc.numPages && n <= 3000; n++) {
      const page = await doc.getPage(n), { items } = await page.getTextContent();
      const t = tidy(items.map((i) => (i.str ?? "") + (i.hasEOL ? "\n" : "")).join("")).slice(0, PAGE);
      pages.push(long < LONG * 5 ? t : ""); long += t.length; page.cleanup();
      if (n % 20 === 0) await rest(15);
    }
    return pages;
  } finally { await doc.destroy().catch(() => {}); }
}

/** The words of each page, and which pages are only a picture. */
export async function readFile(buf, ext) {
  if (PICTURE.has(ext)) return { pages: [""], blank: [1] };
  if (ext === "pdf") { const pages = await pdf(buf); return { pages, blank: pages.flatMap((t, i) => (isBlank(t) ? [i + 1] : [])) }; }
  if (OFFICE.has(ext)) return { pages: office(buf, ext).map(tidy), blank: [] };
  const s = buf[0] === 0xff && buf[1] === 0xfe ? buf.toString("utf16le") : buf.toString("utf8");
  if (ext === "md" && /^privacy:\s*"?local/im.test(s.slice(0, 600))) return { pages: [], blank: [] };
  return { pages: [tidy(ext.startsWith("htm") ? web(s) : ext === "rtf" ? rtf(s) : s)], blank: [] };
}

// ---- scans: Organizer reads them and keeps the words in a folder that Kula and Ondah may read too (contract v1) ----

export const ocrRoot = () => process.env.SHARED_OCR_ROOT ?? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "SharedOCR");
async function scanned(sha) {
  if (!/^[0-9a-f]{64}$/.test(sha ?? "")) return null;
  const file = path.join(ocrRoot(), "v1", sha.slice(0, 2), `${sha}.json`);
  try {
    const e = JSON.parse(await fsp.readFile(file, "utf8"));
    if (e.v !== 1 || e.sha256 !== sha || typeof e.pages !== "object") return null;
    // A hit keeps it from being thrown away, as the contract asks.
    const t = new Date(); await fsp.utimes(file, t, t).catch(() => {});
    return new Map(Object.entries(e.pages).filter(([n]) => /^[1-9]\d*$/.test(n)).map(([n, p]) => [Number(n), tidy(String(p?.text ?? "")).slice(0, PAGE)]));
  } catch { return null; }
}
export async function hub() {
  try {
    const { port } = JSON.parse(await fsp.readFile(path.join(ocrRoot(), "hub.json"), "utf8"));
    if (!Number.isInteger(port)) return null;
    const at = `http://127.0.0.1:${port}`, is = await (await fetch(`${at}/api/ping`, { signal: AbortSignal.timeout(2000) })).json();
    return is.app === "organizer" ? at : null;
  } catch { return null; }
}

const onBattery = () => new Promise((ok) => {
  if (process.platform !== "win32") return ok(false);
  execFile(path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_Battery | Select-Object -First 1).BatteryStatus"], { windowsHide: true, timeout: 20_000 }, (_e, out) => ok(String(out).trim() === "1"));
});

export class Reader {
  constructor(db, { battery = onBattery, find = hub, pace = 1, now = () => Date.now(), stopped = () => false } = {}) { Object.assign(this, { db, battery, find, pace, now, stopped }); }
  meta(key, value) { this.db.prepare("INSERT INTO meta VALUES (?, ?) ON CONFLICT DO UPDATE SET value = excluded.value").run(key, String(value)); }
  #all(work) { this.db.exec("BEGIN IMMEDIATE"); try { work(); this.db.exec("COMMIT"); } catch (e) { this.db.exec("ROLLBACK"); throw e; } }
  #drop(id) { this.db.prepare("DELETE FROM words WHERE rowid IN (SELECT id FROM page WHERE file = ?)").run(id); this.db.prepare("DELETE FROM page WHERE file = ?").run(id); }
  #keep(id, pages) { const p = this.db.prepare("INSERT INTO page (file, page, scan) VALUES (?, ?, ?)"), w = this.db.prepare("INSERT INTO words (rowid, text) VALUES (?, ?)"); let left = LONG * 5; for (const { n, text, scan } of pages) if (text && left > 0) { left -= text.length; w.run(p.run(id, n, Number(scan)).lastInsertRowid, text); } }

  /** What is there now. Only what is new or changed gets read again. [only] looks in some folders and leaves the rest as it is. */
  async walk(roots, only = null) {
    const stamp = this.now(), dirs = [...(only ?? roots)], done = new Set(), db = this.db;
    const get = db.prepare("SELECT id, size, time FROM files WHERE path = ?"), seen = db.prepare("UPDATE files SET seen = ? WHERE id = ?"), change = db.prepare("UPDATE files SET size = ?, time = ?, state = ?, sha = NULL, asked = 0, seen = ? WHERE id = ?"), add = db.prepare("INSERT INTO files (path, name, plain, tight, folder, ext, dir, size, time, state, seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    let count = 0;
    const put = [];
    const flush = () => { this.#all(() => { for (const f of put) {
      const had = get.get(f.path);
      if (!had) add.run(f.path, f.name, plain(f.name), tight(f.name), path.dirname(f.path), f.ext, Number(f.dir), f.size, f.time, f.state, stamp);
      else if (!f.dir && (had.size !== f.size || had.time !== f.time)) { this.#drop(had.id); change.run(f.size, f.time, f.state, stamp, had.id); } else seen.run(stamp, had.id);
    } }); put.length = 0; };
    while (dirs.length && count < MOST && !this.stopped()) {
      const dir = dirs.pop(), key = path.resolve(dir).toLowerCase();
      if (done.has(key)) continue; done.add(key);
      let all; try { all = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
      const files = all.filter((e) => e.isFile() && !JUNK.test(e.name));
      for (const e of all) if (e.isDirectory() && !e.name.startsWith(".") && !SKIP.has(e.name.toLowerCase())) { const full = path.join(dir, e.name); dirs.push(full); put.push({ path: full, name: e.name, ext: "", dir: true, size: 0, time: 0, state: NONE }); count++; }
      for (let i = 0; i < files.length; i += 24) for (const f of await Promise.all(files.slice(i, i + 24).map(async (e) => {
        const full = path.join(dir, e.name), s = await fsp.stat(full).catch(() => null), ext = path.extname(e.name).slice(1).toLowerCase();
        if (!s) return null;
        // A file that is only in the cloud takes no room here. Reading it would download it.
        const away = process.platform === "win32" && s.blocks === 0 && (s.size > 4096 || /onedrive|google drive|dropbox|icloud/i.test(full));
        return { path: full, name: e.name, ext, dir: false, size: s.size, time: Math.round(s.mtimeMs), state: !away && wants(full, ext, s.size) ? TODO : NONE };
      }))) if (f) { put.push(f); count++; }
      if (put.length > 400) { flush(); this.meta("busy", this.now()); await rest(20 * this.pace); }
    }
    flush();
    if (this.stopped()) return;
    // Gone from the folders that were looked through.
    const under = (only ?? roots).map((r) => `${path.resolve(r)}${path.sep}`.toLowerCase()), whole = !only && count < MOST;
    const old = db.prepare("SELECT id, path FROM files WHERE seen < ?").all(stamp).filter((r) => whole || under.some((u) => r.path.toLowerCase().startsWith(u)));
    for (let i = 0; i < old.length; i += 200) { this.#all(() => { for (const r of old.slice(i, i + 200)) { this.#drop(r.id); db.prepare("DELETE FROM files WHERE id = ?").run(r.id); } }); await rest(5 * this.pace); }
    if (!only) this.meta("looked", this.now());
  }

  /** The words of what is new, newest first. */
  async read({ fast = false } = {}) {
    const next = this.db.prepare("SELECT id, path, ext, size, time FROM files WHERE state = 0 ORDER BY time DESC LIMIT 40");
    let powered = 0;
    for (let some; (some = next.all()).length && !this.stopped();) for (const f of some) {
      if (this.stopped()) return;
      if (this.now() - powered > 180_000) { powered = this.now(); const low = await this.battery(); this.meta("battery", Number(low)); if (low && !fast) return; }
      const from = this.now();
      let state = READ, sha = null, pages = [];
      try {
        const buf = await fsp.readFile(f.path);
        sha = crypto.createHash("sha256").update(buf).digest("hex");
        const got = await readFile(buf, f.ext), had = got.blank.length ? await scanned(sha) : null, blank = new Set(got.blank);
        pages = got.pages.map((text, i) => ({ n: i + 1, text: blank.has(i + 1) && had?.get(i + 1) ? `${text}\n${had.get(i + 1)}` : text, scan: blank.has(i + 1) }));
        if (got.blank.some((n) => !had?.has(n))) state = SCAN;
      } catch { state = NONE; }
      this.#all(() => { this.#drop(f.id); this.#keep(f.id, pages); this.db.prepare("UPDATE files SET state = ?, sha = ? WHERE id = ?").run(state, sha, f.id); });
      this.meta("busy", this.now());
      await rest(Math.min(4000, Math.max(8, this.now() - from)) * this.pace);
    }
  }

  /** Scans: takes what Organizer has read since, and asks it to read the rest. */
  async scans() {
    const at = await this.find();
    this.meta("hub", Number(Boolean(at)));
    const all = this.db.prepare("SELECT id, path, sha, asked FROM files WHERE state = 2 ORDER BY time DESC").all(), ask = [];
    for (const f of all) {
      if (this.stopped()) return;
      const got = await scanned(f.sha);
      if (got) {
        const old = this.db.prepare("SELECT p.id, p.page, p.scan, w.text FROM page p JOIN words w ON w.rowid = p.id WHERE p.file = ?").all(f.id), pages = new Map(old.map((p) => [p.page, { n: p.page, text: p.text, scan: Boolean(p.scan) }]));
        for (const [n, text] of got) if (!pages.has(n) || pages.get(n).scan) pages.set(n, { n, text, scan: true });
        this.#all(() => { this.#drop(f.id); this.#keep(f.id, [...pages.values()].sort((a, b) => a.n - b.n)); this.db.prepare("UPDATE files SET state = 1 WHERE id = ?").run(f.id); });
      } else if (this.now() - f.asked > 2 * 86_400_000) ask.push(f);
      await rest(2 * this.pace);
    }
    if (!at) return;
    for (let i = 0; i < ask.length && i < 2000; i += 100) {
      const some = ask.slice(i, i + 100);
      try { const r = await fetch(`${at}/api/ocr/enqueue`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ paths: some.map((f) => f.path), priority: 1, from: "ondah" }), signal: AbortSignal.timeout(20_000) }); if (!r.ok) return; } catch { return; }
      this.#all(() => { for (const f of some) this.db.prepare("UPDATE files SET asked = ? WHERE id = ?").run(this.now(), f.id); });
    }
  }
}

/** Started by the helper, which says where to look. When the helper goes, this goes too. */
export async function main() {
  let stop = false; const lines = [];
  process.stdin.on("data", (d) => lines.push(d)); process.stdin.on("end", () => { stop = true; setTimeout(() => process.exit(0), 3000).unref(); });
  while (!Buffer.concat(lines).includes(10)) { if (stop) return; await rest(20); }
  const { roots, only } = JSON.parse(Buffer.concat(lines).toString("utf8").split("\n")[0]);
  try { os.setPriority(os.constants.priority.PRIORITY_LOW); } catch { /* it still rests */ }
  const db = await openLibrary(undefined, { write: true });
  if (!db) return process.exit(0);
  const r = new Reader(db, { stopped: () => stop });
  try { await r.walk(roots, only); await r.read({ fast: Boolean(only) }); await r.scans(); r.meta("busy", 0); if (!only) db.exec("PRAGMA optimize; PRAGMA wal_checkpoint(TRUNCATE);"); } finally { db.close(); process.exit(0); }
}
