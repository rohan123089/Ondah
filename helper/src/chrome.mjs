// The Ondah extension in Chrome (or Edge, Brave) asks here what to do and gets an answer the moment something changes.
// Tab titles stay in memory. They are never written down.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

/** Its id comes from the key in chrome/manifest.json, so nothing else may ask in its name. */
export const EXTENSION = "ggnkjojcbkgoinbgphjljalakbbikdao";
/** Opens only the extension's own door, never the notes. */
export const chromeKey = (key) => crypto.createHmac("sha256", key).update("chrome").digest("hex");
/** Signing in to a study site goes through these. */
const SIGN_IN = ["accounts.google.com", "login.microsoftonline.com", "127.0.0.1", "localhost"];
export const within = (host, sites) => sites.some((s) => host === s || host.endsWith(`.${s}`));

export class Chrome {
  #n = 1; #all = new Map(); #waiting = new Set(); #going = new Map();
  constructor({ now = () => Date.now(), hold = 20_000 } = {}) { this.now = now; this.hold = hold; }

  get there() { return [...this.#all.values()].some((b) => this.now() - b.seen < 45_000); }
  /** Something it needs to know has changed. */
  changed() { this.#n++; for (const go of [...this.#waiting]) go(); }

  async ask({ who, was, tabs, went }, state) {
    if (typeof who !== "string" || !/^[\w-]{8,60}$/.test(who)) return state();
    const b = this.#all.get(who) ?? { tabs: [], go: [] };
    b.seen = this.now();
    this.#all.set(who, b);
    if (Array.isArray(tabs)) b.tabs = tabs.slice(0, 400).filter((t) => Number.isInteger(t?.id) && /^https?:/.test(t.url)).map((t) => ({ id: `${who}:${t.id}`, title: String(t.title ?? "").slice(0, 200), url: String(t.url).slice(0, 2000), on: t.on === true, own: t.own === true }));
    for (const id of Array.isArray(went) ? went : []) { b.go = b.go.filter((g) => g !== id); this.#going.get(`${who}:${id}`)?.(); }
    if (was === this.#n && !b.go.length) await new Promise((ok) => {
      const done = () => { clearTimeout(t); this.#waiting.delete(done); ok(); }, t = setTimeout(done, this.hold);
      this.#waiting.add(done);
    });
    b.seen = this.now();
    return { ...state(), n: this.#n, go: [...b.go] };
  }

  get all() { return [...this.#all.values()].filter((b) => this.now() - b.seen < 45_000).flatMap((b) => b.tabs); }
  /** Tabs you could go to. The one already in front of its window is left out, since that window is in the list itself. */
  tabs(open = null) {
    return this.all.filter((t) => !t.on).map((t) => ({ id: t.id, title: t.title, host: new URL(t.url).hostname.replace(/^www\./, "") })).filter((t) => !open || within(t.host, open));
  }
  /** Asks Chrome to bring a tab forward, and waits until it did. */
  go(id) {
    const at = String(id).lastIndexOf(":"), b = this.#all.get(String(id).slice(0, at));
    if (!b || !b.tabs.some((t) => t.id === id)) return Promise.resolve(false);
    return new Promise((ok) => {
      const tab = Number(id.slice(at + 1)), done = (yes) => { clearTimeout(t); b.go = b.go.filter((g) => g !== tab); this.#going.delete(id); ok(yes); }, t = setTimeout(() => done(false), 4000);
      this.#going.set(id, () => done(true));
      b.go.push(tab);
      this.changed();
    });
  }
}

/** What may open while you study: your marked sites, signing in, and what you let through this once. Null means everything. */
export const closedTo = (study) => { const hosts = study.hosts; return hosts?.length ? [...new Set([...hosts, ...SIGN_IN])] : null; };

/** Chrome loads the extension from this folder, which stays in one place when Ondah is updated. */
export async function putExtension(from, to, { port, key, version }) {
  await fs.mkdir(to, { recursive: true });
  for (const name of await fs.readdir(from)) {
    const next = await fs.readFile(path.join(from, name)), had = await fs.readFile(path.join(to, name)).catch(() => null);
    if (!had?.equals(next)) await fs.writeFile(path.join(to, name), next);
  }
  await fs.writeFile(path.join(to, "here.json"), JSON.stringify({ port, key: chromeKey(key), version }), { mode: 0o600 });
}
