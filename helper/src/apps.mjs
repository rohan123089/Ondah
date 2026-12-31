// Your own apps from the notes folder, such as Understory: a folder with an HTML page and a space.md that names it. Kula shows the
// same folders; here they open in a window of their own, also when Kula is closed. The page gets what Kula gives it
// (electron/folderApps.cjs): files inside its own folder, and nothing else.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { isoDay } from "./kula.mjs";
import { folder } from "./settings.mjs";
import { Problem } from "./vault.mjs";

const TYPES = { html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json; charset=utf-8", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", txt: "text/plain; charset=utf-8", md: "text/markdown; charset=utf-8", csv: "text/csv; charset=utf-8" };
const OPENS = /\.(pdf|md|markdown|txt|html?|json|csv|png|jpe?g|gif|webp|svg|mp3|mp4|webm|wav)$/i;
const SKIP = /^[._]|^node_modules$|backup|^templates?$/i;
const READ = 8 * 1024 * 1024, WRITE = 4 * 1024 * 1024, FRESH = 5 * 60_000;

/** A path inside a folder, or an error. Links that lead out of it count as outside. */
async function inside(root, rel) {
  const clean = String(rel ?? "").replaceAll("\\", "/").replace(/^\/+/, "");
  if (!clean || clean.split("/").some((p) => !p || p === "." || p === ".." || /[:\0]/.test(p))) throw new Problem("That path isn't allowed.", 400);
  const real = await fs.realpath(root), at = path.join(real, ...clean.split("/"));
  const there = await fs.realpath(at).catch(async () => path.join(await fs.realpath(path.dirname(at)).catch(() => { throw new Problem("That isn't there.", 404); }), path.basename(at)));
  if (there !== real && !there.startsWith(real + path.sep)) throw new Problem("That is outside the app's folder.", 403);
  return there;
}

function front(text) {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const of = (k) => new RegExp(`^${k}:[ \\t]*["']?([^\\n"']*)`, "im").exec(m?.[1] ?? "")?.[1].trim() ?? "";
  return { type: of("type").toLowerCase(), view: of("view").replaceAll("\\", "/"), name: of("name") || of("title"), needs: of("needs") };
}

export class Apps {
  #list = []; #at = 0; #asking = null; #busy = new Map(); #server = null; #port = 0;
  /** [notes] gives the notes folder, [open] opens a file, [show] opens a window on an address. */
  constructor({ key, notes, open, show, dir = folder(), now = () => new Date(), own = [] }) { Object.assign(this, { key, notes, open, show, dir, now, own }); }

  #token(rel) { return crypto.createHmac("sha256", this.key).update(`app:${rel}`).digest("hex").slice(0, 32); }

