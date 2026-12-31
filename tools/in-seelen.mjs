// Runs the built widgets with Seelen's real widget library and loader, against a stand-in for Seelen itself.
//   node tools/in-seelen.mjs <Seelen-UI folder> <widgets.json and themes.json folder> <picture folder>
// The two json files are what Seelen's own loading code (seelen-core) makes of dist/widgets and theme/.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";
process.env.TZ = "America/Chicago";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const { Settings } = await import("../helper/src/settings.mjs");
const { serve } = await import("../helper/src/server.mjs");
const [, , seelen, made, out] = process.argv;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
process.env.ONDAH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
fs.mkdirSync(path.join(dir, "Todo"));
fs.writeFileSync(path.join(dir, "Todo/To-do.md"), "- [ ] Hypertension lecture and notes\n");
const settings = await new Settings().load();
await settings.change({ notes: dir, name: "Rohan", welcomed: true });
const blocker = { there: true, async on() { return ""; }, async off() { return ""; } };
// The same pages the real helper has, so an address used twice is noticed here.
const pages = Object.fromEntries([...fs.readFileSync(new URL("../helper/src/main.mjs", import.meta.url), "utf8").matchAll(/"(\/[\w/]*)": page\(/g)].map((m) => [m[1], "page"]));
const opened = [];
fs.mkdirSync(path.join(dir, "Medical School"));
fs.writeFileSync(path.join(dir, "Medical School/Hypertension.md"), "Two or more readings on two or more visits.\n");
let stopped = false;
const programs = { async open(f) { opened.push(path.basename(f)); }, async show(f) { opened.push(`in its folder: ${path.basename(f)}`); }, async examMode() { return ["Windhawk"]; } };
let pace = { there: true, after: 0, alone: [], slowed: [] }; const paced = [], ended = [];
let plugged = [], ejects = [], up = { here: "0.13.0", ready: null, busy: "", last: { ok: true, version: "0.13.0" }, page: "https://github.com/x" };
let appWindow = ""; fs.mkdirSync(path.join(dir, "School/Study"), { recursive: true }); fs.writeFileSync(path.join(dir, "School/Study/space.md"), "---\ntype: space\nview: d.html\n---\n"); fs.writeFileSync(path.join(dir, "School/Study/d.html"), "<title>Understory</title>");
programs.window = async (u) => { appWindow = u; };
// Real files, read by the real reader.
const laptop = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-")), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(laptop, f)), { recursive: true }); fs.writeFileSync(path.join(laptop, f), t); };
process.env.SHARED_OCR_ROOT = path.join(laptop, "..", "ondah-no-scans");
put("Projects/file extensions/list of types.txt", "docx, pdf"); put("Downloads/FileExtensions.reg", "x"); put("Downloads/file-extensions guide.md", "How to show file extensions in File Explorer."); put("Documents/Renal/Week 3 renal physiology.md", "The thick ascending limb reabsorbs sodium, potassium and chloride. Loop diuretics act here."); put("Documents/Renal/Diuretics table.csv", "Loop diuretics,furosemide\nThiazides,distal tubule"); put("Downloads/syllabus.txt", "Week 3: renal physiology and loop diuretics. Quiz on Friday."); put("Downloads/scan.png", Buffer.alloc(20_000, 3));
const { Library, openLibrary } = await import("../helper/src/library.mjs"), { Reader } = await import("../helper/src/reader.mjs");
const index = await openLibrary(path.join(laptop, "../", `${path.basename(laptop)}.db`), { write: true }); { const r = new Reader(index, { battery: async () => false, find: async () => null, pace: 0 }); await r.walk([laptop, dir]); await r.read(); await r.scans(); }
const library = new Library({ file: path.join(laptop, "../", `${path.basename(laptop)}.db`) });
const server = serve(settings, { library, blocker, pages, programs, updates: { shown: async () => up, check: async () => (up = { ...up, ready: { version: "0.14.0", words: "- **Study** has Understory\n- Faster start" } }), apply: async () => (up = { ...up, busy: "placing" }) }, speed: { get shown() { return pace; }, async idle(p) { paced.push(p); return (pace = { ...pace, slowed: pace.after ? p : [] }); }, async change({ after, alone }) { return (pace = { ...pace, ...(after === undefined ? {} : { after }), ...(alone ? { alone } : {}) }); }, async end(p) { ended.push(p); return { ended: true }; }, async wakeAll() {} }, drives: { list: async () => plugged, eject: async (id) => { const how = ejects.shift(); if (how === "out") plugged = plugged.filter((d) => d.id !== id); return how; } }, stop: () => { stopped = true; } });
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const loader = (await build({ entryPoints: [path.join(seelen, "src/ui/vanilla/third_party/index.ts")], bundle: true, write: false, outdir: "x", format: "esm" })).outputFiles;
const js = loader.find((f) => f.path.endsWith(".js")).text, css = loader.find((f) => f.path.endsWith(".css")).text;
const widgets = JSON.parse(fs.readFileSync(path.join(made, "widgets.json"), "utf8"));
for (const w of widgets) w.js = w.js.replaceAll("__ONDAH_PORT__", server.address().port).replaceAll("__ONDAH_KEY__", settings.all.key);
const themes = JSON.parse(fs.readFileSync(path.join(made, "themes.json"), "utf8"));
const monitors = [{ id: "a", name: "Laptop", rect: { left: 0, top: 0, right: 1440, bottom: 900 }, scaleFactor: 1, isPrimary: true, hdr: null, brightness: 80 }];

process.on("uncaughtException", (e) => { console.error(problems.join("\n"), "\n", String(e.stack ?? e).slice(0, 700)); process.exit(1); });
// Made-up windows with drawn pictures.
const line = (x, y, w, c) => `<rect x="${x}" y="${y}" width="${w}" height="9" rx="4" fill="${c}"/>`;
const drawn = {
  kula: ["Renal physiology - Kula", "Kula", `<rect width="640" height="400" fill="#fbf8f1"/><rect width="150" height="400" fill="#efe8d9"/><text x="190" y="80" font-family="Georgia" font-size="38">Renal physiology</text>${[0, 1, 2, 3, 4, 5, 6].map((i) => line(190, 120 + i * 32, 400 - (i * 47) % 130, "#c6bca9")).join("")}`],
  lecture: ["Lecture 14, acid-base", "Google Chrome", `<rect width="640" height="400" fill="#22302c"/><circle cx="320" cy="180" r="104" fill="#d7e3cb"/><circle cx="320" cy="180" r="50" fill="#c8441b"/>`],
  canvas: ["Canvas: CSI II modules", "Google Chrome", `<rect width="640" height="400" fill="#fff"/><rect width="640" height="54" fill="#d3e1ea"/>${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="40" y="${84 + i * 50}" width="560" height="38" fill="#eef1f3"/>`).join("")}`],
  spotify: ["Spotify", "Spotify", `<rect width="640" height="400" fill="#1c1c1c"/><rect x="50" y="60" width="180" height="180" fill="#e3a857"/>${[0, 1, 2, 3, 4].map((i) => line(270, 80 + i * 36, 320 - i * 30, "#4a4a4a")).join("")}`],
  claude: ["Claude", "Claude", `<rect width="640" height="400" fill="#faf9f5"/><rect x="120" y="60" width="400" height="60" rx="12" fill="#ece9df"/>${[0, 1, 2, 3, 4].map((i) => line(120, 160 + i * 30, 400 - i * 35, "#cfcabd")).join("")}`],
  notepad: ["Untitled - Notepad", "Notepad", ""],
};
const appWindows = Object.entries(drawn).map(([id, [title, appName]], i) => ({ id, hwnd: id, monitor: "a", title, appName, lastForegroundAt: 1000 - i, rect: { left: 0, top: 0, right: 1200, bottom: 750 } }));
async function pictures(b) {
  const p = await b.newPage({ viewport: { width: 640, height: 400 } }), out = {};
  for (const [id, [, , art]] of Object.entries(drawn)) {
    if (!art) continue;
    await p.setContent(`<body style="margin:0"><svg width="640" height="400" viewBox="0 0 640 400">${art}</svg>`);
    out[id] = { hash: id, width: 640, height: 400, data: (await p.screenshot({ type: "png" })).toString("base64") };
  }
  await p.close();
  return out;
}
const browser = await chromium.launch();
const previews = await pictures(browser);
const problems = [];
async function open(id, scheme = "light", allowed = true, extra = {}) {
  const c = await browser.newContext({ viewport: extra.size ?? { width: 1440, height: 900 }, colorScheme: scheme, timezoneId: "America/Chicago" });
  // Inside apps, Microsoft allows this without asking. A plain browser has to be told.
  if (allowed) await c.grantPermissions(["local-network-access"]);
  const p = await c.newPage();
  const calls = [];
  p.on("pageerror", (e) => problems.push(`${id}: ${e.stack}`));
  p.on("console", (m) => m.type() === "error" && allowed && !m.text().includes("Error: gone") && problems.push(`${id}: ${m.text()}`));
  await p.exposeFunction("told", (cmd, args) => { calls.push([cmd, args]); });
  let wire;
  await p.routeWebSocket(/events/, (ws) => { wire = ws; ws.onMessage((m) => { const s = JSON.parse(m); if (s.type === "subscribe") ws.send(JSON.stringify({ type: "ack", event: s.event })); }); });
  const push = (event, payload) => wire.send(JSON.stringify({ type: "event", event, payload }));
  // The same address Seelen gives its widgets on Windows.
  await c.route("http://tauri.localhost/**", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><style>${css}</style></head><body></body></html>` }));
  await p.addInitScript(({ widget, themes, monitors, appWindows, previews, wegItems, notes }) => {
    window.wegItems = wegItems; window.notes = notes;
    const label = btoa(widget.id).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    const cbs = new Map(); let n = 1, visible = false;
    window.fire = (event, payload) => { for (const [e, cb] of window.listening ?? []) if (e === event) cbs.get(cb)?.({ event, id: cb, payload }); };
    const known = {
      get_self_window_handle: () => "1", get_connected_monitors: () => monitors, state_get_performance_mode: () => "Disabled",
      state_get_themes: () => themes, get_system_colors: () => Object.fromEntries(["accent_lightest", "accent_lighter", "accent_light", "accent", "accent_dark", "accent_darker", "accent_darkest", "complement"].map((n) => [n, { r: 0, g: 103, b: 192, a: 255 }])),
      state_get_settings: () => ({ activeThemes: ["@default/theme", "@ondah/paper"], byTheme: {}, byWidget: { [widget.id]: { enabled: true } }, byApp: [], monitorsV3: {} }),
      state_get_virtual_desktops: () => ({ monitors: { a: { active_workspace: "one", workspaces: [window.spaces ?? [{ id: "one", name: null, windows: [] }]] } }, pinned: [], switching: false }),
      get_virtual_desktops: () => known.state_get_virtual_desktops(), create_workspace: () => "made", rename_workspace: () => null, switch_workspace: () => null, get_notifications_mode: () => "All", set_notifications_mode: () => null, trigger_widget: () => null, "plugin:window|set_content_protected": () => null,
      get_user_app_windows: () => appWindows, get_user_app_windows_previews: () => previews, update_window_previews: ({ targets }) => { if (window.noLive) throw new Error("no"); return { live: targets.map((t) => t.id), visible: true }; }, clear_window_previews: () => null, weg_toggle_window_state: () => null, weg_close_app: () => null, open_file: () => null, show_desktop: () => null, app_exit: () => null, state_write_settings: () => null,
      get_start_menu_items: () => [{ path: "C:/x/Spotify.lnk", umid: null, display_name: "Spotify" }, { path: "", umid: "Calc!App", display_name: "Calculator" }, { path: "C:/x/T3.lnk", umid: null, display_name: "T3 Code (Beta)" }, { path: "C:/x/u.lnk", umid: null, display_name: "Uninstall Thing" }],
      get_mouse_position: () => [700, 400],
      get_weg_items: () => window.wegItems, state_get_weg_items: () => window.wegItems, state_write_weg_items: () => null, get_focused_app: () => ({ id: "canvas", monitor: "a" }), get_batteries: () => [{ percentage: 82, state: "discharging", timeToEmpty: 14400 }], get_power_status: () => ({ acLineStatus: 0 }),
      get_media_devices: () => [[{ id: "mic", name: "Microphone Array", isDefaultMultimedia: true, volume: 1, muted: false, sessions: [] }], [{ id: "spk", name: "Speakers", isDefaultMultimedia: true, volume: 0.4, muted: false, sessions: [] }, { id: "hp", name: "Headphones (FiiO EH11)", isDefaultMultimedia: false, volume: 0.4, muted: false, sessions: [] }]], get_network_adapters: () => [{ name: "Wi-Fi", type: "IEEE80211", status: "Up", isDefault: true, isPhysical: true }], get_network_internet_connection: () => true,
      get_radios: () => [{ id: "w", name: "Wi-Fi", kind: "WiFi", isEnabled: true }, { id: "b", name: "Bluetooth", kind: "Bluetooth", isEnabled: true }], get_bluetooth_devices: () => [{ id: "h", name: "FiiO EH11", connected: true }], get_media_sessions: () => [], media_prev: () => null, media_next: () => null, media_toggle_play_pause: () => null, get_network_hotspot: () => ({ clients: 0, maxClients: 8, state: "Off", ssid: "x", band: "5" }), set_network_hotspot_state: () => null, set_radios_state: () => null, disconnect_bluetooth_device: () => null, media_set_default_device: () => null, get_notifications: () => window.notes ?? [], activate_notification: () => null, notifications_close: ({ id }) => { if (id === 5) throw new Error("gone"); return null; },
      set_volume_level: () => null, set_monitor_brightness: () => null, media_toggle_mute: () => null, run: () => null, suspend: () => null, trigger_context_menu: () => null, weg_kill_app: () => null, "plugin:window|set_ignore_cursor_events": () => null, "plugin:event|emit": () => null, get_self_token: () => ({ token: "t", endpoint: "ws://127.0.0.1:1/events" }),
      set_self_position: () => null, set_current_widget_status: () => null, request_focus: () => null,
      "plugin:window|outer_size": () => ({ width: 1440, height: 900 }), "plugin:window|inner_size": () => ({ width: 1440, height: 900 }), "plugin:window|outer_position": () => ({ x: 0, y: 0 }), "plugin:window|scale_factor": () => 1,
      "plugin:window|is_visible": () => visible, "plugin:window|show": () => { visible = true; return null; }, "plugin:window|hide": () => { visible = false; return null; },
      "plugin:window|set_focusable": () => null, "plugin:window|set_resizable": () => null, "plugin:event|listen": (a) => { (window.listening ??= []).push([a.event, a.handler]); return a.handler; }, "plugin:event|unlisten": () => null,
    };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label }, currentWebview: { windowLabel: label, label } },
      transformCallback(cb) { cbs.set(n, cb); return n++; }, unregisterCallback(id) { cbs.delete(id); }, convertFileSrc: (x) => x,
      async invoke(cmd, args) { window.told(cmd, JSON.parse(JSON.stringify(args ?? {}))); if (!(cmd in known)) { console.error(`Seelen was asked for ${cmd}`); throw new Error(cmd); } return known[cmd](args); },
    };
    window.__SLU_WIDGET = widget;
  }, { widget: widgets.find((w) => w.id === id), themes, monitors, appWindows: extra.appWindows ?? appWindows, previews, wegItems: extra.wegItems, notes: extra.notes });
  await p.goto("http://tauri.localhost/vanilla/third_party/index.html");
  await p.addScriptTag({ type: "module", content: js });
  return { p, calls, push, asked: (cmd) => calls.filter(([c]) => c === cmd) };
}

