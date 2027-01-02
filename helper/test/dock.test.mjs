import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { click, dockApps, keep, shortName, waiting } from "../../screens/dock-apps.js";

const item = (id, displayName, p, umid = null, pinned = true) => ({ type: "AppOrFile", id, displayName, path: p, umid, pinned });
const win = (id, appName, p, umid = null, at = 0) => ({ id, appName, umid, process: { path: p }, lastForegroundAt: at, title: id });

test("names are the ones people use", () => {
  assert.deepEqual(["Google Chrome", "Microsoft Word", "Microsoft", "File Explorer", "Anki.lnk", ""].map(shortName), ["Chrome", "Word", "Microsoft", "Files", "Anki", "App"]);
});
test("kept apps first, open ones after, one name for each app", () => {
  const items = { left: [{ type: "Media", id: "m" }], center: [item("1", "Google Chrome", "C:\\C.exe"), item("2", "Old", "C:\\old.exe", null, false)], right: [] };
  const windows = [win("a", "Google Chrome", "c:\\c.exe", null, 1), win("b", "Google Chrome", "C:\\c.exe", null, 9), win("t", "Terminal", "C:\\t.exe", "Term"), win("t2", "Terminal", "C:\\t.exe", "Term")];
  const apps = dockApps(items, windows);
  assert.deepEqual(apps.map((a) => [a.name, a.windows.map((w) => w.id).join()]), [["Chrome", "b,a"], ["Terminal", "t,t2"]]);
  assert.deepEqual(dockApps(items, windows, new Set(["t"])).map((a) => a.name), ["Terminal"]);
  assert.deepEqual(click(apps[0], "x"), { id: "b", wasFocused: false });
  assert.deepEqual(click(apps[0], "b"), { id: "a", wasFocused: false });
  assert.deepEqual(click({ windows: [windows[0]] }, "a"), { id: "a", wasFocused: true });
  const more = keep(items, apps[1], true, "new");
  assert.equal(more.center.at(-1).umid, "Term"); assert.equal(items.center.length, 2);
  assert.equal(keep(items, apps[0], false).center[0].pinned, false, "still open, so it stays until it closes");
  assert.equal(keep(items, { ...apps[0], windows: [] }, false).center.length, 1);
});
test("a full dock: apps that aren't open wait first, the one in front never", () => {
  const app = (key, ...ids) => ({ key, windows: ids.map((id) => ({ id })) }), apps = [app("a", 1), app("b"), app("c", 2), app("d"), app("e", 3)], wide = [50, 50, 50, 50, 50];
  const who = (over) => [...waiting(apps, wide, over, (a) => a.key === "e")];
  assert.deepEqual(who(0), []); assert.deepEqual(who(10), ["d"]); assert.deepEqual(who(51), ["d", "b"]); assert.deepEqual(who(101), ["d", "b", "c"]); assert.deepEqual(who(999), ["d", "b", "c", "a"]);
});
test("the bars go away, and come back exactly as they were", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-")), f = path.join(dir, "s.json"), memory = path.join(dir, "before.json");
  const run = (what) => execFileSync(process.execPath, [new URL("../../setup/switches.mjs", import.meta.url).pathname, what, f, memory]);
  const get = () => JSON.parse(fs.readFileSync(f, "utf8"));
  const was = { activeThemes: ["@default/theme"], seasonEvents: true, byWidget: { "@seelen/fancy-toolbar": { enabled: true, position: "Top" }, "@seelen/weg": { enabled: false, size: 40 } } };
  fs.writeFileSync(f, JSON.stringify(was));
  run("on"); run("on");
  assert.deepEqual(get().byWidget["@seelen/fancy-toolbar"], { enabled: false, position: "Top" });
  assert.deepEqual(get().byWidget["@seelen/weg"], { enabled: true, size: 40, hideMode: "Always" });
  assert.equal(get().byWidget["@seelen/apps-menu"].enabled, false, "the Windows key is Find's now");
  run("off"); assert.deepEqual(get(), was);
  // Version 0.22 was here: it knew the bars, and not yet the list of apps.
  fs.writeFileSync(f, JSON.stringify({ ...was, byWidget: { ...was.byWidget, "@seelen/apps-menu": { enabled: true, x: 1 } } })); run("on"); const memo = JSON.parse(fs.readFileSync(memory, "utf8")); delete memo.bars["@seelen/apps-menu"]; fs.writeFileSync(memory, JSON.stringify(memo));
  const s2 = get(); s2.byWidget["@seelen/apps-menu"].enabled = true; fs.writeFileSync(f, JSON.stringify(s2)); run("on"); assert.deepEqual(get().byWidget["@seelen/apps-menu"], { enabled: false, x: 1 }); run("off"); assert.deepEqual(get().byWidget["@seelen/apps-menu"], { enabled: true, x: 1 }); assert.deepEqual(get().byWidget["@seelen/weg"], was.byWidget["@seelen/weg"]);
  // An older Ondah was here, and remembered nothing about the bars.
  fs.writeFileSync(f, JSON.stringify({ ...was, activeThemes: ["@default/theme", "@ondah/paper"] })); fs.writeFileSync(memory, JSON.stringify({ activeThemes: ["mine"], seasonEvents: true }));
  run("on"); assert.equal(get().byWidget["@seelen/fancy-toolbar"].enabled, false);
  run("off"); assert.deepEqual(get(), { ...was, activeThemes: ["mine"] });
});
