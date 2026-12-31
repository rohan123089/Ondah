// One settings file holds everything about the person. Nothing about anyone is in the code.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { cleanLink } from "./calendar.mjs";
import { Problem } from "./vault.mjs";

export const folder = () => process.env.ONDAH_HOME || path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), "Ondah");
const START = { port: 47615, key: "", notes: "", name: "", examWord: "exam", studyMinutes: 25, sites: [], calendars: [], studyApp: "", slowAfter: 0, leaveAlone: [], chrome: false, studyPages: [], welcomed: false, lookOff: [], lookAlso: [] };

export class Settings {
  #file = path.join(folder(), "settings.json");
  #all = { ...START };

  async load() {
    try {
      const had = JSON.parse((await fs.readFile(this.#file, "utf8")).replace(/^\uFEFF/, ""));
      // Whoever already set things up before the first questions existed isn't asked them again.
      this.#all = { ...START, welcomed: Boolean(had.name || had.sites?.length || had.calendars?.length), ...had };
    }
    catch (e) { if (e.code !== "ENOENT") throw new Error(`The settings file can't be read: ${this.#file}`); }
    if (!this.#all.key) { this.#all.key = crypto.randomBytes(24).toString("hex"); await this.#save(); }
    return this;
  }
  async #save() {
    await fs.mkdir(path.dirname(this.#file), { recursive: true });
    await fs.writeFile(`${this.#file}.tmp`, `${JSON.stringify(this.#all, null, 2)}\n`, { mode: 0o600 });
    await fs.rename(`${this.#file}.tmp`, this.#file);
  }
  get all() { return this.#all; }

  /** What the screens may see. A calendar's private link stays here; they only get its number and where it is from. */
  get shown() {
    const { name, examWord, studyMinutes, sites, calendars, studyApp, welcomed } = this.#all;
    return { name, examWord, studyMinutes, sites, studyApp, welcomed, calendars: calendars.map((c, i) => ({ id: i, from: new URL(c).host.replace(/^www\./, "") })) };
  }

  async change(want) {
    const next = { ...this.#all };
    if ("name" in want) next.name = String(want.name).trim().slice(0, 60);
    if ("examWord" in want) next.examWord = String(want.examWord).trim().slice(0, 40);
    if ("studyMinutes" in want) {
      const n = Math.round(Number(want.studyMinutes));
      if (!(n >= 5 && n <= 180)) throw new Problem("Pick between 5 and 180 minutes.", 400);
      next.studyMinutes = n;
    }
    if ("sites" in want) {
      if (!Array.isArray(want.sites) || want.sites.length > 40) throw new Problem("Those sites can't be saved.", 400);
      next.sites = want.sites.map(site);
    }
    if ("studyApp" in want) next.studyApp = String(want.studyApp ?? "").slice(0, 400);
    if ("slowAfter" in want) { if (![0, 15, 30, 60].includes(want.slowAfter)) throw new Problem("Pick one of the times.", 400); next.slowAfter = want.slowAfter; }
    if (want.studyPages) next.studyPages = want.studyPages.map(String).slice(0, 200);
    if (typeof want.welcomed === "boolean") next.welcomed = want.welcomed;
    for (const k of ["lookOff", "lookAlso"]) if (Array.isArray(want[k])) next[k] = [...new Set(want[k].map((p) => String(p).trim()).filter((p) => path.isAbsolute(p)).map((p) => path.resolve(p)))].slice(0, 200);
    if (want.chrome === true) next.chrome = true;
    if ("alone" in want) {
      if (!Array.isArray(want.alone) || want.alone.length > 200) throw new Problem("Those apps can't be saved.", 400);
      next.leaveAlone = [...new Map(want.alone.filter((a) => typeof a?.path === "string" && a.path).map((a) => { const p = a.path.toLowerCase().slice(0, 500); return [p, { path: p, name: String(a.name ?? "").trim().slice(0, 60) || p.split("\\").at(-1) }]; })).values()];
    }
    if (want.addCalendar) {
      const link = cleanLink(want.addCalendar);
      if (!link) throw new Problem("That isn't a calendar link. It should start with https.", 400);
      next.calendars = [...new Set([...next.calendars, link])];
    }
    if (Number.isInteger(want.dropCalendar)) next.calendars = next.calendars.filter((_, i) => i !== want.dropCalendar);
    if (want.notes) next.notes = String(want.notes);
    this.#all = next;
    await this.#save();
  }
}

/** "canvas.edu" is enough: it gets https, and a name from its address when none is given. */
export function site({ name = "", url = "", study = false }) {
  let u;
  try { u = new URL(/^[a-z][a-z\d+.-]*:/i.test(String(url).trim()) && !/^[\w.-]+:\d+/.test(String(url).trim()) ? String(url).trim() : `https://${String(url).trim()}`); } catch { u = null; }
  if (!u || !["http:", "https:"].includes(u.protocol) || !(u.hostname.includes(".") || u.hostname === "localhost")) throw new Problem("That address doesn't look right. Try something like canvas.edu.", 400);
  const plain = u.hostname.replace(/^www\./, "").split(".");
  const own = plain.length > 2 && plain[0].length < 4 ? plain[1] : plain[0];
  return { name: String(name).trim().slice(0, 40) || own.charAt(0).toUpperCase() + own.slice(1), url: u.href, ...(study === true ? { study: true } : {}) };
}