const home = await open("@ondah/home");
await home.p.getByText("What comes first today?").waitFor();
await home.p.waitForTimeout(400);
assert.ok(home.asked("set_current_widget_status").length, "Home says it is ready");
assert.ok(home.asked("plugin:window|show").length, "Home is shown");
assert.deepEqual(home.asked("set_self_position")[0][1].rect, monitors[0].rect, "Home fills the screen");
assert.equal(home.asked("plugin:window|set_focusable")[0][1].value, true, "Home can be typed in");
await home.p.screenshot({ path: path.join(out, "seelen-home.png") });
await home.p.getByRole("button", { name: "Plan today" }).click(); await home.p.getByRole("button", { name: "Hypertension lecture and notes" }).click();
await home.p.getByRole("button", { name: "Set today" }).click();
await home.p.getByRole("heading", { name: "Hypertension lecture and notes" }).waitFor();
assert.equal(fs.readdirSync(path.join(dir, "Todo/Plan")).length, 1);
await home.p.waitForTimeout(400);
await home.p.screenshot({ path: path.join(out, "seelen-home-plan.png") });
// Every installed app, by letter. The corner and Find can open a view of Home too.
await home.p.evaluate(() => window.fire("widget::triggered", { id: "@ondah/home", customArgs: { view: "apps" } })); await home.p.locator(".apps").getByRole("button", { name: "Spotify" }).waitFor(); assert.equal(await home.p.locator(".apps").getByText("Uninstall Thing").count(), 0); await home.p.waitForTimeout(400); await home.p.screenshot({ path: path.join(out, "seelen-home-apps.png") });
await home.p.getByLabel("Find an app").fill("calc"); await home.p.keyboard.press("Enter"); await home.p.waitForTimeout(200); assert.equal(home.asked("open_file").at(-1)[1].path, "shell:AppsFolder\\Calc!App"); await home.p.evaluate(() => window.fire("widget::triggered", { id: "@ondah/home", customArgs: { view: "settings" } })); await home.p.getByRole("heading", { name: "Settings" }).waitFor(); await home.p.keyboard.press("Escape"); await home.p.keyboard.press("Escape"); await home.p.waitForTimeout(400);

