import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { groupsFor, isClosed, oldTabs } from "../../chrome/rules.js";
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
process.env.ONDAH_HOME = temp();
const { Chrome, chromeKey, EXTENSION, putExtension } = await import("../src/chrome.mjs");
const { Settings } = await import("../src/settings.mjs");
const { serve } = await import("../src/server.mjs");

const sites = [{ host: "canvas.edu", name: "Canvas", study: true }, { host: "mail.google.com", name: "Mail", study: false }];
const tab = (id, url, more = {}) => ({ id, url, pinned: false, groupId: -1, ...more });
test("what is closed", () => {
  const open = ["canvas.edu"];
  for (const u of ["https://reddit.com/", "https://notcanvas.edu", "http://canvas.edu.evil.com"]) assert.ok(isClosed(u, open), u);
  for (const u of ["https://school.canvas.edu/x", "https://www.canvas.edu", "chrome://newtab/", "file:///a.pdf"]) assert.ok(!isClosed(u, open), u);
  assert.ok(!isClosed("https://reddit.com/", null));
});
test("tabs sorted by study, then by site", () => {
  const got = groupsFor([tab(1, "https://a.canvas.edu"), tab(2, "https://en.wikipedia.org/a"), tab(3, "https://en.wikipedia.org/b"), tab(4, "https://one.com"), tab(5, "https://x.co.uk/1"), tab(6, "https://www.x.co.uk/2"), tab(7, "https://en.wikipedia.org/c", { groupId: 9 }), tab(8, "https://en.wikipedia.org/d", { pinned: true }), tab(9, "chrome://settings")], sites);
  assert.deepEqual(got.map((g) => [g.name, g.ids]), [["Study", [1]], ["Wikipedia", [2, 3]], ["X", [5, 6]]]);
});
test("old tabs, but never one in use", () => {
  const now = 1e12, old = { lastAccessed: now - 4 * 86_400_000 };
  assert.deepEqual(oldTabs([tab(1, "https://a.com", old), tab(2, "https://b.com", { lastAccessed: now }), tab(3, "https://a.com", { ...old, pinned: true }), tab(4, "https://a.com", { ...old, audible: true }), tab(5, "https://a.com", { ...old, active: true }), tab(6, "https://canvas.edu", old), tab(7, "https://a.com", { ...old, groupId: 3 }), tab(8, "https://a.com", { ...old, groupId: 4 }), tab(9, "https://a.com")], sites, [4], now).map((t) => t.id), [1, 8]);
});
test("the id belongs to the key in the manifest", () => {
  const { key } = JSON.parse(fs.readFileSync(new URL("../../chrome/manifest.json", import.meta.url)));
  assert.equal([...crypto.createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 32)].map((x) => String.fromCharCode(97 + parseInt(x, 16))).join(""), EXTENSION);
});
test("the extension's folder has its own small key", async () => {
  const from = temp(), to = path.join(temp(), "chrome"); fs.writeFileSync(path.join(from, "a.js"), "1");
  await putExtension(from, to, { port: 1, key: "whole", version: "2" }); const here = fs.readFileSync(path.join(to, "here.json"), "utf8");
  assert.ok(!here.includes("whole")); assert.deepEqual(JSON.parse(here), { port: 1, key: chromeKey("whole"), version: "2" });
});
test("it hears about studying at once, and can't reach the notes", async () => {
  const settings = await new Settings().load(), notes = temp();
  for (const d of ["Inbox", "Keep", "Todo", "Read"]) fs.mkdirSync(path.join(notes, d));
  await settings.change({ notes, sites: [{ url: "canvas.edu", study: true }, { url: "reddit.com" }] });
  const chrome = new Chrome({ hold: 3000 }), blocker = { there: false, on: async () => "", off: async () => "" };
  const server = serve(settings, { chrome, blocker, version: "1", calendars: { look: async () => ({ coming: [], names: [] }) } }); await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const call = async (p, body, key = settings.all.key, origin) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${p}`, { method: body ? "POST" : "GET", headers: { "x-ondah-key": key, "content-type": "application/json", ...(origin ? { origin } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  const small = chromeKey(settings.all.key), ext = `chrome-extension://${EXTENSION}`, mine = (b) => call("/chrome", b, small, ext);
  assert.equal((await call("/inbox", null, small)).status, 401); assert.equal((await call("/chrome", {}, small, "chrome-extension://aaaa")).status, 403); assert.equal((await call("/inbox", {}, small, ext)).status, 403); assert.equal((await call("/chrome", {}, "x")).status, 401);
  const who = "browser-1", first = await mine({ who, was: 0, tabs: [{ id: 1, title: "Front", url: "https://a.com", on: true }, { id: 2, title: "Acid base", url: "https://canvas.edu/x" }, { id: 3, title: "Cats", url: "https://reddit.com/r" }] });
  assert.equal(first.open, null); assert.deepEqual((await call("/find?q=")).tabs.map((t) => t.title), ["Acid base", "Cats"]);
  const t0 = Date.now(), waiting = mine({ who, was: first.n }); await new Promise((r) => setTimeout(r, 100)); await call("/study", { do: "start", task: "Renal" });
  const told = await waiting; assert.ok(Date.now() - t0 < 1500, "at once"); assert.equal(told.task, "Renal"); assert.ok(told.open.includes("canvas.edu") && told.open.includes("accounts.google.com") && !told.open.includes("reddit.com"));
  assert.equal((await call("/study")).blocking, true); assert.deepEqual((await call("/find?q=")).tabs.map((t) => t.title), ["Acid base"]);
  assert.ok((await mine({ do: "allow", host: "reddit.com" })).open.includes("reddit.com")); assert.equal((await mine({ do: "allow", host: "a b" })).status, 400);
  const go = call("/tabs", { go: `${who}:2` }); let got = await mine({ who, was: 0 }); assert.deepEqual(got.go, [2]); mine({ who, was: got.n, went: [2] }); assert.equal((await go).status, 200); assert.equal((await call("/tabs", { go: "nobody:1" })).status, 409);
  await call("/study", { do: "pause" }); assert.equal((await mine({ who, was: 0 })).open, null); await call("/study", { do: "leave" }); await call("/study", { do: "start", task: "Next" }); assert.ok(!(await mine({ who, was: 0 })).open.includes("reddit.com"), "only for that session"); await call("/study", { do: "leave" });
  const saved = await mine({ do: "later", tabs: [{ title: "A [good] read", url: "https://a.com/1" }, { title: "Same", url: "https://a.com/1" }, { title: "No", url: "javascript:1" }] }); assert.deepEqual(saved.saved, ["https://a.com/1", "https://a.com/1"]);
  const list = (await call("/read")).items; assert.equal(list.length, 1); assert.equal(list[0].url, "https://a.com/1"); assert.match(list[0].title, /good/);
  server.close(); server.closeAllConnections();
});
