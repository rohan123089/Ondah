// Runs the extension in a real Chromium against the real helper, with made-up sites. PLAYWRIGHT=<path> node tools/in-chrome.mjs <pictures folder>
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ondah-")), out = process.argv[2] ?? temp(), root = path.resolve(import.meta.dirname, "..");
process.env.ONDAH_HOME = temp();
const { Settings } = await import("../helper/src/settings.mjs"), { serve } = await import("../helper/src/server.mjs"), { putExtension, EXTENSION } = await import("../helper/src/chrome.mjs");
const settings = await new Settings().load(), notes = temp();
for (const d of ["Inbox", "Keep", "Todo", "Read"]) fs.mkdirSync(path.join(notes, d));
await settings.change({ notes, sites: [{ name: "Canvas", url: "http://canvas.edu", study: true }, { name: "Chatter", url: "http://chatter.org" }] });
const version = JSON.parse(fs.readFileSync(path.join(root, "dist/helper/chrome/manifest.json"))).version;
const blocker = { there: false, on: async () => "", off: async () => "" };
let newer = version;
const start = async (port = 0) => { const s = serve(settings, { blocker, version: newer, calendars: { look: async () => ({ coming: [], names: [] }) } }); await new Promise((r) => s.listen(port, "127.0.0.1", r)); return s; };
let server = await start(); const port = server.address().port;
const visits = []; const sites = http.createServer((q, r) => { visits.push(q.headers.host + q.url); if (q.url === "/login") { r.writeHead(302, { location: "http://sso.school.edu/in" }); return r.end(); } r.setHeader("content-type", "text/html"); r.end(`<title>${q.headers.host}${q.url}</title><input id=x>`); });
await new Promise((r) => sites.listen(0, "127.0.0.1", r));
const ext = path.join(temp(), "chrome"); await putExtension(path.join(root, "dist/helper/chrome"), ext, { port, key: settings.all.key, version });
// Chrome only keeps such an extension on while Developer mode is on, as it is for anyone who added it.
const profile = temp(); fs.mkdirSync(path.join(profile, "Default")); fs.writeFileSync(path.join(profile, "Default", "Preferences"), JSON.stringify({ extensions: { ui: { developer_mode: true } } }));
const b = await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true, viewport: { width: 1100, height: 700 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, `--host-resolver-rules=MAP * 127.0.0.1:${sites.address().port}, EXCLUDE 127.0.0.1`, "--no-proxy-server"] });
const until = async (f, what) => { for (let i = 0; i < 100; i++) { try { const v = await f(); if (v) return v; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 100)); } throw new Error(`never: ${what}`); };
const call = async (p, body) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: body ? "POST" : "GET", headers: { "x-ondah-key": settings.all.key, "content-type": "application/json" }, body: body && JSON.stringify(body) }); return r.json(); };
try {
  await until(async () => (await call("/chrome")).there, "the extension answered");
  const worker = b.serviceWorkers()[0] ?? await b.waitForEvent("serviceworker"); assert.ok(worker.url().includes(EXTENSION));
  const tabs = () => worker.evaluate(async () => { const g = await chrome.tabGroups.query({}); return (await chrome.tabs.query({})).map((t) => ({ url: t.url, on: t.active, group: g.find((x) => x.id === t.groupId)?.title ?? "", folded: g.find((x) => x.id === t.groupId)?.collapsed ?? false })); });
  const open = async (url) => { const p = await b.newPage(); await p.goto(url).catch(() => {}); return p; };
  const canvas = await open("http://canvas.edu/lecture"), r1 = await open("http://chatter.org/a"), wiki = await open("http://wiki.org/1"); await open("http://wiki.org/2"); const r2 = await open("http://chatter.org/b");
  const order = (await tabs()).map((t) => t.url);

  // Sorting, and back.
  const pop = async () => { const p = await b.newPage(); await p.setViewportSize({ width: 340, height: 420 }); await p.goto(`chrome-extension://${EXTENSION}/popup.html`); return p; };
  let p = await pop(); await p.getByRole("button", { name: "Sort them" }).click(); await p.getByRole("button", { name: "Put them back" }).waitFor();
  const by = {}; for (const t of await tabs()) if (t.group) (by[t.group] ??= []).push(t.url); assert.deepEqual(by, { Study: ["http://canvas.edu/lecture"], Chatter: ["http://chatter.org/a", "http://chatter.org/b"], Wiki: ["http://wiki.org/1", "http://wiki.org/2"] });
  assert.doesNotMatch(await p.locator("main").innerText(), /false|null/); await p.screenshot({ path: path.join(out, "chrome-popup.png") });
  await p.getByRole("button", { name: "Put them back" }).click(); await until(async () => (await tabs()).every((t) => !t.group), "ungrouped"); await until(async () => JSON.stringify((await tabs()).slice(0, order.length).map((t) => t.url)) === JSON.stringify(order), "the old order"); await p.close();

  // Find sees the tabs, and can bring one forward.
  const listed = await until(async () => { const { tabs: t } = await call("/find?q="); return t.length >= 4 && t; }, "tabs in Find");
  await call("/tabs", { go: listed.find((t) => t.title === "wiki.org/1").id }); assert.equal((await tabs()).find((t) => t.on).url, "http://wiki.org/1");

  // Studying: other sites close, their tabs wait, and what was typed stays.
  await r1.bringToFront(); await r1.fill("#x", "half a comment");
  await call("/study", { do: "start", task: "Renal physiology" });
  await until(async () => (await tabs()).some((t) => t.group === "Later" && t.folded), "folded");
  let now = await tabs(); assert.deepEqual(now.filter((t) => t.group === "Later").map((t) => t.url).sort(), ["http://chatter.org/a", "http://chatter.org/b", "http://wiki.org/1", "http://wiki.org/2"]);
  assert.match(now.find((t) => t.on).url, /closed\.html/, "the tab in front was covered");
  const cover = b.pages().find((x) => x.url().includes("closed.html")); await cover.getByText("chatter.org can wait").waitFor(); await cover.screenshot({ path: path.join(out, "chrome-closed-light.png") }); await cover.emulateMedia({ colorScheme: "dark" }); await cover.screenshot({ path: path.join(out, "chrome-closed-dark.png") });
  visits.length = 0; const typed = await open("http://news.com/today"); await until(() => typed.url().includes("closed.html"), "a new page is closed"); await typed.getByText("news.com can wait").waitFor(); assert.ok(!visits.some((v) => v.startsWith("news.com")), "nothing was even asked of the site");
  await canvas.bringToFront(); await canvas.goto("http://school.canvas.edu/quiz"); assert.equal(await canvas.title(), "school.canvas.edu/quiz");
  // Signing in through the school's own page.
  await canvas.goto("http://canvas.edu/login").catch(() => {}); await until(() => canvas.url().includes("closed.html"), "stopped on the way"); await canvas.getByText("sso.school.edu can wait").waitFor(); await canvas.getByRole("button", { name: "I need this to study" }).click(); await until(async () => (await canvas.title()) === "sso.school.edu/in", "let through");
  // Going to a waiting tab.
  await r2.bringToFront(); await until(async () => (await tabs()).find((t) => t.on)?.url.includes("closed.html"), "covered again"); assert.equal((await tabs()).filter((t) => t.url.includes("tab=")).length, 1, "one cover for a window");
  p = await pop(); await p.getByText("Tabs that aren't for studying").waitFor(); await p.close();

  await call("/study", { do: "pause" }); await until(async () => (await tabs()).every((t) => t.group !== "Later"), "back while paused"); const free = await open("http://news.com/2"); assert.equal(await free.title(), "news.com/2"); await call("/study", { do: "resume" }); await until(async () => (await tabs()).some((t) => t.group === "Later"), "closed again");
  await call("/study", { do: "leave" }); await until(async () => (await tabs()).every((t) => t.group !== "Later" && !t.url.includes("tab=")), "all back"); assert.equal(await r1.inputValue("#x"), "half a comment"); assert.deepEqual((await tabs()).map((t) => t.url).filter((u) => order.includes(u)), order.filter((u) => u !== "http://canvas.edu/lecture"), "in the old order");
  await typed.getByRole("button", { name: "Open news.com" }).click(); await until(async () => (await typed.title()) === "news.com/today", "it opens now");

  // A page in a window of its own: Pages finds it again, and it waits while you study.
  const own = await worker.evaluate(async () => { const w = await chrome.windows.create({ type: "popup", url: "http://club.org/home", width: 900, height: 600 }); return w.id; });
  const side = () => worker.evaluate(async (id) => (await chrome.windows.get(id)).state, own), popups = () => worker.evaluate(async () => (await chrome.windows.getAll({ populate: true, windowTypes: ["popup"] })).map((w) => w.tabs[0].url));
  await until(async () => (await popups()).includes("http://club.org/home"), "its own window"); await new Promise((r) => setTimeout(r, 1500));
  await call("/study", { do: "start", task: "Clubs wait" }); await until(async () => (await side()) === "minimized", "put away");
  await worker.evaluate(async (id) => { await chrome.windows.update(id, { state: "normal", focused: true }); await chrome.tabs.update((await chrome.tabs.query({ windowId: id }))[0].id, { active: true }); }, own); await until(async () => (await popups()).some((u) => u.includes("closed.html")) && (await side()) === "minimized", "covered in a window of its own");
  await call("/study", { do: "leave" }); await until(async () => (await side()) === "normal" && !(await popups()).some((u) => u.includes("closed.html")), "its window is back");

  // If Ondah stops in the middle, sites open by themselves.
  await call("/study", { do: "start", task: "Left on" }); await until(async () => (await tabs()).some((t) => t.group === "Later"), "closed"); server.close(); server.closeAllConnections();
  await worker.evaluate(() => { const real = Date.now; Date.now = () => real() + 61_000; }); await until(async () => (await tabs()).every((t) => t.group !== "Later"), "opened without Ondah"); assert.equal(await worker.evaluate(async () => (await chrome.declarativeNetRequest.getSessionRules()).length), 0);
  await worker.evaluate(() => { Date.now = () => performance.timeOrigin + performance.now(); });
  // Ondah is updated: the extension starts again with the new files by itself.
  const m = path.join(ext, "manifest.json"); fs.writeFileSync(m, fs.readFileSync(m, "utf8").replace(`"${version}"`, '"99.0.0"')); newer = "99.0.0"; server = await start(port);
  await until(async () => { const f = await b.newPage(); try { await f.goto(`chrome-extension://${EXTENSION}/popup.html`); return await f.evaluate(() => chrome.runtime.getManifest().version) === "99.0.0"; } finally { await f.close().catch(() => {}); } }, "the new version"); await until(async () => (await call("/chrome")).there, "connected after the update");
  console.log("ok: the extension does what it should in Chromium", b.browser()?.version() ?? "");
} finally { await b.close(); server.close(); sites.close(); sites.closeAllConnections(); process.exitCode ??= 0; }
process.exit();