const memo = await open("@ondah/memo");
await memo.p.waitForTimeout(800);
assert.equal(memo.asked("plugin:window|show").length, 0, "Memo stays hidden until its shortcut");
await memo.p.evaluate(() => window.fire("widget::triggered", { id: "@ondah/memo", source: "Click" }));
await memo.p.waitForTimeout(500);
assert.ok(memo.asked("plugin:window|show").length, "Memo opens");
const box = memo.p.getByRole("textbox", { name: "Memo" });
assert.ok(await box.evaluate((e) => e === document.activeElement), "you can type at once");
await memo.p.screenshot({ path: path.join(out, "seelen-memo.png") });
console.log("memo places itself at", JSON.stringify(memo.asked("set_self_position").map((c) => c[1].rect)));
await box.fill("Buy milk tomorrow"); await box.press("Enter");
await memo.p.getByText("Added to To-do").waitFor();
assert.match(fs.readFileSync(path.join(dir, "Todo/To-do.md"), "utf8"), /Buy milk 📅/);
await memo.p.waitForTimeout(6500);
assert.ok(memo.asked("plugin:window|hide").length, "Memo closes by itself after saving");
await memo.p.evaluate(() => window.fire("widget::triggered", { id: "@ondah/memo", source: "Click" }));
await memo.p.waitForTimeout(300);
const before = memo.asked("plugin:window|hide").length;
await memo.p.keyboard.press("Escape");
await memo.p.waitForTimeout(500);
assert.ok(memo.asked("plugin:window|hide").length > before, "Escape closes it");
const shut = await open("@ondah/home", "light", false);
await shut.p.getByText("Home isn't allowed to reach your notes").waitFor();
assert.ok(shut.asked("plugin:window|show").length, "Home still shows when it is blocked");
// Study: quiet, its own space, and everything back afterwards.
const send = (body) => fetch(`http://127.0.0.1:${server.address().port}/study`, { method: "POST", headers: { "x-ondah-key": settings.all.key }, body: JSON.stringify(body) }).then((r) => r.json());
await home.p.getByRole("button", { name: "Start" }).click();
await home.p.getByRole("button", { name: "Pause" }).waitFor();
assert.deepEqual(home.asked("trigger_widget")[0][1].payload, { id: "@ondah/study" }, "Home tells the bar");
const bar = await open("@ondah/study");
await bar.p.locator(".bar b").waitFor(); await bar.p.waitForTimeout(300); await bar.p.screenshot({ path: path.join(out, "study-rest.png") }); await bar.p.locator(".bar").hover();
await bar.p.getByRole("button", { name: "Done" }).waitFor();
await bar.p.waitForTimeout(700);
assert.ok(bar.asked("plugin:window|show").length && bar.asked("plugin:window|set_content_protected")[0][1].value);
assert.equal(bar.asked("set_notifications_mode")[0][1].mode, "PriorityOnly");
assert.equal(bar.asked("create_workspace").length, 1);
assert.deepEqual(bar.asked("rename_workspace")[0][1], { workspaceId: "made", name: "Study" });
{ const { left, right, bottom } = bar.asked("set_self_position").at(-1)[1].rect; assert.ok(right > 1380 && right <= 1410 && bottom === 900 && left < right, "the clock sits beside the drop"); }
console.log("bar places itself at", JSON.stringify(bar.asked("set_self_position").at(-1)[1].rect));
await bar.p.screenshot({ path: path.join(out, "seelen-bar.png") });
await bar.p.getByRole("button", { name: "Done" }).click();
await bar.p.waitForTimeout(900);
assert.equal(bar.asked("set_notifications_mode").at(-1)[1].mode, "All");
assert.equal(bar.asked("switch_workspace").at(-1)[1].workspaceId, "one", "back to the space from before");
assert.ok(bar.asked("plugin:window|hide").length);
assert.equal(await bar.p.evaluate(() => localStorage.getItem("ondah-before")), "null");
assert.match(fs.readFileSync(path.join(dir, "Todo/To-do.md"), "utf8"), /- \[x] Hypertension/);
// Sticky notes only take the keyboard while one is open.
const notes = await open("@ondah/notes");
await notes.p.waitForTimeout(500);
assert.equal(notes.asked("plugin:window|show").length, 0, "nothing at the top while there are no notes");
await notes.p.evaluate(() => window.fire("widget::triggered", { id: "@ondah/notes", source: "Click" }));
await notes.p.getByRole("textbox", { name: "New sticky note" }).waitFor();
await notes.p.waitForTimeout(400);
assert.equal(notes.asked("plugin:window|set_focusable").at(-1)[1].value, true);
await notes.p.keyboard.press("Escape");
await notes.p.waitForTimeout(400);
assert.equal(notes.asked("plugin:window|set_focusable").at(-1)[1].value, false);
console.log("notes place themselves at", JSON.stringify(notes.asked("set_self_position").at(-1)[1].rect));
// All windows: shelves, then typing, then only the study shelf.
const spaces = [{ id: "s", name: "Study", windows: ["kula", "lecture"] }, { id: "one", name: "Everyday", windows: ["canvas", "spotify", "notepad"] }, { id: "ai", name: "AI", windows: ["claude"] }];
const fire = (w, args) => w.p.evaluate((a) => window.fire("widget::triggered", { id: "x", customArgs: a }), args);
for (const scheme of ["light", "dark"]) {
  const all = await open("@ondah/windows", scheme);
  await all.p.evaluate((s) => { window.spaces = s; }, spaces);
  await all.p.waitForTimeout(500);
  await fire(all);
  await all.p.getByRole("button", { name: "Open Spotify" }).waitFor();
  await all.p.waitForTimeout(500);
  await all.p.screenshot({ path: path.join(out, `windows-${scheme}.png`) });
  assert.equal(await all.p.locator(".card").count(), 6);
  await all.p.keyboard.type("chr");
  await all.p.locator(".large").waitFor(); await all.p.waitForTimeout(500);
  assert.equal(await all.p.locator(".typed li").count(), 2);
  await all.p.keyboard.press("ArrowDown"); await all.p.waitForTimeout(200);
  await all.p.screenshot({ path: path.join(out, `windows-typed-${scheme}.png`) });
  await all.p.keyboard.press("Enter"); await all.p.waitForTimeout(300);
  assert.deepEqual(all.asked("weg_toggle_window_state")[0][1], { id: "canvas", wasFocused: false });
  assert.ok(all.asked("plugin:window|hide").length);
  if (scheme === "light") {
    await send({ do: "start", task: "Renal" });
    await fire(all); await all.p.getByText("4 set aside until you are done").waitFor();
    assert.equal(await all.p.locator(".card").count(), 2);
    await all.p.waitForTimeout(300); await all.p.screenshot({ path: path.join(out, "windows-study.png") });
    await send({ do: "leave" });
    await all.p.keyboard.press("Escape");
  }
}

