// Gets newer versions of Ondah from its own releases on GitHub. A release is made there from the code itself (see
// .github/workflows/release.yml) and carries a small pack with everything but the big programs.
import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { folder } from "./settings.mjs";
import { Problem } from "./vault.mjs";

const HOME = "rohan123089/Ondah", PACK = "ondah.pack", MOST = 40_000_000;
const ALLOWED = /^(?:(?:dist|theme|licenses)\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*|install\.ps1|setup\.ps1|switches\.mjs|VERSION|LICENSE\.txt|ondah\.ico|back\.ico)$/;
export const PAGE = `https://github.com/${HOME}/releases/latest`;

/** Above 0 when a is newer than b. */
export function newer(a, b) {
  const [x, y] = [a, b].map((v) => String(v).split(".").map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

export class Updates {
  #found = null; #login = ""; #busy = "";
  constructor({ here = typeof ONDAH_VERSION === "string" ? ONDAH_VERSION : "0.0.0", at = placeOfSetup(), node = process.versions.node, get = fetch, login = githubLogin, start = startUpdate, dir = folder() } = {}) {
    Object.assign(this, { here, at, node, get, login, start, dir });
  }
  get #file() { return path.join(this.dir, "update.json"); }

  /** How the last update went, once it has been. */
  async last() { try { return JSON.parse((await fs.readFile(this.#file, "utf8")).replace(/^\uFEFF/, "")); } catch { return null; } }
  async shown() { return { here: this.here, ready: this.#found && newer(this.#found.version, this.here) > 0 ? { version: this.#found.version, words: this.#found.words } : null, busy: this.#busy, last: await this.last(), page: PAGE }; }

  async #ask(url, accept) {
    const go = (login) => this.get(url, { headers: { accept, "user-agent": "Ondah", "x-github-api-version": "2022-11-28", ...(login ? { authorization: `Bearer ${login}` } : {}) }, signal: AbortSignal.timeout(120_000) })
      .catch(() => { throw new Problem("GitHub can't be reached right now.", 503); });
    let r = await go(this.#login);
    // Ondah's code is private for now. Then the GitHub login that git already keeps on this laptop is used, and nothing is stored.
    if ([401, 403, 404].includes(r.status) && !this.#login) {
      const login = await this.login();
      if (login) { r = await go(login); if (r.ok) this.#login = login; }
    }
    if ([401, 403, 404].includes(r.status)) { this.#login = ""; throw new Problem("GitHub doesn't show Ondah's versions to this laptop. Sign in to GitHub with git here, or get it from the page.", 403); }
    if (!r.ok) throw new Problem("GitHub didn't answer properly. Try again later.", 503);
    return r;
  }

  async check() {
    const j = await (await this.#ask(`https://api.github.com/repos/${HOME}/releases/latest`, "application/vnd.github+json")).json();
    const version = String(j.tag_name ?? "").replace(/^v/, "");
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Problem("The newest version couldn't be read.", 503);
    this.#found = { version, words: String(j.body ?? "").trim().slice(0, 1500), pack: (j.assets ?? []).find((a) => a.name === PACK) ?? null };
    return this.shown();
  }

  /** Gets the pack, checks it, and lets Setup's own script put it in place. That script stops this helper and starts the new one. */
  async apply() {
    if (this.#busy) throw new Problem("It is already updating.");
    if (!this.at) throw new Problem("This Ondah wasn't put on with Setup. Get the new one from the page.");
    this.#busy = "getting";
    try {
      await this.check();
      const { version, pack } = this.#found;
      if (newer(version, this.here) <= 0) throw new Problem("This is already the newest version.");
      const sum = String(pack?.digest ?? "").match(/^sha256:([0-9a-f]{64})$/)?.[1];
      if (!sum || !(pack.size < MOST)) throw new Problem("This version can only be put on with Setup. Get it from the page.");
      const got = Buffer.from(await (await this.#ask(`https://api.github.com/repos/${HOME}/releases/assets/${Number(pack.id)}`, "application/octet-stream")).arrayBuffer());
      if (crypto.createHash("sha256").update(got).digest("hex") !== sum) throw new Problem("The download was damaged, so nothing was changed. Try again.");
      const { needs, files } = JSON.parse((await promisify(gunzip)(got, { maxOutputLength: MOST * 3 })).toString("utf8"));
      if (needs?.node && newer(needs.node, this.node) > 0) throw new Problem("This version brings newer programs along. Get the whole Setup from the page.");
      const to = path.join(this.dir, "update");
      await fs.rm(to, { recursive: true, force: true });
      const names = Object.keys(files ?? {});
      if (!["setup.ps1", "install.ps1", "dist/helper/helper.mjs"].every((n) => names.includes(n)) || !names.every((n) => ALLOWED.test(n))) throw new Problem("The download isn't an Ondah, so nothing was changed.");
      for (const n of names) { const f = path.join(to, ...n.split("/")); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, Buffer.from(files[n], "base64")); }
      await fs.rm(this.#file, { force: true });
      this.#busy = "placing";
      this.start(path.join(to, "setup.ps1"), this.at);
      // Normally this helper is gone long before then.
      setTimeout(() => { this.#busy = ""; }, 180_000).unref();
      return this.shown();
    } catch (e) { this.#busy = ""; if (e instanceof Problem) throw e; console.error(e); throw new Problem("The update couldn't be put on. Nothing was changed."); }
  }
  /** What the update was unpacked from is of no use afterwards. */
  tidy(wait = 120_000) { setTimeout(() => { if (!this.#busy) fs.rm(path.join(this.dir, "update"), { recursive: true, force: true }).catch(() => {}); }, wait).unref(); }
}

/** Setup's folder is where the Node that runs this lives. */
function placeOfSetup() {
  const dir = path.dirname(process.execPath);
  return process.platform === "win32" && /[\\/]Programs[\\/]Ondah$/i.test(dir) ? dir : "";
}

async function githubLogin() {
  const quiet = { windowsHide: true, timeout: 15_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" } };
  const git = await new Promise((done) => {
    const p = execFile("git", ["credential", "fill"], quiet, (e, out) => done(e ? "" : out.match(/^password=(.+)$/m)?.[1].trim() ?? ""));
    p.stdin?.on("error", () => {});
    p.stdin?.end("protocol=https\nhost=github.com\n\n");
  });
  return git || promisify(execFile)("gh", ["auth", "token"], quiet).then((r) => r.stdout.trim(), () => "");
}

/** In a console of its own that nobody sees, so it goes on after this helper stops. */
function startUpdate(script, to) {
  const ps = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  spawn("conhost.exe", ["--headless", ps, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-Do", "update", "-To", to], { detached: true, stdio: "ignore", windowsHide: true }).unref();
}
