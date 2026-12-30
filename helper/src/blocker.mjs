// Turns Focuser's block list for studying on and off. Focuser does the blocking; without it nothing is blocked.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const LIST = "Ondah study";
const CLOSES = "block_unsupported_browsers";
/** Signing in to an allowed site goes through these. */
const SIGN_IN = ["accounts.google.com", "login.microsoftonline.com", "127.0.0.1", "localhost"];
const run = promisify(execFile);

export function findFocuser() {
  const { LOCALAPPDATA = "", ProgramFiles = "" } = process.env;
  return [path.join(LOCALAPPDATA, "Focuser"), path.join(LOCALAPPDATA, "Programs", "Focuser"), path.join(ProgramFiles, "Focuser")]
    .map((d) => path.join(d, "focuser-cli.exe")).find((f) => path.isAbsolute(f) && fs.existsSync(f)) ?? "";
}

export class Blocker {
  /** [extra] goes before every command. The tests use it to point at a scratch list. */
  constructor(find = findFocuser, extra = []) { this.find = find; this.extra = extra; }

  get there() { return Boolean(this.find()); }

  async #ask(...args) {
    const { stdout } = await run(this.find(), ["--json", ...this.extra, ...args], { timeout: 15_000, windowsHide: true });
    return JSON.parse(stdout).data;
  }
  async #list() { return (await this.#ask("list", "ls")).find((l) => l.name === LIST); }

  /**
   * Left alone, Focuser closes any browser without its extension while something is blocked, with every tab in it. Ondah turns that
   * off first. If you turn it on in Focuser yourself afterwards, it stays on.
   */
  async spareBrowsers() {
    const got = await this.#ask("setting", "get", CLOSES);
    if (!JSON.stringify(got ?? "").match(/true|false/)) await this.#ask("setting", "set", CLOSES, "false");
  }

  /** Blocks every site but these. Says what went wrong, or nothing. It never blocks when no site is allowed. */
  async on(hosts) {
    if (!this.there || !hosts.length) return "";
    try {
      await this.spareBrowsers();
      let list = await this.#list();
      if (!list) {
        // A new list starts turned on. It is turned off until it is complete.
        list = await this.#ask("list", "create", LIST);
        await this.#ask("list", "disable", list.id);
        await this.#ask("site", "add-entire-internet", list.id);
      }
      const want = new Set([...hosts, ...SIGN_IN]);
      for (const e of list.exceptions) {
        const host = e.exception_type?.Domain ?? e.exception_type?.value ?? "";
        if (!want.delete(host)) await this.#ask("exception", "rm", list.id, e.id);
      }
      for (const host of want) await this.#ask("exception", "add", list.id, host);
      await this.#ask("list", "enable", list.id);
      return "";
    } catch (e) {
      await this.off();
      return "Other sites could not be blocked this time.";
    }
  }

  /** Always safe to ask, and tried twice, because being left blocked is worse than not being blocked. */
  async off() {
    if (!this.there) return "";
    for (let n = 0; n < 2; n++) {
      try { const list = await this.#list(); if (list?.enabled) await this.#ask("list", "disable", list.id); return ""; } catch { /* once more */ }
    }
    return "Sites may still be blocked. Open Focuser and turn off “Ondah study”.";
  }
}