  async list() {
    if (Date.now() - this.#at < FRESH) return this.#list;
    return (this.#asking ??= this.#look().finally(() => { this.#asking = null; }));
  }
  async #look() {
    const root = path.resolve(this.notes()), found = [];
    const walk = async (dir, deep) => {
      const all = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
      if (all.some((e) => e.isFile() && e.name.toLowerCase() === "space.md")) {
        try {
          const about = front(await fs.readFile(path.join(dir, all.find((e) => e.name.toLowerCase() === "space.md").name), "utf8"));
          if (about.type === "space" && /\.html?$/i.test(about.view)) {
            const page = (await fs.readFile(await inside(dir, about.view), "utf8")).slice(0, 20_000);
            const title = /<title[^>]*>([^<]*)</i.exec(page)?.[1].replace(/&amp;/g, "&").split(/\s[|·–—-]\s/)[0].trim();
            const rel = path.relative(root, dir).split(path.sep).join("/");
            // Kula's shared question record is only kept by Kula.
            found.push({ rel, name: (about.name || title || path.basename(dir)).slice(0, 60), view: about.view, inKula: /\b(progress|practice-index)\b/.test(about.needs), dir });
          }
        } catch { /* a page that isn't there is no app */ }
        return;
      }
      if (deep < 5) for (const e of all) if (e.isDirectory() && !SKIP.test(e.name)) await walk(path.join(dir, e.name), deep + 1);
    };
    await walk(root, 0);
    this.#at = Date.now();
    return (this.#list = [...this.own, ...found].sort((a, b) => a.name.localeCompare(b.name)));
  }
  async shown() { return (await this.list()).map(({ rel, name, inKula }) => ({ rel, name, inKula })); }

  /** The one that belongs to studying: what you chose, or else the one that says so itself. */
  async forStudy(chosen) {
    if (chosen === "none") return null;
    const can = (await this.shown()).filter((a) => !a.inKula && !this.own.some((o) => o.rel === a.rel));
    return can.find((a) => a.rel === chosen) ?? (chosen ? null : can.find((a) => /study/i.test(`${a.rel} ${a.name}`)) ?? null);
  }

  async start(rel) {
    const app = (await this.list()).find((a) => a.rel === rel);
    if (!app) throw new Problem("That app is no longer there.", 404);
    if (app.inKula) throw new Problem(`${app.name} keeps its answers in Kula, so open it there.`);
    if (!this.#port) throw new Problem("Apps can't be shown right now. Restart the laptop, then try again.", 503);
    // An address of its own for each app, so none can see another's things or Ondah's.
    await this.show(`http://${this.#token(rel)}.localhost:${this.#port}/${(app.view ?? "").split("/").map(encodeURIComponent).join("/")}`);
    return { name: app.name };
  }

  listen(port) {
    this.#server = http.createServer((q, r) => this.#answer(q, r));
    this.#server.on("error", (e) => { this.#port = 0; console.error(`Apps can't be shown: ${e.code}`); });
    return new Promise((ok) => { this.#server.listen(port, "127.0.0.1", () => { this.#port = this.#server.address().port; ok(this.#port); }); this.#server.once("error", () => ok(0)); });
  }
  close() { this.#server?.close(); }

  async #answer(req, res) {
    const send = (status, body, type = TYPES.json) => { res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "SAMEORIGIN" }); res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
    try {
      const m = /^([0-9a-f]{32})\.localhost:(\d+)$/.exec(req.headers.host ?? "");
      const app = m && Number(m[2]) === this.#port && (await this.list()).find((a) => !a.inKula && this.#token(a.rel) === m[1]);
      if (!app) return send(404, "Not here.", TYPES.txt);
      const url = new URL(req.url, `http://${req.headers.host}`), at = decodeURIComponent(url.pathname);
      if (app.html && req.method === "GET") return at === "/" ? send(200, app.html(), TYPES.html) : send(404, "Not here.", TYPES.txt);
      if (req.method === "GET" && !at.startsWith("/api/") && !at.startsWith("/__ondah/")) {
        const file = await inside(app.dir, at === "/" ? app.view : at), st = await fs.stat(file).catch(() => null);
        if (!st?.isFile()) return send(404, "Not here.", TYPES.txt);
        if (st.size > READ) return send(413, "Too large.", TYPES.txt);
        const kind = path.extname(file).slice(1).toLowerCase(), body = await fs.readFile(file);
        return send(200, /^html?$/.test(kind) ? withBridge(body.toString("utf8")) : body, TYPES[kind] ?? "application/octet-stream");
      }
      // Only the page itself may ask for more than its files.
      if (req.headers.origin ? req.headers.origin !== `http://${req.headers.host}` : req.method !== "GET" || !["same-origin", undefined].includes(req.headers["sec-fetch-site"])) return send(403, { error: "Not from here." });
      let body = {};
      if (req.method === "POST") {
        let text = ""; req.setEncoding("utf8");
        for await (const piece of req) { text += piece; if (text.length > WRITE + 100_000) throw new Problem("That is too long.", 413); }
        body = JSON.parse(text || "{}");
        if (!body || typeof body !== "object") throw new Problem("That couldn't be read.", 400);
      }
      if (app.html) return send(200, await app.do(at, body));
      send(200, await this.#do(app, `${req.method} ${at}`, body));
    } catch (e) {
      if (!(e instanceof Problem) && !(e instanceof SyntaxError) && e.code !== "ENOENT") console.error(e);
      if (!res.headersSent) send(e.status ?? (e instanceof SyntaxError ? 400 : e.code === "ENOENT" ? 404 : 500), { error: e instanceof Problem ? e.message : "That didn't work." });
    }
  }

  async #do(app, what, b) {
    const state = async () => { try { return JSON.parse((await this.#read(app, "state.json")).text || "{}"); } catch (e) { if (e.code === "ENOENT") return {}; throw e instanceof SyntaxError ? new Problem("state.json can't be read, so it was left alone.") : e; } };
    // One change after another, so two ticks at once are both kept.
    const change = (edit) => this.#turn(app.rel, async () => { const s = await state(); edit(s); s.updated = isoDay(this.now()); s.updatedBy = "ondah"; await this.#write(app, "state.json", `${JSON.stringify(s, null, 2)}\n`); return { ok: true }; });
    const plain = (v) => typeof v === "string" && v !== "" && !["__proto__", "constructor", "prototype"].includes(v);
    switch (what) {
      case "POST /__ondah/read": return this.#read(app, b.rel);
      case "POST /__ondah/write": return this.#turn(app.rel, () => this.#write(app, b.rel, String(b.text ?? "")));
      case "POST /__ondah/list": return { entries: await this.#entries(app, b.rel) };
      case "POST /__ondah/open": case "POST /api/open": return this.#open(app, b.rel);
      // What Understory asks its own small helper.
      case "GET /api/state": return { ok: true, state: await state() };
      case "GET /api/files": return this.#read(app, "helper-files.json").then((r) => JSON.parse(r.text), () => ({ scannedAt: null, courses: {} }));
      case "POST /api/set": if (!plain(b.unit) || !plain(b.field)) throw new Problem("That can't be saved.", 400);
        return change((s) => { s.lectures ??= {}; s.lectures[b.unit] = { ...s.lectures[b.unit], [b.field]: b.value }; });
      case "POST /api/log": if (typeof b.text !== "string") throw new Problem("That can't be saved.", 400);
        return change((s) => { s.log = [...(Array.isArray(s.log) ? s.log : []), { at: b.at, text: b.text }].slice(-2000); });
      default: throw new Problem("Ondah doesn't know that.", 404);
    }
  }
  #turn(name, work) { const next = (this.#busy.get(name) ?? Promise.resolve()).catch(() => {}).then(work); this.#busy.set(name, next); return next; }

  async #read(app, rel) {
    const file = await inside(app.dir, rel), st = await fs.stat(file);
    if (!st.isFile() || st.size > READ) throw new Problem("That file can't be read.", 400);
    return { text: (await fs.readFile(file, "utf8")).replace(/^\uFEFF/, ""), mtimeMs: st.mtimeMs };
  }
  async #write(app, rel, text) {
    if (Buffer.byteLength(text) > WRITE) throw new Problem("That is too long.", 413);
    const file = await inside(app.dir, rel);
    await this.#keepOld(app, file);
    await fs.writeFile(`${file}.ondah-tmp`, text);
    await fs.rename(`${file}.ondah-tmp`, file);
    return { ok: true, mtimeMs: (await fs.stat(file)).mtimeMs };
  }
  /** How each file was before its first change of the day, for two weeks. */
  async #keepOld(app, file) {
    const all = path.join(this.dir, "apps-before", this.#token(app.rel).slice(0, 12)), day = isoDay(this.now());
    const to = path.join(all, day, path.relative(await fs.realpath(app.dir), file));
    try {
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.copyFile(file, to, fs.constants.COPYFILE_EXCL);
      const days = (await fs.readdir(all)).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort();
      for (const d of days.slice(0, -14)) await fs.rm(path.join(all, d), { recursive: true, force: true });
    } catch (e) { if (!["ENOENT", "EEXIST"].includes(e.code)) throw e; }
  }
  async #entries(app, rel) {
    const dir = rel ? await inside(app.dir, rel) : await fs.realpath(app.dir), out = [];
    for (const e of (await fs.readdir(dir)).filter((n) => !n.startsWith(".")).slice(0, 2000)) {
      const st = await fs.stat(path.join(dir, e)).catch(() => null);
      if (st) out.push({ name: e, rel: rel ? `${String(rel).replaceAll("\\", "/")}/${e}` : e, isDir: st.isDirectory(), size: st.isFile() ? st.size : 0, mtimeMs: st.mtimeMs });
    }
    return out;
  }
  /** Files in its folder, or named from the top of the notes, as Understory's index does. */
  async #open(app, rel) {
    let file;
    for (const root of [app.dir, path.resolve(this.notes())]) { const f = await inside(root, rel).catch(() => null); if (f && (await fs.stat(f).catch(() => null))?.isFile()) { file = f; break; } }
    if (!file) throw new Problem("That file is no longer there.", 404);
    if (!OPENS.test(file)) throw new Problem("That kind of file can't be opened from here.", 400);
    await this.open(file);
    return { ok: true };
  }
}

const BRIDGE = `<script data-kula-bridge="1">(function(){
  function call(op,args){return fetch("/__ondah/"+op,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(args||{})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||"bridge failed");return j;});});}
  function kulaOnly(){return Promise.reject(new Error("That needs Kula."));}
  var B=window.kulaBridge={read:function(rel){return call("read",{rel:rel});},write:function(rel,text){return call("write",{rel:rel,text:text});},list:function(rel){return call("list",{rel:rel||""});},open:function(rel){return call("open",{rel:rel});},
    practiceIndex:kulaOnly,practiceTidyPlan:kulaOnly,practiceTidyApply:kulaOnly,studyOpen:kulaOnly,progressAll:kulaOnly,progressRev:kulaOnly,progressRecord:kulaOnly,progressClear:kulaOnly};
  window.kula={version:1,questions:kulaOnly,study:kulaOnly,progress:{all:kulaOnly,record:kulaOnly,clear:kulaOnly,onChange:function(){return function(){};}},
    store:function(name){var rel=String(name||"app").replace(/[^A-Za-z0-9_-]/g,"")+".json";return{get:function(){return B.read(rel).then(function(r){return JSON.parse(r.text||"null");}).catch(function(){return null;});},set:function(v){return B.write(rel,JSON.stringify(v));}};},
    read:B.read,write:B.write,list:B.list,open:B.open};
})();</script>`;
function withBridge(html) {
  for (const tag of [/<head[^>]*>/i, /<html[^>]*>/i]) if (tag.test(html)) return html.replace(tag, (m) => m + BRIDGE);
  return BRIDGE + html;
}
