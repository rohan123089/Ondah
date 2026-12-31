// The few programs the helper starts or closes. Nothing typed ever becomes a command: only fixed programs with a file to open.
import fs from "node:fs";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const windows = process.platform === "win32";

/** Kula tells Windows where it is when it registers its kula:// links. */
async function kula() {
  const { stdout } = await run("reg.exe", ["query", "HKCU\\Software\\Classes\\kula\\shell\\open\\command", "/ve"], { windowsHide: true });
  return kulaFrom(stdout);
}
/** `"C:\…\Kula.exe" "%1"`, or Electron with Kula's folder when it runs from its source. */
export function kulaFrom(answer) {
  const line = /REG_SZ\s+(.+)/.exec(answer)?.[1].trim() ?? "";
  const parts = [...line.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]).filter((p) => p !== "%1" && p !== "--");
  return parts.length && /\.exe$/i.test(parts[0]) ? parts : null;
}

export const lookScript = (dark) => `
$ErrorActionPreference = 'Stop'
$key = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'
foreach ($name in 'AppsUseLightTheme', 'SystemUsesLightTheme') { Set-ItemProperty -Path $key -Name $name -Value ${dark ? 0 : 1} -Type DWord }
Add-Type -Namespace Ondah -Name Look -MemberDefinition '[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint f, uint t, out IntPtr r);'
$r = [IntPtr]::Zero
[Ondah.Look]::SendMessageTimeout([IntPtr]0xffff, 0x1a, [IntPtr]::Zero, 'ImmersiveColorSet', 2, 1000, [ref]$r) | Out-Null
`;

export class Programs {
  /** Opens a file in Kula, or in its usual app when Kula isn't there. */
  async open(file) {
    if (!windows) throw new Error("only on Windows");
    const at = await kula().catch(() => null);
    const [program, ...args] = at && fs.existsSync(at[0]) ? at : ["explorer.exe"];
    spawn(program, [...args, path.normalize(file)], { detached: true, stdio: "ignore" }).unref();
  }

  /** A window with nothing around the page: Chrome's or Edge's, or an ordinary tab when neither is there. */
  async window(url) {
    if (!windows) throw new Error("only on Windows");
    const { ProgramFiles = "", "ProgramFiles(x86)": x86 = "", LOCALAPPDATA = "" } = process.env;
    const at = [[ProgramFiles, "Google\\Chrome\\Application\\chrome.exe"], [x86, "Google\\Chrome\\Application\\chrome.exe"], [LOCALAPPDATA, "Google\\Chrome\\Application\\chrome.exe"], [x86, "Microsoft\\Edge\\Application\\msedge.exe"], [ProgramFiles, "Microsoft\\Edge\\Application\\msedge.exe"]]
      .filter(([d]) => d).map(([d, f]) => path.join(d, f)).find((f) => fs.existsSync(f));
    spawn(at ?? "explorer.exe", [at ? `--app=${url}` : url], { detached: true, stdio: "ignore" }).unref();
  }

  /** Windows' own light and dark setting. Open windows are told, so they change at once. */
  async look(dark) {
    if (!windows) throw new Error("only on Windows");
    const at = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    await run(at, ["-NoProfile", "-NonInteractive", "-Command", lookScript(dark)], { windowsHide: true, timeout: 20_000 });
  }

  /** Closes what Ondah added, before an exam. Says what is still running. */
  async examMode() {
    if (!windows) return [];
    for (const name of ["focuser.exe", "focuser-ui.exe", "handy.exe"]) await run("taskkill.exe", ["/IM", name], { windowsHide: true }).catch(() => {});
    await new Promise((r) => setTimeout(r, 1500));
    const { stdout } = await run("tasklist.exe", ["/FO", "CSV", "/NH"], { windowsHide: true, maxBuffer: 8e6 });
    const now = stdout.toLowerCase();
    return [["Focuser", "focuser"], ["Handy", "handy.exe"], ["Windhawk", "windhawk"]].filter(([, exe]) => now.includes(`"${exe}`)).map(([name]) => name);
  }
}
