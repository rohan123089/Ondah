import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { dockApps } from "../../screens/dock-apps.js";
import { byGroup, pageOf } from "../../screens/page-windows.js";
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
process.env.ONDAH_HOME = temp();
const { changePages, openTab, readPages, shownPages, writePages } = await import("../src/pages.mjs");
const { Settings } = await import("../src/settings.mjs"), { serve } = await import("../src/server.mjs");
const names = (t) => shownPages(t).map((g) => [g.name, ...g.pages.map((p) => p.name)]);

test("a note of links, with your own lines left alone", () => {
  const note = "---\ntype: pages\n---\n\n# Pages\nMy words.\n\n## Study\n- [Canvas \\[2029\\]](https://canvas.edu/a%28b%29)\nremember the quiz\n- [B](https://b.com)\n\n## Fun\n- not a link\n";
  assert.equal(writePages(readPages(note)), note); assert.deepEqual(names(note), [["Study", "Canvas [2029]", "B"], ["Fun"]]);
  assert.equal(writePages(readPages(note.replaceAll("\n", "\r\n"))), note); assert.deepEqual(names(null), []);
});
test("adding, naming, sorting", () => {
  let t = null; const go = (w) => { t = changePages(t, w); return names(t); };
  assert.deepEqual(go({ do: "add", url: "canvas.edu", group: "Study" }), [["Study", "Canvas"]]); assert.match(t, /^---\ntype: pages\n---\n\n# Pages\n\n## Study\n- \[Canvas\]\(https:\/\/canvas\.edu\/\)\n$/);
  go({ do: "add", url: "https://b.com/x", name: "  Zeta\n[1] ", group: "study" }); assert.deepEqual(go({ do: "add", url: "a.com", name: "alpha", group: "Fun" }), [["Study", "Canvas", "Zeta [1]"], ["Fun", "alpha"]]);
  assert.throws(() => go({ do: "add", url: "https://a.com/", group: "Study" }), /already here/); assert.throws(() => go({ do: "add", url: "javascript:alert(1)" }), /doesn't look right/);
  assert.deepEqual(go({ do: "move", group: "Fun", url: "https://a.com/", to: "Study", at: 1 }), [["Study", "Canvas", "alpha", "Zeta [1]"], ["Fun"]]); assert.deepEqual(go({ do: "move", group: "Study", url: "https://canvas.edu/", to: "Study", at: 2 }), [["Study", "alpha", "Zeta [1]", "Canvas"], ["Fun"]]);
  assert.deepEqual(go({ do: "sort", group: "Study" })[0], ["Study", "alpha", "Canvas", "Zeta [1]"]); assert.deepEqual(go({ do: "rename", group: "Study", url: "https://a.com/", name: "First", address: "c.com" })[0], ["Study", "First", "Canvas", "Zeta [1]"]);
  go({ do: "group", name: "New" }); assert.throws(() => go({ do: "group", name: "new" }), /already a group/); assert.deepEqual(go({ do: "move-group", group: "New", at: 0 }).map((g) => g[0]), ["New", "Study", "Fun"]); go({ do: "rename-group", group: "New", name: "Clinic" }); go({ do: "remove", group: "Study", url: "https://canvas.edu/" });
  assert.deepEqual(go({ do: "remove-group", group: "Fun" }), [["Clinic"], ["Study", "First", "Zeta [1]"]]); assert.throws(() => go({ do: "remove", group: "Study", url: "https://gone.com/" }), /changed in your notes/);
});
test("finding the open tab of a page", () => {
  const tabs = [{ id: 1, url: "https://docs.com/a?x=1" }, { id: 2, url: "https://canvas.edu/dashboard", own: true }, { id: 3, url: "https://mail.com/inbox" }];
  assert.equal(openTab("https://www.docs.com/a/?x=1", tabs, ["https://docs.com/a?x=1"])?.id, 1); assert.equal(openTab("https://docs.com/a?x=1#p", tabs, [])?.id, 1);
  assert.equal(openTab("https://canvas.edu/", tabs, ["https://canvas.edu/"]).id, 2); assert.equal(openTab("https://canvas.edu/", tabs, ["https://canvas.edu/", "https://canvas.edu/b"]), null); assert.equal(openTab("https://mail.com/", tabs, ["https://mail.com/"]), null, "an ordinary tab may be anywhere on that site");
});
test("the dock names a page's own window by its page", () => {
  const w = (id, umid, title) => ({ id, umid, title, appName: "Google Chrome", process: { path: "C:\\x\\chrome.exe" }, lastForegroundAt: 1 });
  assert.deepEqual(dockApps({ center: [] }, [w("1", "Chrome", "News - Google Chrome"), w("2", "Chrome.canvas.edu_/", "Dashboard"), w("3", "Chrome._crx_abc", "A very long page title that goes on"), w("4", "Chrome.UserData.Profile1", "x")], null).map((a) => a.name), ["Chrome", "Dashboard", "A very long page title th…", "Chrome"]);
});
test("page windows go by your names and groups", () => {
  const w = (id, umid, title) => ({ id, umid, title, appName: "Google Chrome", process: { path: "C:\\x\\chrome.exe" }, lastForegroundAt: 1 });
  const pages = [{ name: "Canvas", url: "https://canvas.edu/", host: "canvas.edu", group: "Study", title: "Dashboard", at: 0 }, { name: "Clinic hours", url: "https://c.org/", host: "c.org", group: "Clinic", title: "", at: 1 }, { name: "Mail", url: "https://mail.com/", host: "mail.com", group: "Clinic", title: "Inbox (3)", at: 2 }];
  const chrome = w("1", "Chrome", "Dashboard - Google Chrome"), canvas = w("2", null, "Dashboard"), mail = w("3", "Chrome.mail.com_/", "Inbox (3)"), clinic = w("4", "Chrome.c.org_/hours", "Welcome"), other = { ...w("5", null, "Inbox (3)"), process: { path: "C:\\x\\kula.exe" }, appName: "Kula" };
  assert.deepEqual([chrome, canvas, mail, clinic, other].map((x) => pageOf(x, pages)?.name), [undefined, "Canvas", "Mail", "Clinic hours", undefined]);
  const kept = { center: [{ type: "AppOrFile", id: "k", displayName: "Google Chrome", umid: null, path: "C:\\x\\chrome.exe", pinned: true }] };
  assert.deepEqual(dockApps(kept, [mail, other, clinic, canvas], null, pages).map((a) => [a.name, a.windows.length]), [["Chrome", 0], ["Kula", 1], ["Canvas", 1], ["Clinic hours", 1], ["Mail", 1]]);
  assert.deepEqual(byGroup([{ id: "a", name: "Space 1", windows: [mail, other, clinic] }, { id: "b", name: "Space 2", windows: [canvas] }], pages).map((s) => [s.name, ...s.windows.map((x) => x.title)]), [["Space 1", "Inbox (3)"], ["Space 2"], ["Study", "Canvas"], ["Clinic", "Clinic hours", "Mail"]]);
});
test("a group and a space with one name share a shelf", () => {
  const w = { id: "1", umid: null, title: "Dashboard", process: { path: "C:\\chrome.exe" } }, p = [{ name: "Canvas", url: "u", host: "canvas.edu", group: "study", title: "Dashboard", at: 0 }];
  assert.deepEqual(byGroup([{ id: "s", name: "Study, main screen", windows: [] }, { id: "o", name: "One", windows: [w] }], p).map((s) => [s.name, ...s.windows.map((x) => x.title)]), [["Study, main screen", "Canvas"], ["One"]]);
});
test("Pages opens, sorts, undoes, and its Study group opens while you study", async () => {
  const settings = await new Settings().load(), notes = temp(); for (const d of ["Inbox", "Keep"]) fs.mkdirSync(path.join(notes, d)); await settings.change({ notes });
  const shown = [], programs = { window: async (u) => shown.push(u), open: async () => {} };
  const server = serve(settings, { pages: { "/see/pages": "<title>Pages</title>" }, programs, blocker: { there: false, on: async () => "", off: async () => "" }, calendars: { look: async () => ({ coming: [], names: [] }) } }); await new Promise((r) => server.listen(0, "127.0.0.1", r)); const port = await server.apps.listen(0);
  const call = (p, body) => fetch(`http://127.0.0.1:${server.address().port}${p}`, { method: "POST", headers: { "x-ondah-key": settings.all.key }, body: JSON.stringify(body) }).then((r) => r.json());
  await call("/apps", { start: "@pages" }); const host = new URL(shown[0]).host;
  const ask = (body, origin = `http://${host}`) => new Promise((ok) => { const r = http.request({ host: "127.0.0.1", port, method: "POST", path: "/__ondah/pages", headers: { host, origin } }, (a) => { let t = ""; a.on("data", (d) => { t += d; }); a.on("end", () => ok({ status: a.statusCode, ...JSON.parse(t) })); }); r.end(JSON.stringify(body)); });
  assert.deepEqual((await ask({ do: "look" })).groups, []); assert.ok(!fs.existsSync(path.join(notes, "Pages")), "nothing is made before you add something"); assert.equal((await ask({ do: "look" }, "https://evil.com")).status, 403);
  await ask({ do: "add", url: "canvas.edu", group: "Study" }); await ask({ do: "add", url: "chatter.org", group: "Fun" }); const file = path.join(notes, "Pages/Pages.md"); assert.match(fs.readFileSync(file, "utf8"), /## Fun\n- \[Chatter\]/);
  assert.equal((await ask({ do: "undo" })).groups.length, 1); await ask({ do: "add", url: "chatter.org", group: "Fun" }); fs.appendFileSync(file, "\nmine\n"); assert.equal((await ask({ do: "undo" })).status, 409); assert.match(fs.readFileSync(file, "utf8"), /mine/);
  assert.deepEqual(settings.all.studyPages, ["canvas.edu"]); await call("/study", { do: "start", task: "Renal" }); const s = await ask({ do: "look" }); assert.deepEqual(s.groups.map((g) => g.pages[0].closed), [false, true]);
  const found = await fetch(`http://127.0.0.1:${server.address().port}/find?q=can`, { headers: { "x-ondah-key": settings.all.key } }).then((r) => r.json()); assert.deepEqual(found.pages, [{ name: "Canvas", url: "https://canvas.edu/", group: "Study" }]);
  assert.equal((await ask({ do: "open", url: "https://chatter.org/" })).status, 409); assert.equal((await ask({ do: "open", url: "https://canvas.edu/" })).status, 200); assert.equal(shown.at(-1), "https://canvas.edu/"); assert.equal((await ask({ do: "open", url: "https://other.com/" })).status, 404);
  server.close(); server.closeAllConnections(); server.apps.close();
});
