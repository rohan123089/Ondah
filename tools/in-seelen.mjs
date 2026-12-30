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
await settings.change({ notes: dir, name: "Rohan" });
const blocker = { there: true, async on() { return ""; }, async off() { return ""; } };
// The same pages the real helper has, so an address used twice is noticed here.
const pages = Object.fromEntries([...fs.readFileSync(new URL("../helper/src/main.mjs", import.meta.url), "utf8").matchAll(/"(\/[\w/]*)": page\(/g)].map((m) => [m[1], "page"]));
const server = serve(settings, { blocker, pages });
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const loader = (await build({ entryPoints: [path.join(seelen, "src/ui/vanilla/third_party/index.ts")], bundle: true, write: false, outdir: "x", format: "esm" })).outputFiles;
const js = loader.find((f) => f.path.endsWith(".js")).text, css = loader.find((f) => f.path.endsWith(".css")).text;
const widgets = JSON.parse(fs.readFileSync(path.join(made, "widgets.json"), "utf8"));
for (const w of widgets) w.js = w.js.replaceAll("__ONDAH_PORT__", server.address().port).replaceAll("__ONDAH_KEY__", settings.all.key);
const themes = JSON.parse(fs.readFileSync(path.join(made, "themes.json"), "utf8"));
const monitors = [{ id: "a", name: "Laptop", rect: { left: 0, top: 0, right: 1440, bottom: 900 }, scaleFactor: 1, isPrimary: true, hdr: null, brightness: 80 }];

process.on("uncaughtException", (e) => { console.error(problems.join("\n"), "\n", String(e).slice(0, 400)); process.exit(1); });
const browser = await chromium.launch();
const problems = [];
async function open(id, scheme = "light", allowed = true) {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme, timezoneId: "America/Chicago" });
  // Inside apps, Microsoft allows this without asking. A plain browser has to be told.
  if (allowed) await c.grantPermissions(["local-network-access"]);
  const p = await c.newPage();
  const calls = [];
  p.on("pageerror", (e) => problems.push(`${id}: ${e.stack}`));
  p.on("console", (m) => m.type() === "error" && allowed && problems.push(`${id}: ${m.text()}`));
  await p.exposeFunction("told", (cmd, args) => { calls.push([cmd, args]); });
  await p.routeWebSocket(/events/, (ws) => ws.onMessage((m) => { const s = JSON.parse(m); if (s.type === "subscribe") ws.send(JSON.stringify({ type: "ack", event: s.event })); }));
  // The same address Seelen gives its widgets on Windows.
  await c.route("http://tauri.localhost/**", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><style>${css}</style></head><body></body></html>` }));
  await p.addInitScript(({ widget, themes, monitors }) => {
    const label = btoa(widget.id).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    const cbs = new Map(); let n = 1, visible = false;
    window.fire = (event, payload) => { for (const [e, cb] of window.listening ?? []) if (e === event) cbs.get(cb)?.({ event, id: cb, payload }); };
    const known = {
      get_self_window_handle: () => "1", get_connected_monitors: () => monitors, state_get_performance_mode: () => "Disabled",
      state_get_themes: () => themes, get_system_colors: () => Object.fromEntries(["accent_lightest", "accent_lighter", "accent_light", "accent", "accent_dark", "accent_darker", "accent_darkest", "complement"].map((n) => [n, { r: 0, g: 103, b: 192, a: 255 }])),
      state_get_settings: () => ({ activeThemes: ["@default/theme", "@ondah/paper"], byTheme: {}, byWidget: { [widget.id]: { enabled: true } }, byApp: [], monitorsV3: {} }),
      state_get_virtual_desktops: () => ({ monitors: { a: { active_workspace: "one", workspaces: [[{ id: "one", name: null, windows: [] }]] } }, pinned: [], switching: false }),
      get_virtual_desktops: () => known.state_get_virtual_desktops(), create_workspace: () => "made", rename_workspace: () => null, switch_workspace: () => null, get_notifications_mode: () => "All", set_notifications_mode: () => null, trigger_widget: () => null, "plugin:window|set_content_protected": () => null,
      get_mouse_position: () => [700, 400], get_self_token: () => ({ token: "t", endpoint: "ws://127.0.0.1:1/events" }),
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
  }, { widget: widgets.find((w) => w.id === id), themes, monitors });
  await p.goto("http://tauri.localhost/vanilla/third_party/index.html");
  await p.addScriptTag({ type: "module", content: js });
  return { p, calls, asked: (cmd) => calls.filter(([c]) => c === cmd) };
}

const home = await open("@ondah/home");
await home.p.getByText("What comes first today?").waitFor();
await home.p.waitForTimeout(400);
assert.ok(home.asked("set_current_widget_status").length, "Home says it is ready");
assert.ok(home.asked("plugin:window|show").length, "Home is shown");
assert.deepEqual(home.asked("set_self_position")[0][1].rect, monitors[0].rect, "Home fills the screen");
assert.equal(home.asked("plugin:window|set_focusable")[0][1].value, true, "Home can be typed in");
await home.p.screenshot({ path: path.join(out, "seelen-home.png") });
await home.p.getByRole("button", { name: "Hypertension lecture and notes" }).click();
await home.p.getByRole("button", { name: "Set today" }).click();
await home.p.getByRole("heading", { name: "Hypertension lecture and notes" }).waitFor();
assert.equal(fs.readdirSync(path.join(dir, "Plan")).length, 1);
await home.p.waitForTimeout(400);
await home.p.screenshot({ path: path.join(out, "seelen-home-plan.png") });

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
await bar.p.getByRole("button", { name: "Done" }).waitFor();
await bar.p.waitForTimeout(700);
assert.ok(bar.asked("plugin:window|show").length && bar.asked("plugin:window|set_content_protected")[0][1].value);
assert.equal(bar.asked("set_notifications_mode")[0][1].mode, "PriorityOnly");
assert.equal(bar.asked("create_workspace").length, 1);
assert.deepEqual(bar.asked("rename_workspace")[0][1], { workspaceId: "made", name: "Study" });
{ const { left, right } = bar.asked("set_self_position").at(-1)[1].rect; assert.ok(Math.abs((left + right) / 2 - 720) < 2, "the bar is in the middle"); }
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
await notes.p.getByRole("button", { name: "New sticky note" }).click();
await notes.p.waitForTimeout(400);
assert.equal(notes.asked("plugin:window|set_focusable").at(-1)[1].value, true);
await notes.p.keyboard.press("Escape");
await notes.p.waitForTimeout(400);
assert.equal(notes.asked("plugin:window|set_focusable").at(-1)[1].value, false);
console.log("notes place themselves at", JSON.stringify(notes.asked("set_self_position").at(-1)[1].rect));
const night = await open("@ondah/home", "dark");
await night.p.waitForTimeout(1200); await night.p.screenshot({ path: path.join(out, "seelen-home-night.png") });
await browser.close(); server.close();
assert.deepEqual(problems, []);
console.log("ok: all four widgets run inside Seelen's loader");
process.exit(0);
