// What can be unplugged, and taking it out safely. The same Windows call as "Safely Remove Hardware": Windows writes everything
// down first, and says no while something still uses the drive.
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class OndahDevices {
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Locate_DevNodeW(out uint node, string id, uint flags);
  [DllImport("cfgmgr32.dll")] static extern int CM_Get_Parent(out uint parent, uint node, uint flags);
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_IDW(uint node, StringBuilder id, int length, uint flags);
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Request_Device_EjectW(uint node, out int veto, StringBuilder name, int length, uint flags);
  public static string Parent(string id) {
    uint node, up;
    if (CM_Locate_DevNodeW(out node, id, 0) != 0 || CM_Get_Parent(out up, node, 0) != 0) return "";
    StringBuilder text = new StringBuilder(400);
    return CM_Get_Device_IDW(up, text, text.Capacity, 0) == 0 ? text.ToString() : "";
  }
  public static bool Eject(string id) {
    uint node; int veto;
    if (CM_Locate_DevNodeW(out node, id, 0) != 0) return false;
    StringBuilder name = new StringBuilder(400);
    return CM_Request_Device_EjectW(node, out veto, name, name.Capacity, 0) == 0 && veto == 0;
  }
}
'@
$found = @{}
foreach ($disk in @(Get-CimInstance Win32_DiskDrive)) {
  $up = [OndahDevices]::Parent($disk.PNPDeviceID)
  if ($up -notlike 'USB\*') { continue }
  $volumes = @()
  foreach ($part in @(Get-CimAssociatedInstance -InputObject $disk -ResultClassName Win32_DiskPartition)) {
    foreach ($v in @(Get-CimAssociatedInstance -InputObject $part -ResultClassName Win32_LogicalDisk)) { if ($v) { $volumes += @{ letter = [string]$v.DeviceID; label = [string]$v.VolumeName } } }
  }
  if (-not $volumes.Count) { continue }
  # A Windows that runs from this very drive can't be taken out.
  if (@($volumes | Where-Object { $_.letter -eq $env:SystemDrive }).Count) { continue }
  # Two cards in one reader come out together, so they are one thing.
  if (-not $found.ContainsKey($up)) { $found[$up] = @{ id = $up; model = [string]$disk.Model; size = 0; volumes = @() } }
  $found[$up].size += [double]$disk.Size
  $found[$up].volumes += $volumes
}
$out = $env:ONDAH_EJECT
if ($out) {
  if (-not $found.ContainsKey($out)) { '{"gone":true}'; exit 0 }
  # Windows often says no the first time, while it is still finishing.
  for ($i = 0; $i -lt 4; $i++) { if ([OndahDevices]::Eject($out)) { '{"out":true}'; exit 0 }; Start-Sleep -Milliseconds 500 }
  '{"out":false}'
} else { ConvertTo-Json -Compress -Depth 5 @{ drives = @($found.Values) } }
`;

/** "DataTraveler 3.0 USB Device" is not a name. The name you gave it is, then its maker's, then its letter. */
export function named({ id, model, size, volumes }) {
  const letters = volumes.map((v) => v.letter).join(" ");
  const maker = model.replace(/\bUSB Device\b/i, "").replace(/\s+/g, " ").trim();
  const big = size >= 1e12 ? `${Math.round(size / 1e11) / 10} TB` : size >= 1e9 ? `${Math.round(size / 1e9)} GB` : "";
  return { id, name: volumes.map((v) => v.label.trim()).find(Boolean) || maker || "Drive", about: [letters, big].filter(Boolean).join(", ") };
}

export class Drives {
  #known = ""; #last = []; #asking = null;
  constructor({ there = process.platform === "win32", run = powershell, look = letters } = {}) { Object.assign(this, { there, run, look }); }

  /** Windows is only asked in full when a drive came or went, because that takes a second. */
  async list() {
    if (!this.there) return [];
    return (this.#asking ??= this.#list().finally(() => { this.#asking = null; }));
  }
  async #list() {
    const now = await this.look();
    if (now === this.#known) return this.#last;
    const all = (await this.run("")).drives ?? [];
    this.#known = now;
    return (this.#last = all.map(named));
  }
  /** "out", "used" while something still has it open, or "gone". */
  async eject(id) {
    const before = this.#last;
    this.#known = "?";
    const said = await this.run(id);
    if (!said.out && !said.gone) return "used";
    this.#last = before.filter((d) => d.id !== id);
    return said.out ? "out" : "gone";
  }
}

async function letters() {
  const all = await Promise.all([..."DEFGHIJKLMNOPQRSTUVWXYZ"].map((l) => Promise.race([
    fs.stat(`${l}:\\`).then((s) => `${l}${s.dev}`, () => ""), new Promise((r) => { setTimeout(r, 1500, "").unref(); })])));
  return all.join(" ").trim();
}

function powershell(eject) {
  const at = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return ask(at, eject);
}
/** The device's name goes in beside the script, never inside it. */
export function ask(program, eject) {
  return new Promise((ok, no) => {
    execFile(program, ["-NoProfile", "-NonInteractive", "-Command", SCRIPT], { windowsHide: true, timeout: 30_000, env: { ...process.env, ONDAH_EJECT: eject } }, (e, out) => {
      try { if (e) throw e; ok(JSON.parse(out.trim().split("\n").at(-1))); } catch { no(new Error("Windows didn't answer about the drives.")); }
    });
  });
}
