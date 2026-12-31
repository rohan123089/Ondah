// Turns Ondah on or off in Seelen's own settings file, while Seelen is closed. Everything else in the file stays as it is.
//   node switches.mjs on|off <settings.json> <where to remember what was there before>
import fs from "node:fs";
import path from "node:path";

const THEME = "@ondah/paper", BASE = "@default/theme";
const WIDGETS = ["home", "memo", "study", "notes", "find", "windows", "edge"].map((w) => `@ondah/${w}`);
const BARS = { "@seelen/fancy-toolbar": { enabled: false }, "@seelen/weg": { enabled: true, hideMode: "Always" }, "@seelen/apps-menu": { enabled: false } };
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "")); } catch (e) { if (e.code === "ENOENT") return null; throw e; } };
function write(f, value) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(`${f}.new`, JSON.stringify(value, null, 2)); fs.renameSync(`${f}.new`, f); }

const [what, file, memory] = process.argv.slice(2);
let s;
try { s = read(file); } catch { console.error("Seelen's settings can't be read, so they were left alone."); process.exit(4); }

if (what === "on") {
  s ??= {};
  // Only the first time: an update must not remember Ondah as what was there before.
  if (!s.activeThemes?.includes(THEME)) write(memory, { activeThemes: s.activeThemes ?? [BASE], seasonEvents: s.seasonEvents ?? true });
  s.activeThemes = [BASE, THEME];
  s.seasonEvents = false;
  s.byWidget ??= {};
  // Ondah has no bar on top and a dock of its own. Seelen's dock stays on, unseen and taking no space, so that Windows keeps its
  // taskbar away. What was set before is remembered once, also when an older Ondah was already here.
  const memo = read(memory) ?? {};
  const missing = Object.entries(BARS).filter(([w]) => !memo.bars?.[w]);
  if (missing.length) write(memory, { ...memo, bars: { ...memo.bars, ...Object.fromEntries(missing.map(([w, set]) => [w, Object.fromEntries(Object.keys(set).map((k) => [k, s.byWidget[w]?.[k] ?? null]))])) } });
  for (const [w, set] of Object.entries(BARS)) s.byWidget[w] = { ...s.byWidget[w], ...set };
  for (const w of WIDGETS) s.byWidget[w] = { ...s.byWidget[w], enabled: true };
  write(file, s);
} else if (what === "off") {
  if (!s) process.exit(0);
  const before = (() => { try { return read(memory); } catch { return null; } })();
  s.activeThemes = before?.activeThemes?.length ? before.activeThemes : (s.activeThemes ?? [BASE]).filter((t) => t !== THEME);
  if (before) s.seasonEvents = before.seasonEvents;
  for (const [w, was] of Object.entries(before?.bars ?? {})) for (const [k, v] of Object.entries(was)) {
    if (!s.byWidget?.[w]) continue;
    if (v === null) delete s.byWidget[w][k]; else s.byWidget[w][k] = v;
    if (!Object.keys(s.byWidget[w]).length) delete s.byWidget[w];
  }
  for (const w of WIDGETS) delete s.byWidget?.[w];
  write(file, s);
  fs.rmSync(memory, { force: true });
} else process.exit(2);