// Find: everything by name, notes by their words, and the memo at the end.
const find = await open("@ondah/find");
await find.p.waitForTimeout(500); await fire(find);
const ask = find.p.getByRole("combobox");
await find.p.getByText("Lecture 14, acid-base").waitFor(); await find.p.waitForTimeout(400);
const shown = () => find.p.evaluate(() => getComputedStyle(document.documentElement).opacity);
assert.equal(await shown(), "1", "it can be seen"); await fire(find); await find.p.waitForTimeout(500); assert.equal(await shown(), "0", "the same key puts it away"); await fire(find); await find.p.waitForTimeout(500); assert.equal(await shown(), "1");
await find.p.screenshot({ path: path.join(out, "find-open.png") });
await ask.fill("spot"); await find.p.keyboard.press("Enter"); await find.p.waitForTimeout(300);
assert.equal(find.asked("weg_toggle_window_state")[0][1].id, "spotify", "an open window comes before its app");
await fire(find); await find.p.waitForTimeout(400);
await ask.fill("calc"); await find.p.keyboard.press("Enter"); await find.p.waitForTimeout(300);
assert.equal(find.asked("open_file")[0][1].path, "shell:AppsFolder\\Calc!App");
await fire(find); await find.p.waitForTimeout(400);
await ask.fill("(12 + 3) * 4"); await find.p.getByRole("option", { name: /^60/ }).waitFor(); await find.p.screenshot({ path: path.join(out, "find-sum.png") }); await find.p.evaluate(() => { window.copied = ""; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.copied = t; } } }); }); await find.p.keyboard.press("Enter"); await find.p.waitForTimeout(300); assert.equal(await find.p.evaluate(() => window.copied), "60");
await fire(find); await find.p.waitForTimeout(400); await ask.fill("spotfy"); await find.p.getByRole("option", { name: /Spotify/ }).first().waitFor();
await ask.fill("call mum tomorrow at 5pm"); await find.p.getByText("Add it to your to-dos, tomorrow at 5:00 PM").waitFor(); await find.p.screenshot({ path: path.join(out, "find-todo.png") }); await find.p.keyboard.press("Enter"); await find.p.waitForTimeout(500); assert.match(fs.readFileSync(path.join(dir, "Todo/To-do.md"), "utf8"), /- \[ ] Call mum.*17:00/);
await fire(find); await find.p.waitForTimeout(400);
await server.apps.listen(0); await ask.fill("under"); await find.p.getByRole("option", { name: /Understory/ }).waitFor(); await find.p.keyboard.press("Enter"); await find.p.waitForTimeout(400); assert.match(appWindow, /^http:\/\/[0-9a-f]{32}\.localhost:\d+\/d\.html$/);
// A tab in Chrome: Chrome picks it, then its window comes forward.
await fire(find); await find.p.waitForTimeout(400);
{ const door = (b) => fetch(`http://127.0.0.1:${server.address().port}/chrome`, { method: "POST", headers: { "x-ondah-key": settings.all.key }, body: JSON.stringify({ who: "chrome-test", ...b }) }).then((r) => r.json()); const first = await door({ was: 0, tabs: [{ id: 5, title: "Lecture 14, acid-base", url: "https://canvas.edu/l14" }] });
  await ask.fill("canvas.edu"); await find.p.getByRole("option", { name: /Lecture 14, acid-base ?canvas\.edu/ }).waitFor(); await find.p.screenshot({ path: path.join(out, "find-tab.png") }); const had = find.asked("weg_toggle_window_state").length, told = door({ was: first.n }); await find.p.keyboard.press("Enter"); assert.deepEqual((await told).go, [5]); door({ was: 0, went: [5] }); await find.p.waitForTimeout(600); assert.equal(find.asked("weg_toggle_window_state").length, had + 1); assert.equal(find.asked("weg_toggle_window_state").at(-1)[1].id, "lecture"); }
