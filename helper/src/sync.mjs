// Keeps Keep, Inbox, Todo and Read the same as on your phone, through Kula's online copy, also while Kula is closed.
// The engine is Kula's own (kula-sync/). Kula may sync the same folder at the same time; both end at the same files.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import cardSync from "./kula-sync/cardSync.cjs";
import clientLib from "./kula-sync/client.cjs";
import keysLib from "./kula-sync/keys.cjs";
import { folder } from "./settings.mjs";
import { Problem } from "./vault.mjs";

const EVERY = 60_000, SOON = 700;

/** Reads the code from Kula's "Pair phone or another computer", alone or among its other parts. The same as calm ports. */
export function readCode(text) {
  const lines = String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const at = lines.findIndex((l) => l.toLowerCase() === "kula-cloud-v1");
  if (at < 0) throw new Problem(lines.some((l) => /^kula-/i.test(l)) ? "This code has no online copy in it. In Kula, set up Online copy first, then copy the code again." : "That isn't a Kula code. Copy all of it, from the first line to the last.", 400);
  const end = lines.indexOf("~~~", at);
  const [recovery, url, token] = lines.slice(at + 1, end < 0 ? undefined : end);
  if (!token) throw new Problem("Part of the code is missing. Copy all of it.", 400);
  if (!/^https:\/\//i.test(url)) throw new Problem("The address in this code isn't secure, so it won't be used.", 400);
  let master;
  try { master = keysLib.fromRecovery(recovery); } catch { throw new Problem("The key in this code doesn't read right. Copy it again.", 400); }
  return { url: url.replace(/\/+$/, ""), token, keys: { files: keysLib.deriveAll(master).files } };
}

/** On Windows the code is locked to your sign-in, the way Windows locks saved passwords. */
const lock = {
  async run(how, text) {
    if (process.platform !== "win32") return text;
    const ps = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const script = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${how}($b,$null,'CurrentUser'))`;
    return new Promise((ok, no) => {
      const p = execFile(ps, ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 30_000 }, (e, out) => (e ? no(new Error("Windows couldn't lock the code.")) : ok(out.trim())));
      p.stdin.end(text);
    });
  },
  async seal(text) { return this.run("Protect", Buffer.from(text).toString("base64")); },
  async open(sealed) { return Buffer.from(await this.run("Unprotect", sealed), "base64").toString(); },
};

/** What Kula itself last knew: which folder it syncs, and when it last did. */
export function kulaState(home = process.env.APPDATA || path.join(os.homedir(), ".config")) {
  for (const name of ["Kula", "chrome_like_offline_pdf_editor_with_ocr"]) {
    const file = path.join(home, name, "cloud-vault", "card-sync.json");
    try { return { state: JSON.parse(fs.readFileSync(file, "utf8")), at: Math.round(fs.statSync(file).mtimeMs) }; } catch { /* not there, or not readable right now */ }
  }
  return null;
}
const same = (a, b) => { const n = (p) => path.resolve(p).replace(/[\\/]+$/, ""); return process.platform === "win32" ? n(a).toLowerCase() === n(b).toLowerCase() : n(a) === n(b); };

function problem(e) {
  const m = String(e?.message ?? e);
  if (/-> 40[13]/.test(m)) return "The online copy no longer accepts this laptop. Connect again.";
  if (/^Stopping:|^Eight devices/.test(m)) return m;
  if (/->|didn't answer/.test(m)) return "The online copy had a problem just now. It will try again.";
  if (/fetch failed|network|ENOTFOUND|ECONN/i.test(m)) return "No connection just now. It will try again.";
  return "Syncing stopped. It will try again.";
}

/**
 * After a round that broke off. The engine marks changes as sent just before it sends them, so without this an edit made offline
 * would look sent, and lose to another device's edit of the same note instead of being combined with it.
 */
export function mend(before, state) {
  for (const rel of new Set([...Object.keys(before.mine), ...Object.keys(state.mine)])) {
    if (state.seen[rel] === before.seen[rel]) { if (before.mine[rel] === undefined) delete state.mine[rel]; else state.mine[rel] = before.mine[rel]; }
    // Something did arrive for it. The others must learn that what is here now was made knowing theirs.
    else if (state.ledger[rel] && !state.ledger[rel].hist?.includes(state.seen[rel])) state.ledger[rel] = { ...state.ledger[rel], hist: [state.seen[rel], ...(state.ledger[rel].hist ?? [])] };
  }
}

export class Sync {
  #file = path.join(folder(), "sync.json");
  #state = path.join(folder(), "sync-state.json");
  #code = null; #busy = null; #next = null; #soon = 0; #every = 0; #watching = [];
  #stopped = false; #error = ""; #since = 0; #ok = 0;
  constructor(settings, { client = clientLib.createClient, locker = lock, kula = kulaState } = {}) { Object.assign(this, { settings, client, locker, kula }); }

  get #root() { return this.settings.all.notes ? path.resolve(this.settings.all.notes) : ""; }

  async load() {
    let saved;
    try { saved = JSON.parse(fs.readFileSync(this.#file, "utf8")); } catch { return this; }
    this.#ok = saved.ok ?? 0;
    try { this.#code = readCode(await this.locker.open(saved.code)); this.#start(); }
    catch { this.#fail("The saved code can't be opened any more. Connect again."); }
    return this;
  }
  #fail(words) { if (!this.#error) this.#since = Date.now(); this.#error = words; }

  /** For the screens. Without a connection of its own, it says when Kula last synced. */
  get shown() {
    const kula = this.#code ? null : this.kula();
    const elsewhere = kula?.state?.root && this.#root && !same(kula.state.root, this.#root) ? kula.state.root : "";
    return { on: Boolean(this.#code), last: this.#code ? this.#ok : kula?.at ?? 0, ...(this.#error ? { problem: this.#error, since: this.#since } : {}), ...(elsewhere ? { elsewhere } : {}) };
  }

  /** The code is tried before it is kept. */
  async pair(text) {
    const code = readCode(text);
    if (!this.#root) throw new Problem("Ondah doesn't know where your notes are yet. Run install.ps1 again.", 503);
    const kula = this.kula();
    if (kula?.state?.root && !same(kula.state.root, this.#root)) throw new Problem(`Kula syncs another folder: ${kula.state.root}. Run install.ps1 with -Notes and that folder first.`);
    try { await this.client(code).status(); }
    catch (e) { throw new Problem(/-> 40[13]/.test(String(e?.message)) ? "The online copy didn't accept this code. Copy a new one in Kula." : "The online copy couldn't be reached. Check the internet and try again."); }
    const sealed = await this.locker.seal(text);
    await this.stop();
    // What Kula knew about this folder comes along, so a note deleted on the phone meanwhile doesn't come back.
    const old = cardSync.loadState(this.#state), k = kula?.state;
    const known = k?.root ? { mine: k.mine ?? {}, seen: k.seen ?? {}, ledger: k.ledger ?? {} } : { mine: {}, seen: {}, ledger: {} };
    cardSync.saveState(this.#state, { ...known, v: 2, uuid: old.uuid ?? crypto.randomUUID(), slot: -1, uploaded: {}, shaCache: {}, root: this.#root });
    fs.writeFileSync(this.#file, JSON.stringify({ code: sealed }), { mode: 0o600 });
    this.#code = code; this.#ok = 0; this.#error = "";
    this.#start();
    this.now(); // The first round can take a while, so nobody waits for it.
  }
  /** Stops syncing from here. Every note stays where it is. */
  async unpair() { await this.stop(); this.#code = null; this.#error = ""; this.#ok = 0; fs.rmSync(this.#file, { force: true }); }

  #start() {
    this.#stopped = false;
    this.#watch();
    this.#every = setInterval(() => { if (!this.#watching.length) this.#watch(); this.now(); }, EVERY); this.#every.unref?.();
    this.soon();
  }
  async stop() {
    clearInterval(this.#every); clearTimeout(this.#soon);
    for (const w of this.#watching) w.close();
    this.#watching = [];
    this.#stopped = true; await this.#next; await this.#busy;
  }
  #watch() {
    for (const r of cardSync.ROOTS) {
      try {
        const w = fs.watch(path.join(this.#root, r), { recursive: true }, (_, f) => { if (!f || cardSync.inScope(`${r}/${String(f).replaceAll("\\", "/")}`)) this.soon(); });
        w.on("error", () => { w.close(); this.#watching = this.#watching.filter((x) => x !== w); }); w.unref?.();
        this.#watching.push(w);
      } catch { /* the folder isn't there yet; the minute check covers it */ }
    }
  }
  /** Shortly: many changes in a row make one round. */
  soon() { if (!this.#code) return; clearTimeout(this.#soon); this.#soon = setTimeout(() => this.now(), SOON); this.#soon.unref?.(); }

  now() {
    if (!this.#code || this.#stopped) return Promise.resolve();
    // Something changed since the running round began, so one more follows it.
    if (this.#busy) return (this.#next ??= this.#busy.then(() => { this.#next = null; return this.now(); }));
    this.#busy = (async () => {
      const root = this.#root, state = cardSync.loadState(this.#state);
      let before = null, giveUp;
      // The engine takes "couldn't be read" for "nothing there" and would set one of two edits aside instead of combining them.
      // So a read that fails ends the round on the spot: the engine is left waiting, and nothing more is decided.
      const broken = new Promise((_, no) => { giveUp = no; });
      broken.catch(() => {});
      const c = this.client(this.#code);
      const careful = { putBlob: (...a) => c.putBlob(...a), getBlobOrNull: (id) => c.getBlobOrNull(id).catch((e) => { giveUp(e); return new Promise(() => {}); }) };
      try {
        // An unplugged drive must not read as "everything was deleted".
        if (!fs.existsSync(root)) throw new Error("Stopping: your notes folder can't be found.");
        if (state.root && !same(state.root, root)) Object.assign(state, { mine: {}, seen: {}, ledger: {}, shaCache: {} });
        state.root = root;
        before = { mine: { ...state.mine }, seen: { ...state.seen } };
        await Promise.race([broken, cardSync.runCardSync({ root, client: careful, keys: this.#code.keys, state })]);
        this.#ok = Date.now(); this.#error = "";
        try { const s = JSON.parse(fs.readFileSync(this.#file, "utf8")); if (this.#ok - (s.ok ?? 0) > 10 * 60_000) fs.writeFileSync(this.#file, JSON.stringify({ ...s, ok: this.#ok }), { mode: 0o600 }); } catch { /* only the time shown after a restart */ }
      } catch (e) { if (before) mend(before, state); this.#fail(problem(e)); }
      finally { try { cardSync.saveState(this.#state, state); } catch (e) { console.error(e.message); } }
    })().finally(() => { this.#busy = null; });
    return this.#busy;
  }
}
