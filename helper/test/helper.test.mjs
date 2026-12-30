import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import * as K from "../src/kula.mjs";
import { Vault } from "../src/vault.mjs";
import { Calendars, eventsIn } from "../src/calendar.mjs";
import { Settings, site } from "../src/settings.mjs";
import { eventLink, serve } from "../src/server.mjs";

const now = new Date(2026, 11, 30, 10, 5, 0);
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
const put = (dir, rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
const get = (dir, rel) => fs.readFileSync(path.join(dir, rel), "utf8");
const left = (dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".tmp"));

test("a to-do goes through the Inbox and can be taken back", async () => {
  const dir = temp(), v = new Vault(dir);
  put(dir, "Todo/To-do.md", "---\ntype: todo\n---\n\n- [ ] Old one");
  const f = await v.file({ text: "Remind me to call Sam tomorrow at 2pm", place: "To-do" }, { now });
  assert.equal(f.card, "Inbox/2026-12-30-1005-laptop-remind-me-to-call-sam-tomorrow-at-2pm.md");
  assert.equal(get(dir, "Todo/To-do.md"), "---\ntype: todo\n---\n\n- [ ] Old one\n- [ ] Call Sam 📅 2026-12-31 [at:: 14:00]\n");
  const card = get(dir, f.card);
  assert.match(card, /^---\ntype: capture\ntags: \[type\/capture]\ndate: 2026-12-30\n/);
  assert.match(card, /\nstatus: routed\n[\s\S]*\nrouted:\n {2}- \{ to: To-do, as: task, ts: "2026-12-30T10:05:00[^"]*", by: ondah }\nfiled_line: "- \[ ] Call Sam/);
  assert.ok(card.endsWith("---\n\nRemind me to call Sam tomorrow at 2pm\n\n"));
  await v.undo(f.card);
  assert.equal(get(dir, "Todo/To-do.md"), "---\ntype: todo\n---\n\n- [ ] Old one\n");
  assert.match(get(dir, f.card), /\nstatus: archived\n/);
});
test("a finished to-do is not taken back", async () => {
  const dir = temp(), v = new Vault(dir);
  const f = await v.file({ text: "Buy milk", place: "To-do" }, { now });
  put(dir, "Todo/To-do.md", get(dir, "Todo/To-do.md").replace("- [ ] Buy milk", "- [x] Buy milk"));
  await assert.rejects(v.undo(f.card), /changed since/);
});
test("a note you named gets it, and gives it back", async () => {
  const dir = temp(), v = new Vault(dir);
  const text = "---\ntype: keep-card\nkind: list\nrank: \"V\"\n---\nGroceries\n\n- [ ] Rice\n- [ ] \n\n![[Keep/a.png]]\n";
  put(dir, "Keep/g.md", text);
  const [note] = await v.notes();
  const f = await v.file({ text: "Add eggs, milk to Groceries", place: "Keep", into: note }, { now });
  assert.ok(get(dir, "Keep/g.md").includes("- [ ] Rice\n- [ ] Eggs\n- [ ] Milk\n- [ ] \n"));
  await v.undo(f.card);
  assert.equal(get(dir, "Keep/g.md"), text);
});
test("something to keep becomes a Keep card with the same words and its labels", async () => {
  const dir = temp(), v = new Vault(dir);
  put(dir, "Keep/a.md", "---\nkeep: true\nrank: V\n---\nOld\n");
  const f = await v.file({ text: "Great book quote #clinic", place: "Keep" }, { now });
  const card = get(dir, f.card.replace("Inbox/", "Keep/"));
  assert.match(card, /^---\ntype: keep-card\nkeep: true\nkind: note\ncolor: plain\npinned: false\narchived: false\nlabels: \[Clinic]\n/);
  assert.ok(card.includes("rank: k") && card.endsWith("\n\nGreat book quote\n\n"));
  await v.undo(f.card);
  assert.match(get(dir, f.card.replace("Inbox/", "Keep/")), /\narchived: true\n/);
});
test("a link goes to To read once", async () => {
  const dir = temp(), v = new Vault(dir);
  await v.file({ text: "Read later A good page https://www.example.com/a?utm_source=x", place: "To read" }, { now });
  await v.file({ text: "https://example.com/a", place: "To read" }, { now });
  assert.equal(get(dir, "Read/To read.md").match(/- \[ ]/g).length, 1);
});
test("what isn't clear, or is for an assistant that isn't set up, waits in the Inbox", async () => {
  const dir = temp(), v = new Vault(dir);
  await v.file({ text: "Dots breathing", place: "Keep", unsure: true }, { now });
  await v.file({ text: "Ask Claude to plan the page", place: "Claude" }, { now });
  assert.deepEqual((await v.waiting()).map((c) => c.words).sort(), ["Ask Claude to plan the page", "Dots breathing"]);
  await v.sort((await v.waiting())[0].rel, "To-do", now);
  assert.equal((await v.waiting()).length, 1);
  assert.ok(!fs.existsSync(path.join(dir, "Keep")));
});
test("twenty memos at once all arrive", async () => {
  const dir = temp(), v = new Vault(dir);
  await Promise.all(Array.from({ length: 20 }, (_, i) => v.file({ text: i % 2 ? "Buy milk" : `Buy thing ${i}`, place: "To-do" }, { now })));
  assert.equal(K.openTasks(get(dir, "Todo/To-do.md")).length, 20);
  assert.equal(fs.readdirSync(path.join(dir, "Inbox")).length, 20);
  assert.deepEqual(left(dir), []);
});
test("a memo never leaves its folders", async () => {
  const v = new Vault(temp());
  await assert.rejects(v.undo("Inbox/../../etc.md"));
  await assert.rejects(v.undo("Todo/To-do.md"));
  await assert.rejects(v.read("../x"));
});
test("a missing notes folder is said, not made", async () => {
  const dir = path.join(temp(), "gone");
  await assert.rejects(new Vault(dir).file({ text: "Buy milk", place: "To-do" }, { now }), /can't be found/);
  assert.ok(!fs.existsSync(dir));
});
test("killing it while saving leaves whole notes", async () => {
  const dir = temp();
  const words = "x".repeat(200_000);
  put(dir, "Todo/To-do.md", `${words}\n`);
  const code = `import{Vault}from${JSON.stringify(new URL("../src/vault.mjs", import.meta.url).href)};const v=new Vault(${JSON.stringify(dir)});console.log("go");for(;;)await v.file({text:"Buy milk",place:"To-do"})`;
  for (let i = 0; i < 6; i++) {
    const p = spawn(process.execPath, ["--input-type=module", "-e", code]);
    await new Promise((r) => p.stdout.once("data", r));
    await new Promise((r) => setTimeout(r, 40 + i * 23));
    p.kill("SIGKILL");
    await new Promise((r) => p.once("exit", r));
    const t = get(dir, "Todo/To-do.md");
    assert.ok(t.startsWith(words) && /\n(?:- \[ ] Buy milk\n)*$/.test(t.slice(words.length)));
    for (const n of fs.readdirSync(path.join(dir, "Inbox")).filter((x) => x.endsWith(".md"))) assert.ok(get(dir, `Inbox/${n}`).endsWith("Buy milk\n\n"));
  }
});

test("the plan keeps other words in its note and ticks the to-do it came from", async () => {
  const dir = temp(), v = new Vault(dir), day = "2026-12-30";
  put(dir, "Todo/To-do.md", "- [ ] Read renal 📅 2026-12-30 [list:: st]\n- [ ] Other\n");
  const made = await v.setPlan(day, [{ text: "Read renal", slot: "first" }, { text: "Cards", slot: "then" }], []);
  assert.equal(get(dir, "Plan/2026-12-30.md"), "---\ntype: day-plan\ndate: 2026-12-30\n---\n- [ ] Read renal [slot:: first]\n- [ ] Cards [slot:: then]\n");
  put(dir, "Plan/2026-12-30.md", `${get(dir, "Plan/2026-12-30.md")}\nMy own words\n`);
  const done = await v.setPlan(day, made.map((i, n) => ({ ...i, done: n === 0 })), made);
  assert.ok(get(dir, "Plan/2026-12-30.md").endsWith("- [ ] Cards [slot:: then]\n\nMy own words\n"));
  assert.match(get(dir, "Todo/To-do.md"), /^- \[x] Read renal 📅 2026-12-30 \[list:: st] ✅ \d{4}-\d\d-\d\d\n- \[ ] Other\n$/);
  await assert.rejects(v.setPlan(day, [], made), /changed somewhere else/);
  assert.equal(done.length, 2);
  assert.deepEqual(await v.ideas("2026-12-31"), ["Cards", "Other"]);
});

const ics = (body) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTIMEZONE\r\nTZID:America/New_York\r\nBEGIN:STANDARD\r\nDTSTART:20071104T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\r\nTZOFFSETFROM:-0400\r\nTZOFFSETTO:-0500\r\nEND:STANDARD\r\nBEGIN:DAYLIGHT\r\nDTSTART:20070311T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\r\nTZOFFSETFROM:-0500\r\nTZOFFSETTO:-0400\r\nEND:DAYLIGHT\r\nEND:VTIMEZONE\r\n${body.trim().replace(/\n/g, "\r\n")}\r\nEND:VCALENDAR\r\n`;
const calendar = ics(`
BEGIN:VEVENT
UID:a
SUMMARY:Group study
DTSTART;TZID=America/New_York:20261202T160000
DTEND;TZID=America/New_York:20261202T180000
RRULE:FREQ=WEEKLY;BYDAY=WE
EXDATE;TZID=America/New_York:20261209T160000
END:VEVENT
BEGIN:VEVENT
UID:a
RECURRENCE-ID;TZID=America/New_York:20261216T160000
SUMMARY:Group study, moved
DTSTART;TZID=America/New_York:20261217T160000
DTEND;TZID=America/New_York:20261217T170000
END:VEVENT
BEGIN:VEVENT
UID:b
SUMMARY:CSI II Exam 1
DTSTART;VALUE=DATE:20270108
DTEND;VALUE=DATE:20270109
END:VEVENT
BEGIN:VEVENT
UID:c
SUMMARY:Re-examine rota
DTSTART:20261231T150000Z
DTEND:20261231T160000Z
END:VEVENT`);
test("reads repeats, moved days, left out days and time zones", () => {
  const all = eventsIn(calendar, new Date(Date.UTC(2026, 11, 1)), new Date(Date.UTC(2026, 11, 31)));
  assert.deepEqual(all.map((e) => `${e.start.toISOString()} ${e.title}`), ["2026-12-02T21:00:00.000Z Group study", "2026-12-17T21:00:00.000Z Group study, moved", "2026-12-23T21:00:00.000Z Group study", "2026-12-30T21:00:00.000Z Group study"]);
});
test("finds today and the next exam, and keeps the last copy when offline", async () => {
  let asked = 0, up = true;
  const c = new Calendars(async () => { asked++; if (!up) throw new Error("off"); return new Response(calendar); });
  const look = await c.look(["https://x.test/a"], "exam", now);
  assert.deepEqual(look.events.map((e) => e.title), ["Group study"]);
  assert.equal(look.exam.title, "CSI II Exam 1");
  assert.equal(look.exam.days, 9);
  await c.look(["https://x.test/a"], "exam", new Date(+now + 60_000));
  assert.equal(asked, 1);
  up = false;
  const later = await c.look(["https://x.test/a"], "exam", new Date(+now + 20 * 60_000));
  assert.equal(later.events.length, 1);
  assert.match(later.problem, /can't be reached/);
});

test("a site needs only its address", () => {
  assert.deepEqual(site({ url: "canvas.edu" }), { name: "Canvas", url: "https://canvas.edu/" });
  assert.equal(site({ url: "www.my.midwestern.edu/x" }).name, "Midwestern");
  assert.equal(site({ url: "localhost:3000" }).url, "https://localhost:3000/");
  for (const bad of ["", "hello", "javascript:alert(1)", "file:///c:/x"]) assert.throws(() => site({ url: bad }), bad);
});
test("a new event opens filled in", () => assert.match(eventLink({ title: "Lunch", due: "2026-12-31", at: "23:30" }, "2026-12-30"), /dates=20261231T233000%2F20270101T003000/));

test("the helper answers its own screens and nobody else", async (t) => {
  process.env.ONDAH_HOME = temp();
  const dir = temp();
  const settings = await new Settings().load();
  await settings.change({ notes: dir, name: "Rohan", addCalendar: "webcal://calendar.google.com/secret.ics" });
  const server = serve(settings, { pages: { "/": "<p>hi" }, calendars: new Calendars(async () => new Response(calendar)), now: () => now });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const { port } = server.address();
  const ask = (method, url, body, headers = {}) => new Promise((done, no) => {
    const r = http.request({ port, host: "127.0.0.1", method, path: url, headers: { "x-ondah-key": settings.all.key, ...headers } }, (res) => {
      let s = ""; res.on("data", (d) => (s += d)); res.on("end", () => done({ status: res.statusCode, headers: res.headers, body: s.startsWith("{") ? JSON.parse(s) : s }));
    });
    r.on("error", no); r.end(body && JSON.stringify(body));
  });
  assert.equal((await ask("GET", "/today", null, { "x-ondah-key": "no" })).status, 401);
  assert.equal((await ask("GET", "/today", null, { host: "evil.test:80" })).status, 403);
  assert.equal((await ask("GET", "/today", null, { origin: "https://evil.test" })).status, 403);
  const pre = await ask("OPTIONS", "/memo", null, { origin: "http://tauri.localhost", "x-ondah-key": "" });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers["access-control-allow-origin"], "http://tauri.localhost");
  const today = (await ask("GET", "/today")).body;
  assert.equal(today.exam.days, 9);
  assert.equal(JSON.stringify(today).includes("secret"), false);
  assert.equal(today.settings.calendars[0].from, "calendar.google.com");

  const one = await ask("POST", "/memo", { id: "1", text: "Buy milk" });
  assert.equal(one.body.filed[0].to, "To-do");
  await ask("POST", "/memo", { id: "1", text: "Buy milk" });
  assert.equal(K.openTasks(get(dir, "Todo/To-do.md")).length, 1);
  const check = (await ask("POST", "/memo", { id: "2", text: "Lunch with Sam on Friday at noon. Dots breathing" })).body.check;
  assert.deepEqual(check.map((p) => p.place), ["Calendar", "Keep"]);
  const sent = (await ask("POST", "/memo", { id: "2", parts: check })).body.filed;
  assert.match(sent[0].event, /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&text=Lunch\+with\+Sam/);
  assert.equal((await ask("GET", "/inbox")).body.cards.length, 1);
  await ask("POST", "/memo", { id: "3", text: "Something odd about shelves", late: true });
  assert.equal((await ask("GET", "/inbox")).body.cards.length, 2);

  assert.equal((await ask("PUT", "/settings", { sites: [{ url: "canvas.edu" }, { url: "claude.ai", name: "Claude" }], notes: "/etc" })).body.settings.sites.length, 2);
  assert.equal(settings.all.notes, dir);
  assert.equal((await ask("PUT", "/settings", { sites: [{ url: "javascript:1" }] })).status, 400);
  assert.equal((await ask("PUT", "/settings", { dropCalendar: 0 })).body.settings.calendars.length, 0);
  assert.equal((await ask("GET", "/nothing")).status, 404);
});