await fire(find); await find.p.waitForTimeout(400);
await ask.fill("two or more"); await find.p.getByText("Two or more readings").waitFor(); await find.p.keyboard.press("Enter"); await find.p.waitForTimeout(400);
assert.deepEqual(opened, ["Hypertension.md"]);
{ // Left at once, right when it is there. Tab goes across, and a script is only shown in its folder.
  await fire(find); await find.p.waitForTimeout(400); const left = find.p.locator("#found"), right = find.p.locator("#inside");
  await right.getByRole("option", { name: /Spotify/ }).first().waitFor(); assert.ok(await right.getByText("All apps", { exact: true }).count(), "every app while nothing is typed");
  await ask.fill("file extensions"); await left.getByRole("option", { name: /^file extensions/ }).waitFor(); await right.getByRole("option", { name: /guide/ }).or(left.getByRole("option", { name: /guide/ })).first().waitFor(); await left.getByRole("option", { name: /^File extensions ?Show the/ }).waitFor(); assert.equal(await left.getByText("FileExtensions.reg").count(), 0, "a space parts words");
  await find.p.waitForTimeout(400); await find.p.screenshot({ path: path.join(out, "find-files.png") });
  await ask.fill("loop diuretics"); await right.locator("mark").first().waitFor(); assert.equal(await right.getByRole("option").count(), 3); await right.getByText("1 scan can be read once Organizer is open.").waitFor();
  assert.equal(await right.getByRole("option", { selected: true }).count(), 1, "nothing on the left fits, so Enter means the right"); await find.p.keyboard.press("Tab"); assert.equal(await left.getByRole("option", { selected: true }).count(), 1); await find.p.keyboard.press("Tab"); await find.p.keyboard.press("ArrowDown"); assert.equal(await right.getByRole("option", { selected: true }).count(), 1); await find.p.waitForTimeout(250); await find.p.screenshot({ path: path.join(out, "find-inside.png") });
  await find.p.keyboard.press("Control+Enter"); await find.p.waitForTimeout(400); assert.match(opened.at(-1), /^in its folder: /);
  await fire(find); await find.p.waitForTimeout(400); await ask.fill("fileextensions"); await find.p.keyboard.press("Enter"); await find.p.waitForTimeout(300); assert.deepEqual([find.asked("run").at(-1)[1].program, find.asked("run").at(-1)[1].args], ["control.exe", "folders"]); await fire(find); await find.p.waitForTimeout(400); await ask.fill("fileextensions"); await left.getByRole("option", { name: /FileExtensions\.reg/ }).click(); await find.p.waitForTimeout(400); assert.equal(opened.at(-1), "in its folder: FileExtensions.reg");
}
await fire(find); await find.p.waitForTimeout(400);
await ask.fill("s"); await ask.fill("hyper"); await find.p.getByRole("option", { name: /Hypertension/ }).first().waitFor(); await find.p.waitForTimeout(300);
await find.p.screenshot({ path: path.join(out, "find-typed.png") });
await ask.fill("call the lab"); await find.p.getByText("Add it to your to-dos").waitFor(); await find.p.keyboard.press("ArrowDown"); await find.p.keyboard.press("Enter"); await find.p.waitForTimeout(300);
assert.deepEqual(find.asked("trigger_widget").at(-1)[1].payload, { id: "@ondah/memo", customArgs: { text: "call the lab" } });
await fire(memo, { text: "call the lab" }); await memo.p.waitForTimeout(400);
assert.equal(await box.inputValue(), "call the lab");
await fire(find); await find.p.waitForTimeout(400);
await ask.fill("tidy"); await find.p.waitForTimeout(300); await find.p.keyboard.press("Enter"); await find.p.waitForTimeout(300);
assert.equal(find.asked("state_write_settings")[0][1].settings.byWidget["@seelen/window-manager"].enabled, true);
// The AI space is made once and filled with T3 Code. It isn't offered while you study.
await fire(find); await find.p.waitForTimeout(400);
await ask.fill("ai space"); await find.p.getByRole("option", { name: /AI space/ }).waitFor(); await find.p.keyboard.press("Enter"); await find.p.waitForTimeout(400);
assert.deepEqual(find.asked("rename_workspace")[0][1], { workspaceId: "made", name: "AI" });
assert.equal(find.asked("open_file").at(-1)[1].path, "C:/x/T3.lnk");
await find.p.evaluate(() => { window.spaces = [{ id: "one", name: null, windows: [] }, { id: "ai", name: "AI", windows: [] }]; });
await fire(find); await find.p.waitForTimeout(400);
await ask.fill("ai space"); await find.p.waitForTimeout(300); await find.p.keyboard.press("Enter"); await find.p.waitForTimeout(400);
assert.equal(find.asked("switch_workspace").at(-1)[1].workspaceId, "ai"); assert.equal(find.asked("create_workspace").length, 1);
await send({ do: "start", task: "Renal" });
await fire(find); await find.p.waitForTimeout(400);
await ask.fill("ai space"); await find.p.waitForTimeout(500); assert.equal(await find.p.getByRole("option", { name: /^AI space/ }).filter({ hasText: "T3 Code" }).count(), 0);
await ask.fill("t3 code"); await find.p.waitForTimeout(500); assert.equal(await find.p.getByRole("option", { name: /Beta/ }).count(), 0);
await send({ do: "leave" }); await find.p.keyboard.press("Escape");
await fire(find); await find.p.waitForTimeout(400);
await ask.fill("exam"); await find.p.waitForTimeout(300); await find.p.keyboard.press("Enter");
assert.equal(find.asked("app_exit").length, 0, "it asks first");
await find.p.getByRole("button", { name: "Yes" }).click();
await find.p.getByText("Still running: Windhawk").waitFor();
await find.p.getByRole("button", { name: "Close Seelen" }).click(); await find.p.waitForTimeout(1500);
assert.equal(find.asked("app_exit").length, 1); assert.ok(stopped);
// The dock and the ink drop.
const kept = (id, displayName, exe, pinned = true) => ({ type: "AppOrFile", id, displayName, umid: null, path: `C:\\${exe}`, pinned, preventPinning: false, relaunch: null });
const wegItems = { isReorderDisabled: false, left: [{ type: "Plugin", id: "p", plugin: "@seelen/start" }], center: [kept("1", "Google Chrome", "chrome.exe"), kept("2", "Kula", "kula.exe"), kept("3", "Anki", "anki.exe"), kept("4", "File Explorer", "explorer.exe")], right: [{ type: "Media", id: "m" }] };
const exe = { canvas: "chrome.exe", lecture: "chrome.exe", kula: "kula.exe", spotify: "spotify.exe", claude: "claude.exe", notepad: "notepad.exe" };
const edgeWindows = appWindows.map((w) => ({ ...w, umid: null, process: { path: `C:\\${exe[w.id]}` }, isIconic: false, isFullscreen: false, attention: "None" }));
let nid = 0;
const note = (app, minutes, ...texts) => ({ id: ++nid, appName: app, appUmid: `${app}!App`, date: Date.now() - minutes * 60_000, content: { "@launch": `open=${nid}`, "@activationType": "Foreground", visual: { binding: { $value: texts.map((t) => ({ text: { "@id": null, $value: t } })) } } } });
const waitingNotes = [note("WhatsApp", 4, "Priya", "Can you cover the clinic desk on Friday?"), note("Google Chrome", 12, "Path small group", "Starts in 30 minutes, room 204", "calendar.google.com"), note("WhatsApp", 40, "Study group", "Sam: slides are up"), note("Outlook", 65, "Dr. Lee", "Journal club moved", "We will meet on Thursday instead, same room as last time."), note("Outlook", 90, "Canvas Notifications", "New grade posted"), note("Outlook", 200, "newsletter@shop.com", "48 hours only"), note("Steam", 300, "Update ready"), note("WhatsApp", 30, "Mona", "home by 7")];
for (const scheme of ["light", "dark"]) {
  const e = await open("@ondah/edge", scheme, true, { notes: waitingNotes, wegItems, appWindows: edgeWindows, size: { width: 1440, height: 520 } });
  const at = async (x, y, ms = 500) => { e.push("global-mouse-move", [x, y + 380]); await e.p.mouse.move(x, y); await e.p.waitForTimeout(ms); };
  const through = () => e.asked("plugin:window|set_ignore_cursor_events").at(-1)[1].value;
  await e.p.addStyleTag({ content: `html{background:${scheme === "light" ? "#fff" : "#101114"} !important}` });
  await e.p.waitForTimeout(700);
  assert.deepEqual(e.asked("set_self_position").at(-1)[1].rect, { left: 0, top: 380, right: 1440, bottom: 900 }, "it lies along the bottom");
  assert.equal(through(), true, "clicks go through it");
  assert.equal(e.asked("register_app_bar").length, 0, "it takes no space");
  await e.p.screenshot({ path: path.join(out, `edge-rest-${scheme}.png`) });
  await at(700, 200); assert.equal(await e.p.locator(".up, .spread").count(), 0, "nothing opens by itself");
  await at(720, 519, 80); await at(720, 300, 500); assert.equal(await e.p.locator(".up").count(), 0, "passing by does nothing");
  await at(720, 519, 750); assert.equal(await e.p.locator(".up").count(), 1, "the dock comes up");
  assert.deepEqual(await e.p.locator(".dock button").allInnerTexts(), ["Home", "Find", "Chrome", "Kula", "Anki", "Files", "Claude", "Notepad", "Spotify"]);
  await e.p.screenshot({ path: path.join(out, `edge-dock-${scheme}.png`) });
  const spot = await e.p.getByRole("button", { name: "Kula, open" }).boundingBox();
  await at(spot.x + 20, spot.y + 10, 200); assert.equal(through(), false, "the dock can be clicked");
  await e.p.mouse.click(spot.x + 20, spot.y + 10); await e.p.waitForTimeout(150);
  assert.deepEqual(e.asked("weg_toggle_window_state")[0][1], { id: "kula", wasFocused: false });
  await e.p.waitForTimeout(400); assert.equal(await e.p.locator(".up").count(), 0, "it goes away after a choice");
  await at(720, 200); await at(720, 519, 750);
  await e.p.getByRole("button", { name: "Anki" }).click(); await e.p.waitForTimeout(100);
  assert.equal(e.asked("run")[0][1].program, "C:\\anki.exe");
  await at(720, 200); await at(720, 519, 750);
  await e.p.getByRole("button", { name: "Spotify, open" }).click({ button: "right" }); await e.p.waitForTimeout(100);
  assert.deepEqual(e.asked("trigger_context_menu")[0][1].menu.items.map((i) => i.label ?? "-"), ["Open Spotify again", "Keep in the dock", "-", "Close", "Quit, nothing left running", "Leave alone: never slow or quit it"]);
  await e.p.evaluate(() => window.fire("ondah::dock", { key: "keep" })); await e.p.waitForTimeout(200);
  assert.equal(e.asked("state_write_weg_items")[0][1].items.center.at(-1).displayName, "Spotify");
  assert.equal(e.asked("plugin:event|emit")[0][1].event, "hidden::sync-dock-items");
  assert.equal(e.asked("plugin:event|emit")[0][1].payload.state.items.length, 9);
  // Quit asks the windows first, and ends the rest only once they are gone.
  { const had = ended.length, at0 = e.asked("weg_close_app").length; await e.p.evaluate(() => window.fire("ondah::dock", { key: "quit" })); await e.p.waitForTimeout(600); assert.equal(e.asked("weg_close_app").length, at0 + 1); assert.equal(ended.length, had, "not while a window is open"); assert.equal(e.asked("weg_kill_app").length, 0);
    e.push("user::windows-changed", edgeWindows.filter((w) => w.id !== "spotify")); await e.p.waitForTimeout(2200); assert.equal(ended.length, had + 1); assert.match(ended.at(-1), /spotify\.exe$/i); e.push("user::windows-changed", edgeWindows); await e.p.waitForTimeout(200); }
  await e.p.evaluate(() => window.fire("ondah::dock", { key: "alone" })); await e.p.waitForTimeout(200); assert.equal(pace.alone[0].name, "Spotify"); await at(720, 200); await at(720, 519, 750);
  await e.p.getByRole("button", { name: "Spotify, open" }).click({ button: "right" }); await e.p.waitForTimeout(100); assert.deepEqual(e.asked("trigger_context_menu").at(-1)[1].menu.items.map((i) => i.label ?? "-").slice(-2), ["Close", "Stop leaving it alone"]); await e.p.evaluate(() => window.fire("ondah::dock", { key: "touch" })); await e.p.waitForTimeout(200); assert.equal(pace.alone.length, 0);
  // What is playing.
  const song = { umid: "Spotify!App", title: "A rather long song name that has to be cut", author: "Somebody", owner: { name: "Spotify" }, playing: true, default: true, availableControls: { previous: true, next: true } };
  assert.equal(await e.p.locator(".song").count(), 0); e.push("media-sessions", [{ ...song, umid: "Chrome", title: "Lecture 14", default: false, playing: false }, song]); await at(720, 200); await at(720, 519, 750);
  await e.p.getByRole("button", { name: "Pause", exact: true }).click(); await e.p.getByRole("button", { name: "Next", exact: true }).click(); await e.p.waitForTimeout(100);
  assert.deepEqual([e.asked("media_toggle_play_pause")[0][1].id, e.asked("media_next")[0][1].id], ["Spotify!App", "Spotify!App"]); await e.p.screenshot({ path: path.join(out, `edge-song-${scheme}.png`) });
  e.push("media-sessions", [{ ...song, playing: false }]); await e.p.getByRole("button", { name: "Play", exact: true }).waitFor(); await e.p.locator(".song").click(); await e.p.waitForTimeout(100); assert.equal(e.asked("trigger_widget").at(-1)[1].payload.id, "@seelen/media-popup");
  e.push("media-sessions", []); await e.p.waitForTimeout(200); assert.equal(await e.p.locator(".song, .tune").count(), 0);
  // Pictures of an app's windows.
  await at(720, 200); await at(720, 519, 750); assert.equal(await e.p.locator(".peek.on").count(), 0);
  const over = async (name, ms) => { const r = await e.p.getByRole("button", { name, exact: true }).boundingBox(); await at(r.x + r.width / 2, r.y + r.height / 2, ms); };
  await over("Kula, open", 100); assert.equal(await e.p.locator(".peek.on").count(), 0, "not at once"); await e.p.waitForTimeout(450); assert.equal(await e.p.locator(".peek.on").count(), 1);
  const alive = e.asked("update_window_previews").at(-1)[1], face = await e.p.locator(".peek .face").first().boundingBox();
  assert.equal(alive.targets[0].id, "kula"); assert.ok(Math.abs(alive.targets[0].rect.left - face.x) <= 1 && Math.abs(alive.targets[0].rect.bottom - face.y - face.height) <= 1, "the living picture lies on the still one");
  await e.p.screenshot({ path: path.join(out, `edge-peek-${scheme}.png`) });
  await over("Chrome, open", 500); assert.ok(e.asked("clear_window_previews").some((c) => c[1].session === alive.session), "the old ones are let go"); const chrome = await e.p.locator(".peek .face").count(); assert.equal(chrome, edgeWindows.filter((w) => w.process.path.endsWith("chrome.exe")).length);
  await e.p.screenshot({ path: path.join(out, `edge-peek-many-${scheme}.png`) });
  const pic = await e.p.locator(".peek .face").last().boundingBox(), lastId = await e.p.locator(".peek .face").last().getAttribute("data-window");
  await at(pic.x + 30, pic.y + pic.height + 14, 120); await at(pic.x + 30, pic.y + 40, 700); assert.equal(await e.p.locator(".peek.on").count(), 1, "you can go up to it"); assert.equal(through(), false, "and click it");
  await e.p.locator(".seen").last().getByRole("button", { name: /^Close/ }).click(); await e.p.waitForTimeout(100); assert.equal(e.asked("weg_close_app").at(-1)[1].id, lastId);
  e.push("user::windows-changed", edgeWindows.filter((w) => w.id !== lastId)); await e.p.waitForTimeout(250); assert.equal(await e.p.locator(".peek .face").count(), chrome - 1); e.push("user::windows-changed", edgeWindows); await e.p.waitForTimeout(250);
  await over("Anki", 600); assert.equal(await e.p.locator(".peek.on").count(), 0, "nothing open, nothing shown");
  await e.p.evaluate(() => { window.noLive = true; }); await over("Chrome, open", 700); assert.ok(await e.p.locator(".peek img").count(), "a still picture without the living one");
  await e.p.locator(".peek .face").last().click(); await e.p.waitForTimeout(450); assert.deepEqual(e.asked("weg_toggle_window_state").at(-1)[1], { id: lastId, wasFocused: false }); assert.equal(await e.p.locator(".up, .peek.on").count(), 0);
  const asks = e.asked("update_window_previews").length; await e.p.waitForTimeout(2300); assert.equal(e.asked("update_window_previews").length, asks, "nothing goes on in the background");
  await e.p.evaluate(() => { window.noLive = false; });
  // The drop.
  await at(1420, 500, 900); assert.equal(await e.p.locator(".spread").count(), 1, "the drop spreads");
  for (const words of ["82%, 4 hours left", "Connected", "FiiO EH11", "2 need you"]) await e.p.locator(".panel > .row").getByText(words, { exact: true }).waitFor();
  await e.p.screenshot({ path: path.join(out, `edge-panel-${scheme}.png`) });
  const bar = await e.p.getByRole("slider", { name: "Sound" }).boundingBox();
  await at(bar.x + 20, bar.y + 12, 100); assert.equal(through(), false);
  await e.p.mouse.down(); await e.p.mouse.move(bar.x + bar.width / 2, bar.y + 12, { steps: 9 }); await at(bar.x + bar.width / 2, 100, 600);
  assert.equal(await e.p.locator(".spread").count(), 1, "it stays while you drag"); await e.p.mouse.up();
  assert.ok(e.asked("set_volume_level").length && e.asked("set_volume_level").length < 9); assert.ok(Math.abs(e.asked("set_volume_level").at(-1)[1].level - 0.5) < 0.06);
  await e.p.getByRole("button", { name: "Connected" }).click(); await e.p.waitForTimeout(100);
  assert.deepEqual(e.asked("trigger_widget").at(-1)[1].payload, { id: "@seelen/network-popup", monitorId: null, desiredPosition: { x: 1428, y: 888 }, alignX: "End", alignY: "End" });
  await at(700, 100, 700); assert.equal(await e.p.locator(".spread").count(), 0); assert.equal(through(), true);
  e.push("batteries-status", [{ percentage: 12, state: "discharging", timeToEmpty: null }]); await e.p.waitForTimeout(400);
  assert.equal(await e.p.locator("#ondah.low").count(), 1);
  await e.p.screenshot({ path: path.join(out, `edge-low-${scheme}.png`), clip: { x: 1140, y: 340, width: 300, height: 180 } });
  // Messages, by who needs an answer.
  await at(1420, 500, 900); await e.p.getByRole("button", { name: "2 need you" }).click(); await e.p.waitForTimeout(200);
  assert.deepEqual(await e.p.locator(".mail:not(.more) h2, .mail:not(.more) .who b, .mail:not(.more) .fold button:first-child").allInnerTexts().then((x) => x.map((t) => t.replace(/\s+/g, " "))), ["Needs you", "Path small group", "Priya", "People", "Mona", "Group chats", "Study group", "Email", "Dr. Lee", "Updates 2", "Other apps 1"]);
  await e.p.screenshot({ path: path.join(out, `edge-mail-${scheme}.png`) });
  const press = async (name, exact = true) => { const b = e.p.locator(".mail:not(.more)").getByRole("button", { name, exact }).first(); await b.scrollIntoViewIfNeeded(); const r = await b.boundingBox(); await at(r.x + r.width / 2, r.y + r.height / 2, 60); await b.click(); await e.p.waitForTimeout(120); };
  await press("Dr. Lee", false); await e.p.screenshot({ path: path.join(out, `edge-mail-open-${scheme}.png`) });
  await press("Open"); assert.deepEqual(e.asked("activate_notification").at(-1)[1], { id: 4, umid: "Outlook!App", args: "open=4", activationType: "Foreground", inputData: {} });
  await press("Important"); assert.equal(await e.p.locator(".mail:not(.more) section").first().getByText("Dr. Lee").count(), 1, "it moves up"); await press("Dr. Lee", false); await press("Important");
  await press("Mona", false); await press("Later"); await press("3 hours"); assert.equal(await e.p.locator(".mail:not(.more) .who b", { hasText: "Mona" }).count(), 0); await press("Later", false); assert.equal(await e.p.locator(".mail:not(.more) .who b", { hasText: "Mona" }).count(), 1);
  await press("Mona", false); await press("Bring back");
  await press("Updates", false); await press("Clear all"); assert.deepEqual(e.asked("notifications_close").map((c) => c[1].id), [5, 6]); await e.p.getByText("That didn't work").waitFor();
  assert.equal(await e.p.evaluate(() => JSON.stringify(localStorage).includes("clinic desk")), false, "no message text is kept");
  e.push("notifications", waitingNotes.slice(6)); await e.p.waitForTimeout(300); assert.equal(await e.p.locator(".mail:not(.more) .who b").allInnerTexts().then((x) => x.join()), "Mona");
  await press("Back"); await e.p.getByRole("button", { name: "1 waiting" }).waitFor(); e.push("notifications", waitingNotes); await at(700, 100, 700);
  // Drives, and the rest of the corner.
  plugged = [{ id: "USB\\V1", name: "LECTURES", about: "E:, 64 GB" }]; ejects = ["used", "out"];
  await at(1420, 500, 1000); await e.p.locator(".panel > .row").getByText("LECTURES").waitFor(); await e.p.screenshot({ path: path.join(out, `edge-drive-${scheme}.png`) });
  const take = e.p.locator(".row").getByRole("button", { name: "Eject" }); { const r = await take.boundingBox(); await at(r.x + 10, r.y + 10, 60); }
  await take.click(); await e.p.getByText("Still in use").waitFor(); await take.click(); await e.p.getByText("Safe to unplug").waitFor();
  await at(700, 100, 700); plugged = [{ id: "USB\\V1", name: "LECTURES", about: "E:, 64 GB" }, { id: "USB\\V2", name: "Samsung T7", about: "F:, 1 TB" }]; ejects = ["used", "out"];
  await at(1420, 500, 1000); await e.p.getByText("2 connected").waitFor(); { const r = await e.p.getByRole("button", { name: "Show", exact: true }).boundingBox(); await at(r.x + 10, r.y + 10, 60); } await e.p.getByRole("button", { name: "Show", exact: true }).click(); await e.p.waitForTimeout(150);
  await e.p.screenshot({ path: path.join(out, `edge-more-${scheme}.png`) });
  const tap = async (name) => { const b = e.p.locator(".more:not([hidden])").getByRole("button", { name, exact: true }).first(); await b.scrollIntoViewIfNeeded(); const r = await b.boundingBox(); await at(r.x + r.width / 2, r.y + r.height / 2, 60); await b.click(); await e.p.waitForTimeout(150); };
  await tap("Eject"); await e.p.getByText("Something still uses LECTURES. Close its files and try again.").waitFor(); await e.p.screenshot({ path: path.join(out, `edge-more-used-${scheme}.png`) }); await tap("Eject"); await e.p.getByText("You can unplug LECTURES now.").waitFor(); assert.equal(await e.p.locator(".more:not([hidden]) li.thing").count(), 2);
  await tap("Disconnect"); assert.deepEqual(e.asked("disconnect_bluetooth_device").at(-1)[1], { id: "h" });
  await tap("Headphones (FiiO EH11)"); assert.deepEqual(e.asked("media_set_default_device").map((c) => c[1]).slice(-2), [{ id: "hp", role: "multimedia" }, { id: "hp", role: "console" }]);
  await tap("Airplane mode"); assert.deepEqual(e.asked("set_radios_state").map((c) => c[1]).slice(-2), [{ kind: "WiFi", enabled: false }, { kind: "Bluetooth", enabled: false }]);
  e.push("radio::changed", [{ kind: "WiFi", isEnabled: false }, { kind: "Bluetooth", isEnabled: false }]); await e.p.waitForTimeout(150); assert.equal(await e.p.getByRole("button", { name: "Airplane mode" }).getAttribute("aria-pressed"), "true");
  await tap("Airplane mode"); assert.deepEqual(e.asked("set_radios_state").at(-1)[1], { kind: "Bluetooth", enabled: true });
  await tap("Mobile hotspot"); assert.deepEqual(e.asked("set_network_hotspot_state")[0][1], { enabled: true }); await tap("Microphone off"); assert.equal(e.asked("media_toggle_mute").at(-1)[1].deviceId, "mic");
  await e.p.locator(".more:not([hidden]) .list").evaluate((x) => x.scrollTo(0, 9999)); await e.p.screenshot({ path: path.join(out, `edge-more-end-${scheme}.png`) });
  up = { ...up, ready: null, busy: "" };
  await tap("Check for updates"); await e.p.getByText("Version 0.14.0 is ready").waitFor(); await e.p.getByText("Study has Understory").waitFor(); await e.p.locator(".more:not([hidden]) .list").evaluate((x) => x.scrollTo(0, 9999)); await e.p.screenshot({ path: path.join(out, `edge-update-${scheme}.png`) });
  await tap("Update"); await e.p.getByText("Updating. The screen goes plain").waitFor(); up = { ...up, busy: "", last: { ok: false, version: "0.14.0", words: "The version you had is back. The reason: a test." } }; await e.p.getByText("The last update didn't go on.").waitFor(); up = { ...up, ready: null, last: null };
  // App speed: off until you turn it on, and every app is yours to leave alone.
  await tap("App speed"); const speedPage = e.p.locator(".more:not([hidden])"); assert.equal(await speedPage.getByRole("button", { name: "Off" }).getAttribute("aria-pressed"), "true"); await speedPage.getByText("Slows its own tabs").waitFor();
  const tapIn = async (name) => { const b = speedPage.getByRole("button", { name, exact: true }); await b.scrollIntoViewIfNeeded(); const r = await b.boundingBox(); await at(r.x + r.width / 2, r.y + r.height / 2, 60); await b.click(); await e.p.waitForTimeout(200); };
  await tapIn("30 min"); assert.equal(pace.after, 30); await tapIn("Leave Notepad alone"); assert.equal(pace.alone[0].name, "Notepad"); await speedPage.getByText("Never slowed or quit").waitFor(); await speedPage.locator(".list").evaluate((x) => x.scrollTo(0, 0)); await e.p.screenshot({ path: path.join(out, `edge-speed-${scheme}.png`) });
  pace = { ...pace, after: 0, alone: [], slowed: [] }; await tapIn("Off"); await tapIn("Back");
  await tap("Night light"); assert.equal(e.asked("run").at(-1)[1].program, "ms-settings:nightlight"); await e.p.waitForTimeout(500); assert.equal(await e.p.locator(".spread").count(), 0); plugged = [];
  e.push("radio::changed", [{ kind: "WiFi", isEnabled: true }, { kind: "Bluetooth", isEnabled: true }]); await at(700, 100, 700);
  // From the keyboard, then away with Escape.
  await fire(e); await e.p.waitForTimeout(500); assert.equal(e.asked("plugin:window|set_focusable").at(-1)[1].value, true);
  assert.ok(await e.p.evaluate(() => document.querySelector(".panel").contains(document.activeElement)));
  await e.p.keyboard.press("Escape"); await e.p.waitForTimeout(400); assert.equal(await e.p.locator(".spread").count(), 0); assert.equal(e.asked("plugin:window|set_focusable").at(-1)[1].value, false);
  // Hidden for good, it still answers in the corner itself.
  await at(1420, 500, 700); await e.p.getByRole("button", { name: "Hide the drop" }).click(); await at(700, 100, 700);
  assert.equal(await e.p.locator(".drop").evaluate((x) => getComputedStyle(x).opacity), "0");
  await at(1415, 495, 700); assert.equal(await e.p.locator(".spread").count(), 0); await at(1439, 519, 700); assert.equal(await e.p.locator(".spread").count(), 1);
  await e.p.getByRole("button", { name: "Show the drop" }).click(); await at(700, 100, 700);
  // While you study, only what is in that space.
  e.push("virtual-desktops::changed", { monitors: { a: { active_workspace: "s", workspaces: [[{ id: "s", name: "Study", windows: ["kula", "lecture"] }]] } } });
  await at(720, 519, 750); assert.deepEqual(await e.p.locator(".dock button").allInnerTexts(), ["Home", "Find", "Chrome", "Kula"]);
  // A full screen gets all of it.
  e.push("user::windows-changed", edgeWindows.map((w) => ({ ...w, isFullscreen: w.id === "kula" }))); await e.p.waitForTimeout(500);
  assert.equal(await e.p.locator("#ondah").evaluate((x) => getComputedStyle(x).visibility), "hidden"); assert.equal(await e.p.locator(".up").count(), 0);
  await at(1420, 500, 700); assert.equal(await e.p.locator(".spread").count(), 0);
}
const night = await open("@ondah/home", "dark");
await night.p.waitForTimeout(1200); await night.p.screenshot({ path: path.join(out, "seelen-home-night.png") });
// Your pages in windows of their own: named and sorted your way in the dock and in All windows.
{ fs.mkdirSync(path.join(dir, "Pages"), { recursive: true }); fs.writeFileSync(path.join(dir, "Pages/Pages.md"), "# Pages\n\n## Class\n- [Canvas](https://canvas.edu/)\n- [Lecture videos](https://video.edu/14)\n");
  await fetch(`http://127.0.0.1:${server.address().port}/chrome`, { method: "POST", headers: { "x-ondah-key": settings.all.key }, body: JSON.stringify({ who: "chrome-test", was: 0, tabs: [{ id: 1, title: "Lecture 14, acid-base", url: "https://video.edu/14", on: true, own: true }, { id: 2, title: "Canvas: CSI II modules", url: "https://canvas.edu/", on: true, own: true }] }) });
  const own = appWindows.map((w) => ({ ...w, umid: null, process: { path: w.appName === "Google Chrome" ? "C:\\chrome.exe" : `C:\\${w.id}.exe` }, isIconic: false, isFullscreen: false, attention: "None" }));
  const e = await open("@ondah/edge", "light", true, { notes: [], wegItems, appWindows: own, size: { width: 1440, height: 520 } }); await e.p.waitForTimeout(1600); await e.p.evaluate(() => document.querySelector("#ondah").firstElementChild); const names = await e.p.locator(".dock button").allTextContents(); assert.ok(names.join().endsWith("Canvas,Lecture videos") || names.join().includes("Canvas,Lecture videos"), names.join());
  const all = await open("@ondah/windows", "light", undefined, { appWindows: own }); await all.p.evaluate((x) => { window.spaces = x; }, spaces); await all.p.waitForTimeout(600); await fire(all); await all.p.waitForTimeout(900); await all.p.screenshot({ path: path.join(out, "windows-pages.png") }); const shelf = all.p.locator(".shelf", { has: all.p.getByRole("heading", { name: "Class" }) }); assert.deepEqual(await shelf.locator(".cap span").allInnerTexts(), ["Canvas", "Lecture videos"]); await all.p.screenshot({ path: path.join(out, "windows-pages.png") }); }
await browser.close(); server.close();
assert.deepEqual(problems, []);
console.log("ok: all seven widgets run inside Seelen's loader");
process.exit(0);
