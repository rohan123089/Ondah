// Lets apps you haven't used for a while run quietly, and quits one completely when you ask. Slowing is what Task Manager calls
// Efficiency mode: the app keeps running and nothing in it stops. What it may touch is decided in Ondah, and it starts off.
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { folder } from "./settings.mjs";
import { Problem } from "./vault.mjs";

const QUIET = 3 * 60_000;
const SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$all = $env:ONDAH_APPS | ConvertFrom-Json
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class OndahSpeed {
  [StructLayout(LayoutKind.Sequential)] struct Power { public uint Version, Control, State; }
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int id);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool SetProcessInformation(IntPtr h, int what, ref Power value, uint size);
  [DllImport("kernel32.dll")] static extern bool SetProcessInformation(IntPtr h, int what, ref uint value, uint size);
  public static bool Set(int id, bool slow) {
    IntPtr h = OpenProcess(0x0200, false, id);
    if (h == IntPtr.Zero) return false;
    try {
      Power p = new Power(); p.Version = 1; p.Control = slow ? 1u : 0u; p.State = slow ? 1u : 0u;
      uint memory = slow ? 1u : 5u;
      bool ok = SetProcessInformation(h, 4, ref p, 12);
      SetProcessInformation(h, 0, ref memory, 4);
      return ok;
    } finally { CloseHandle(h); }
  }
}
'@
$done = @()
foreach ($p in @(Get-Process)) {
  if (-not $p.Path) { continue }
  $path = $p.Path.ToLowerInvariant()
  if ($all.slow -contains $path) { if ([OndahSpeed]::Set($p.Id, $true)) { $done += $path } }
  elseif ($all.wake -contains $path) { [OndahSpeed]::Set($p.Id, $false) | Out-Null }
  # Only what is left without a window. One that still shows something may be asking to save.
  elseif ($all.end -contains $path) { if ($p.MainWindowHandle -eq [IntPtr]::Zero) { Stop-Process -Id $p.Id -Force; $done += $path } }
}
ConvertTo-Json -Compress @{ done = @($done | Select-Object -Unique) }
`;

/** Parts of Windows, of Seelen and of Ondah are never touched, whatever is asked. */
export function untouchable(file, root = process.env.SystemRoot ?? "C:\\Windows", self = process.execPath) {
  const p = String(file).toLowerCase().replaceAll("/", "\\"), name = p.split("\\").at(-1);
  return !/^[a-z]:\\.+\.exe$/.test(p) || p.includes("\\..\\") || p.startsWith(`${root.toLowerCase()}\\`) || p === self.toLowerCase().replaceAll("/", "\\") || /^(?:explorer|seelen-ui|slu-service|msedgewebview2|conhost|powershell|pwsh|cmd|applicationframehost)\.exe$/.test(name);
}

export class Speed {
  #slow = new Set(); #heard = 0; #turn = Promise.resolve(); #timer = null;
  constructor(settings, { there = process.platform === "win32", run = powershell, dir = folder(), now = () => Date.now() } = {}) { Object.assign(this, { settings, there, run, dir, now }); }
  get #file() { return path.join(this.dir, "slowed.json"); }
  #alone(work) { const next = this.#turn.then(work); this.#turn = next.catch(() => {}); return next; }

  /** What an earlier helper slowed down is let go first, also when that one was cut short. */
  async load() {
    let left = []; try { left = JSON.parse(await fs.readFile(this.#file, "utf8")); } catch { /* nothing left */ }
    if (this.there && Array.isArray(left) && left.length) await this.#set([], left).catch((e) => console.error(e.message));
    this.#timer = setInterval(() => { if (this.#slow.size && this.now() - this.#heard > QUIET) this.wakeAll().catch((e) => console.error(e.message)); }, 60_000);
    this.#timer.unref();
    return this;
  }
  get shown() { const { slowAfter, leaveAlone } = this.settings.all; return { there: this.there, after: slowAfter, alone: leaveAlone, slowed: [...this.#slow] }; }

  async #set(slow, wake) {
    if (!slow.length && !wake.length) return;
    await fs.mkdir(this.dir, { recursive: true });
    // Written before it is done, so nothing is forgotten if the laptop stops in the middle.
    await fs.writeFile(this.#file, JSON.stringify([...new Set([...this.#slow, ...slow, ...wake])]));
    await this.run({ slow, wake, end: [] });
    for (const p of wake) this.#slow.delete(p);
    for (const p of slow) this.#slow.add(p);
    await fs.writeFile(this.#file, JSON.stringify([...this.#slow]));
  }
  /** The dock says which apps are idle now. Everything else that was slowed gets its full speed back. */
  idle(paths) {
    this.#heard = this.now();
    return this.#alone(async () => {
      const { slowAfter, leaveAlone } = this.settings.all, alone = new Set(leaveAlone.map((a) => a.path));
      const want = new Set(!this.there || !slowAfter ? [] : [...new Set(paths.map((p) => String(p).toLowerCase()))].filter((p) => !untouchable(p) && !alone.has(p)).slice(0, 60));
      await this.#set([...want].filter((p) => !this.#slow.has(p)), [...this.#slow].filter((p) => !want.has(p)));
      return this.shown;
    });
  }
  wakeAll() { return this.#alone(() => this.#set([], [...this.#slow])); }

  async change({ after, alone }) {
    await this.settings.change({ ...(after !== undefined ? { slowAfter: after } : {}), ...(alone ? { alone } : {}) });
    const { slowAfter, leaveAlone } = this.settings.all, keep = new Set(leaveAlone.map((a) => a.path));
    await this.#alone(() => this.#set([], [...this.#slow].filter((p) => !slowAfter || keep.has(p))));
    return this.shown;
  }
  /** After its windows closed by themselves, what is left of an app without a window. */
  async end(file) {
    const p = String(file).toLowerCase();
    if (untouchable(p)) throw new Problem("That belongs to Windows, so it stays.");
    if (this.settings.all.leaveAlone.some((a) => a.path === p)) throw new Problem("You chose to leave that app alone.");
    if (!this.there) return { ended: false };
    return this.#alone(async () => { const { done } = await this.run({ slow: [], wake: [], end: [p] }); this.#slow.delete(p); return { ended: done.includes(p) }; });
  }
}

function powershell(apps) {
  const at = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return ask(at, apps);
}
/** The names go in beside the script, never inside it. */
export function ask(program, apps) {
  return new Promise((ok, no) => {
    execFile(program, ["-NoProfile", "-NonInteractive", "-Command", SCRIPT], { windowsHide: true, timeout: 30_000, env: { ...process.env, ONDAH_APPS: JSON.stringify(apps) } }, (e, out) => {
      try { if (e) throw e; const got = JSON.parse(out.trim().split("\n").at(-1)); ok({ done: [got.done ?? []].flat() }); } catch { no(new Error("Windows didn't answer about the apps.")); }
    });
  });
}
