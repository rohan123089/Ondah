// Ondah's helper. It starts at sign-in without a window and waits for the screens to ask something.
//   node helper.mjs                      run it
//   node helper.mjs --setup [folder]     say where the notes are, and print the key and port
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Claude } from "./claude.mjs";
import { talk } from "./claude-notes.mjs";
import { folder, Settings } from "./settings.mjs";
import { serve } from "./server.mjs";
import { Study } from "./study.mjs";
import { kulaState, Sync } from "./sync.mjs";
import { Blocker } from "./blocker.mjs";
import { Keeper } from "./keeper.mjs";
import { putExtension } from "./chrome.mjs";
import { Speed } from "./speed.mjs";
import { Updates } from "./updates.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const settings = await new Settings().load();

/** Kula's folder is an Obsidian vault, and Obsidian keeps a list of those. */
function findNotes() {
  // The folder Kula syncs with your phone is the right one.
  const synced = kulaState()?.state?.root;
  if (synced && fs.existsSync(synced)) return synced;
  const isOurs = (dir) => ["Inbox", "Keep", "Todo"].filter((f) => fs.existsSync(path.join(dir, f))).length >= 2;
  try {
    const list = JSON.parse(fs.readFileSync(path.join(process.env.APPDATA ?? "", "obsidian", "obsidian.json"), "utf8"));
    const found = Object.values(list.vaults ?? {}).map((v) => v.path).filter((p) => p && isOurs(p));
    return found.length === 1 ? found[0] : "";
  } catch { return ""; }
}

if (process.argv[2] === "--setup") {
  const given = process.argv[3] ?? "";
  const notes = given || settings.all.notes || findNotes();
  if (notes && !(fs.existsSync(notes) && fs.statSync(notes).isDirectory())) { console.error(`There is no folder at ${notes}`); process.exit(2); }
  if (notes) await settings.change({ notes: path.resolve(notes) });
  console.log(JSON.stringify({ key: settings.all.key, port: settings.all.port, notes: settings.all.notes }));
  process.exit(notes ? 0 : 3);
}

// Claude Code starts this for a job. See claude-notes.mjs.
if (process.argv[2] === "--claude-notes") { await talk(settings.all.notes); process.exit(0); }

// Setup asks this as soon as Focuser is installed, before anything can be blocked.
if (process.argv[2] === "--spare-browsers") { await new Blocker().spareBrowsers().catch(() => process.exit(1)); process.exit(0); }

// Used when Ondah is taken off, so no site stays blocked.
if (process.argv[2] === "--unblock") { await new Speed(settings).load(); const problem = await new Blocker().off(); if (problem) console.error(problem); process.exit(problem ? 1 : 0); }

const blocker = new Blocker();
const study = await new Study(settings, blocker).load();
const claude = new Claude({ folder: path.join(folder(), "claude"), reader: [process.execPath, fileURLToPath(import.meta.url), "--claude-notes"] });
const sync = await new Sync(settings).load();
const speed = new Speed(settings);
speed.load().catch((e) => console.error(e.message));
const updates = new Updates();
updates.tidy();
const version = typeof ONDAH_VERSION === "undefined" ? "0.0.0" : ONDAH_VERSION;
await putExtension(path.join(here, "chrome"), path.join(folder(), "chrome"), { ...settings.all, version }).catch((e) => console.error(`The Chrome extension wasn't put in place: ${e.message}`));
const keeper = new Keeper(settings, { reader: path.join(here, "reader.mjs") });
const page = (name) => fs.readFileSync(path.join(here, "pages", `${name}.html`), "utf8");
const server = serve(settings, { pages: { "/": page("home"), "/see/memo": page("memo"), "/see/study": page("study"), "/see/notes": page("notes"), "/see/pages": page("pages") }, blocker, study, claude, sync, updates, speed, version, keeper, stop: () => { keeper.stop(); process.exit(0); } });
server.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? "Ondah's helper is already running." : e);
  process.exit(e.code === "EADDRINUSE" ? 0 : 1);
});
server.listen(settings.all.port, "127.0.0.1", () => {
  server.tasks.wake(); keeper.start();
  server.pages().catch(() => {});
  server.apps.listen(settings.all.port + 1).then(() => server.apps.list().catch(() => {}));
  // The key goes after "#", which browsers never send anywhere.
  if (process.argv[2] === "--open") spawn("explorer.exe", [`http://127.0.0.1:${settings.all.port}/#${settings.all.key}`], { detached: true, stdio: "ignore" }).unref();
});
