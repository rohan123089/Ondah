// What an online assistant may never see. The same rules as Kula's privacyZones.cjs, and when unsure the answer is no.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

/** Kula's own list, used until you change it there. */
const ZONES = [["Personal Documents", "ai-ok-local"], ["Records", "ai-ok-local"], ["Photos", "local-only"], ["Receipts", "local-only"]].map(([name, level]) => ({ name, level }));
const KULA = ["Kula", "chrome_like_offline_pdf_editor_with_ocr"];

/** What you set in Kula under AI access. Without Kula's file its usual list counts. */
export async function kulaRules(home = process.env.APPDATA || path.join(os.homedir(), ".config")) {
  for (const name of KULA) {
    let text;
    try { text = await fs.readFile(path.join(home, name, "mcp-settings.json"), "utf8"); } catch (e) { if (e.code === "ENOENT" || e.code === "ENOTDIR") continue; throw e; }
    const s = JSON.parse(text.replace(/^\uFEFF/, ""));
    return { zones: Array.isArray(s.privacyZones) && s.privacyZones.length ? s.privacyZones : ZONES, closed: Array.isArray(s.excludedFolders) ? s.excludedFolders : [] };
  }
  return { zones: ZONES, closed: [] };
}

/** Says whether a path inside the notes folder is closed to online assistants. */
export function closedTo({ zones, closed }, root) {
  const names = new Set(zones.map((z) => (typeof z === "string" ? { name: z, level: "" } : z)).filter((z) => z?.name && String(z.level).trim().toLowerCase() !== "open").map((z) => z.name.trim().toLowerCase()));
  const low = (p) => p.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
  const base = low(path.resolve(root));
  const whole = base.split("/").some((p) => names.has(p));
  const folders = closed.map((f) => low(String(f?.path ?? f))).filter(Boolean).map((f) => (f.startsWith(`${base}/`) ? f.slice(base.length + 1) : f));
  return (rel) => {
    if (whole) return true;
    const r = low(rel);
    // A closed folder given by name alone counts wherever it is.
    return r.split("/").some((p) => names.has(p.trim()) || folders.includes(p)) || folders.some((f) => r === f || r.startsWith(`${f}/`)) || folders.includes(base);
  };
}

/** A note marked with any privacy except "open" is for this laptop only. */
export const isPrivate = (text) => [...text.replace(/^\uFEFF/, "").slice(0, 8000).matchAll(/^[ \t]*["']?privacy["']?[ \t]*:(.*)$/gim)].some((m) => m[1].replace(/#.*$/, "").replace(/["']/g, "").trim().toLowerCase() !== "open");
