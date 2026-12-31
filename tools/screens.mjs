// Opens Home and Memo with made-up notes, tries them the way a person would, and takes pictures.
//   npm run build && node tools/screens.mjs <picture folder>
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
process.env.TZ = "America/Chicago";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const { Settings } = await import("../helper/src/settings.mjs");
const { serve } = await import("../helper/src/server.mjs");
const { Calendars } = await import("../helper/src/calendar.mjs");

const out = process.argv[2];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
process.env.ONDAH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
const get = (rel) => fs.readFileSync(path.join(dir, rel), "utf8");
put("Todo/To-do.md", "- [ ] Hypertension lecture and notes 📅 2026-12-30\n- [ ] 20 cardiology questions 📅 2026-12-30\n- [ ] Email Dr. Lee 📅 2027-01-02\n- [ ] Return library books\n- [ ] Plan the January meeting\n");
put("Keep/g.md", "---\ntype: keep-card\nkind: list\n---\nGroceries\n\n- [ ] Rice\n");
const event = (id, name, a, b) => `BEGIN:VEVENT\r\nUID:${id}\r\nSUMMARY:${name}\r\nDTSTART:${a}\r\nDTEND:${b}\r\nEND:VEVENT\r\n`;
const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${event(1, "Coffee with Sam", "20261230T140000Z", "20261230T143000Z")}${event(2, "Lunch", "20261230T183000Z", "20261230T191500Z")}${event(3, "Group study", "20261230T210000Z", "20261230T230000Z")}${event(4, "CSI II Exam 1", "20270108T150000Z", "20270108T170000Z")}END:VCALENDAR\r\n`;
let now = new Date(2026, 11, 30, 10, 5);
const blocked = [];
const blocker = { there: true, async on(h) { blocked.push(h.join()); return ""; }, async off() { blocked.push("open"); return ""; } };
const claude = { there: false, async run(job) {
  await new Promise((r) => setTimeout(r, 300));
  if (/schedule/i.test(job) && !job.includes("You answered")) return { done: false, words: "Should it cover weekends too?" };
  if (/video/i.test(job)) throw new Error("You reached a limit in Claude. Try again later. It resets 5pm.");
  return { done: true, words: "Both lower blood pressure, but they **start at different places**.\n\n| | Lisinopril | Losartan |\n|---|---|---|\n| Blocks | The enzyme | The receptor |\n| Dry cough | Common | Rare |\n\n- Neither is used in pregnancy\n- Check potassium with both\n\nFrom [[Classes/Hypertension]]. <img src=x onerror=alert(1)>" };
} };
const sync = { shown: { on: false, last: +new Date() - 5 * 86_400_000 }, soon() {}, async pair(code) { if (!code.startsWith("kula-cloud-v1")) throw Object.assign(new (await import("../helper/src/vault.mjs")).Problem("That isn't a Kula code. Copy all of it, from the first line to the last.", 400)); this.shown = { on: true, last: Date.now() }; }, async now() {}, async unpair() { this.shown = { on: false, last: 0 }; } };
const settings = await new Settings().load();
await settings.change({ notes: dir, name: "Rohan", welcomed: true });
const pages = Object.fromEntries([["/", "home"], ["/see/memo", "memo"], ["/see/study", "study"], ["/see/notes", "notes"], ["/see/pages", "pages"]].map(([at, n]) => [at, fs.readFileSync(new URL(`../dist/helper/pages/${n}.html`, import.meta.url), "utf8")]));
const own = path.join(dir, "School/Study Dashboard"); fs.mkdirSync(own, { recursive: true });
fs.writeFileSync(path.join(own, "space.md"), "---\ntype: space\nview: dashboard.html\n---\n"); fs.writeFileSync(path.join(own, "state.json"), '{"lectures":{}}');
fs.writeFileSync(path.join(own, "dashboard.html"), `<!doctype html><html><head><title>Understory</title></head><body><h1>Lectures</h1><label><input type="checkbox" onchange="fetch('/api/set',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({unit:'L1',field:'watched',value:this.checked})}).then(r=>document.title=r.status)"> Hypertension</label><p id="b"></p><script>window.kulaBridge.list().then(l=>{b.textContent=l.entries.length+' files'})</script></body></html>`);
put("Read/To read.md", "---\ntype: reading-list\n---\n\n- [ ] [Why the river turned green](https://www.smallpaper.org/2026/12/28/why-the-river-turned-green) ➕ 2026-12-28\n- [ ] [A clip about heart sounds](https://youtu.be/abcdefg) ➕ 2026-12-29\n- [ ] [Closed club](https://closed.org/a) ➕ 2026-12-30\n");
const para = "The river was green again on Saturday, and nobody on the bridge seemed surprised by it. Every year the same two boats go out before sunrise, and every year someone asks whether it is safe for the fish. ";
const page = async (u) => (u.includes("closed") ? null : { url: u, text: `<title>Why the river turned green</title><meta name="author" content="A. Writer"><article><p>${para}</p><h2>The dye</h2><p>It is orange at first, and then it turns. ${para.repeat(2)}</p><ul><li>Forty pounds of powder</li><li>Two boats</li></ul>${Array.from({ length: 12 }, (_, i) => `<p>Part ${i + 1}. ${para}</p>`).join("")}</article>` });
const looks = [], windowsShown = [], programs = { async open() {}, async window(u) { windowsShown.push(u); }, async look(d) { looks.push(d); }, async examMode() { return []; } };
const server = serve(settings, { page, programs, pages, calendars: new Calendars(async () => new Response(ics)), now: () => now, blocker, claude, sync });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const problems = [];
async function open(where, scheme = "light", size = { width: 1440, height: 900 }) {
  const c = await browser.newContext({ viewport: size, colorScheme: scheme, timezoneId: "America/Chicago" });
  const p = await c.newPage();
  p.on("pageerror", (e) => problems.push(String(e)));
  p.on("console", (m) => m.type() === "error" && !/ERR_CONNECTION|ERR_FAILED|status of 4/.test(m.text()) && problems.push(m.text()));
  await p.clock.setFixedTime(now);
  await c.route(/calendar\.google\.com|canvas\.edu|claude\.ai/, (r) => r.fulfill({ body: "ok" }));
  await p.goto(`${base}${where}#${settings.all.key}`);
  return p;
}
const shot = async (p, name) => { await p.waitForTimeout(450); if (out) await p.screenshot({ path: path.join(out, `${name}.png`) }); };

const cards = (n) => p.waitForFunction((want) => document.querySelectorAll(".card").length === want, n);
const door = async (q, key) => { if (await q.locator(`[data-door="${key}"]`).getAttribute("aria-expanded") !== "true") await q.locator(`[data-door="${key}"]`).click(); await q.locator(`[data-door="${key}"][aria-expanded="true"]`).waitFor(); };
const p = await open("/");
await p.getByRole("button", { name: "Something else" }).waitFor(); await shot(p, "0-suggestion");
await p.getByRole("button", { name: "Something else" }).click();
await p.getByText("What comes first today?").waitFor();
assert.equal(new URL(p.url()).hash, "", "the key leaves the address bar");
await shot(p, "1-first-start");

// Plan the day from to-dos.
await p.getByRole("button", { name: "Hypertension lecture and notes" }).click();
await p.getByRole("button", { name: "20 cardiology questions" }).click();
await p.getByLabel("Later", { exact: true }).fill("Plan the January meeting");
await p.getByRole("button", { name: "Set today" }).click();
await p.getByRole("heading", { name: "Hypertension lecture and notes" }).waitFor();
assert.match(get("Todo/Plan/2026-12-30.md"), /- \*\*Then\*\* 20 cardiology questions/);

// Sites and a calendar are added, renamed, moved and removed on Home.
await p.waitForTimeout(400); await shot(p, "1b-plan"); await door(p, "pages"); await p.getByRole("button", { name: "Change sites" }).click();
const address = p.getByLabel("Address of a new site");
for (const s of ["canvas.edu", "claude.ai", "mail.google.com"]) { await address.fill(s); await address.press("Enter"); await p.getByLabel(/Address of (Canvas|Claude|Mail|Google)/).nth(["canvas.edu", "claude.ai", "mail.google.com"].indexOf(s)).waitFor(); }
await address.fill("not a site"); await address.press("Enter");
await p.getByText("doesn't look right").waitFor();
await address.fill("");
await p.getByRole("button", { name: "Move Claude earlier" }).click();
await p.waitForTimeout(400);
assert.deepEqual(settings.all.sites.map((s) => s.name), ["Claude", "Canvas", "Mail"]);
await p.locator(".site input").nth(4).fill("Email"); await p.locator(".site input").nth(4).press("Tab");
await p.waitForTimeout(300);
assert.equal(settings.all.sites[2].name, "Email");
await p.getByLabel("Private calendar link").fill("https://calendar.google.com/x/basic.ics");
await p.locator("#calendar form button").click();
await p.locator("#calendar").getByText("calendar.google.com").waitFor();
await shot(p, "2-change-home");
await p.locator(".site").nth(1).getByRole("button", { name: "Study" }).click();
await p.waitForTimeout(300);
assert.equal(settings.all.sites[1].study, true);
await p.keyboard.press("Escape");
// Without anything that closes sites, Change says how to add Ondah to Chrome, and notices when it is there.
blocker.there = false; await p.reload(); await p.waitForTimeout(500); await door(p, "pages"); await p.getByRole("button", { name: "Change sites" }).click(); await p.getByText("Load unpacked").waitFor(); await p.waitForTimeout(400); await shot(p, "2b-add-to-chrome");
await fetch(`${base}/chrome`, { method: "POST", headers: { "x-ondah-key": settings.all.key }, body: JSON.stringify({ who: "chrome-test", was: 0 }) }); await p.getByText("Chrome is connected").waitFor({ timeout: 8000 }); await p.keyboard.press("Escape"); await p.getByRole("button", { name: "Name and sort" }).waitFor(); await p.keyboard.press("Escape"); blocker.there = true; settings.all.chrome = false;
await p.mouse.move(0, 0); await p.waitForTimeout(400); await shot(p, "3-home-day"); assert.match(await p.locator('[data-door="today"]').innerText(), /Lunch, 12:30/);
await door(p, "today"); await p.getByText("9 days").waitFor(); await p.waitForTimeout(400); await shot(p, "3a-today");
await door(p, "pages"); await p.waitForTimeout(400); await shot(p, "3c-pages"); await p.getByLabel("Address of a new page").fill("pubmed.gov"); await p.keyboard.press("Enter"); await p.locator(".rows b", { hasText: "Pubmed" }).waitFor(); assert.match(get("Pages/Pages.md"), /## Everyday\n- \[Pubmed\]/); fs.rmSync(path.join(dir, "Pages"), { recursive: true });
const [tab] = await Promise.all([p.context().waitForEvent("page"), p.locator(".rows").getByRole("button", { name: "Canvas" }).click()]);
assert.match(tab.url(), /canvas\.edu/); await tab.close();

// To read, and a page as only its words.
await door(p, "memo"); await p.waitForTimeout(400); await shot(p, "3d-memo"); await p.getByRole("button", { name: "To read" }).click(); await p.getByText("Closed club").waitFor(); await p.waitForTimeout(350); await shot(p, "8-to-read");
await p.getByRole("button", { name: /^Closed club/ }).click(); await p.getByText("The site didn't give the page").waitFor(); await p.getByRole("button", { name: "Open the original" }).waitFor(); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
await p.getByRole("button", { name: /^Why the river/ }).click(); await p.getByText("A. Writer, smallpaper.org").waitFor(); await p.waitForTimeout(300); await shot(p, "8b-reader");
await p.locator(".reader").evaluate((x) => x.scrollTo(0, 900)); await p.waitForTimeout(100); await p.keyboard.press("Escape"); await p.waitForTimeout(300); assert.equal(await p.locator(".reader").count(), 0); assert.ok(await p.locator(".open").count(), "Escape closes only the page");
await p.getByRole("button", { name: /^Why the river/ }).click(); await p.getByText("A. Writer, smallpaper.org").waitFor(); await p.waitForTimeout(300); assert.ok(Math.abs(await p.locator(".reader").evaluate((x) => x.scrollTop) - 900) < 40, "your place is kept");
await p.locator(".reader header").getByRole("button", { name: "Done" }).click(); await p.waitForTimeout(400); assert.match(get("Read/To read.md"), /- \[x] \[Why the river/); assert.equal(fs.readdirSync(path.join(dir, "Saved")).length, 1);
await p.getByRole("button", { name: "Undo" }).click(); await p.waitForTimeout(400); assert.match(get("Read/To read.md"), /- \[ ] \[Why the river/); await p.keyboard.press("Escape"); await p.waitForTimeout(350);
// Working through the plan.
// How long is chosen under Plan, also a number of your own.
await door(p, "plan"); await p.getByRole("button", { name: "50 min", exact: true }).click(); await p.getByRole("button", { name: "Start 50 min" }).waitFor(); assert.equal(settings.all.studyMinutes, 50); await p.waitForTimeout(400); await shot(p, "3b-plan");
await p.getByLabel("Another number of minutes").fill("35"); await p.keyboard.press("Enter"); await p.getByRole("button", { name: "Start 35 min" }).waitFor(); await p.getByRole("button", { name: "25 min", exact: true }).click(); await p.getByRole("button", { name: "Start 25 min" }).waitFor(); await p.keyboard.press("Escape"); await p.waitForTimeout(400); assert.equal(await p.locator(".open").count(), 0);
await p.getByRole("button", { name: "Start" }).click();
await p.getByText("25:00").waitFor();
await p.getByText("Only your study sites open").waitFor();
assert.deepEqual(blocked.splice(0), ["canvas.edu"]);
await p.getByRole("button", { name: "Open Understory" }).waitFor(); await shot(p, "9-studying");
await server.apps.listen(0); await p.getByRole("button", { name: "Open Understory" }).click(); for (let i = 0; i < 40 && !windowsShown.length; i++) await p.waitForTimeout(50);
{ const u = await p.context().newPage(); await u.goto(windowsShown[0]); await u.getByText("3 files").waitFor(); await u.getByRole("checkbox").check(); await u.waitForFunction(() => document.title === "200"); await u.close(); }
// Pages: empty at first, then yours. The button on Home opens it.
{ await fetch(`${base}/apps`, { method: "POST", headers: { "x-ondah-key": settings.all.key }, body: JSON.stringify({ start: "@pages" }) });
  await fetch(`${base}/chrome`, { method: "POST", headers: { "x-ondah-key": settings.all.key }, body: JSON.stringify({ who: "chrome-test", was: 0, tabs: [{ id: 1, title: "Pathoma, chapter 4", url: "https://pathoma.com/4" }, { id: 2, title: "Pages", url: windowsShown.at(-1) }] }) });
  const u = await p.context().newPage(); await u.setViewportSize({ width: 1180, height: 760 }); const bad = []; u.on("pageerror", (e) => bad.push(String(e))); await u.goto(windowsShown.at(-1)); await u.getByText("Nothing here yet").waitFor(); await u.screenshot({ path: path.join(out, "pages-0-empty.png") });
  const put = async (a) => { await u.getByLabel("Address of a new page").fill(a); await u.keyboard.press("Enter"); await u.waitForTimeout(450); }, groups = () => u.locator("section[data-group]").evaluateAll((all) => all.map((s) => [s.dataset.group, ...[...s.querySelectorAll(".page b")].map((x) => x.textContent)])), until = async (want) => { for (let i = 0; i < 40; i++) { if (JSON.stringify(await groups()) === JSON.stringify(want)) return; await u.waitForTimeout(50); } assert.deepEqual(await groups(), want); };
  await put("canvas.edu"); await put("mail.google.com"); await put("clinic-schedule.org"); await until([["Everyday", "Canvas", "Mail", "Clinic-schedule"]]);
  for (const n of ["Study", "Clinic"]) { await u.getByLabel("Name of a new group").fill(n); await u.keyboard.press("Enter"); await u.waitForTimeout(450); }
  const drag = async (from, to, dy = 4) => { await u.waitForTimeout(450); const a = await u.locator(".page", { hasText: from }).boundingBox(), b = await u.locator(`section[data-group="${to}"]`).boundingBox(); await u.mouse.move(a.x + 60, a.y + 20); await u.mouse.down(); await u.mouse.move(a.x + 90, a.y + 30, { steps: 3 }); await u.mouse.move(b.x + 80, b.y + b.height - dy, { steps: 6 }); };
  await drag("Clinic-schedule", "Clinic"); await u.screenshot({ path: path.join(out, "pages-1-drag.png") }); await u.mouse.up(); await until([["Everyday", "Canvas", "Mail"], ["Study"], ["Clinic", "Clinic-schedule"]]);
  await drag("Canvas", "Study"); await u.mouse.up(); await until([["Everyday", "Mail"], ["Study", "Canvas"], ["Clinic", "Clinic-schedule"]]); assert.equal(windowsShown.length, 2, "dragging doesn't open it");
  await u.getByRole("button", { name: "Change Clinic-schedule" }).click(); await u.getByRole("button", { name: "Rename", exact: true }).click(); await u.keyboard.type("Clinic hours"); await u.keyboard.press("Enter"); await until([["Everyday", "Mail"], ["Study", "Canvas"], ["Clinic", "Clinic hours"]]);
  await u.getByRole("button", { name: "Add from open tabs" }).click(); assert.equal(await u.locator(".tray li").count(), 1); await u.getByLabel("Group for the new page").selectOption("Study"); await u.getByRole("button", { name: "Add Pathoma, chapter 4" }).click(); await until([["Everyday", "Mail"], ["Study", "Canvas", "Pathoma, chapter 4"], ["Clinic", "Clinic hours"]]);
  await u.locator(".page .open", { hasText: "Pathoma" }).focus(); await u.keyboard.press("Alt+ArrowUp"); await until([["Everyday", "Mail"], ["Study", "Pathoma, chapter 4", "Canvas"], ["Clinic", "Clinic hours"]]);
  await u.getByRole("button", { name: "Change the group Clinic" }).click(); await u.screenshot({ path: path.join(out, "pages-2.png") }); await u.locator(".menu").getByRole("button", { name: "Remove" }).click(); await until([["Everyday", "Mail"], ["Study", "Pathoma, chapter 4", "Canvas"]]); await u.getByRole("button", { name: "Undo" }).click(); await until([["Everyday", "Mail"], ["Study", "Pathoma, chapter 4", "Canvas"], ["Clinic", "Clinic hours"]]);
  await u.waitForTimeout(400); await u.locator(".page .open", { hasText: "Mail" }).click(); await u.getByText("Mail opens again when you are done studying").waitFor(); await u.locator(".page .open", { hasText: "Canvas" }).click(); await u.waitForTimeout(300); assert.equal(windowsShown.at(-1), "https://canvas.edu/");
  await u.emulateMedia({ colorScheme: "dark" }); await u.setViewportSize({ width: 560, height: 760 }); await u.waitForTimeout(300); await u.screenshot({ path: path.join(out, "pages-3-dark.png") }); assert.equal(await u.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); assert.deepEqual(bad, []); await u.close(); }
assert.equal(JSON.parse(fs.readFileSync(path.join(own, "state.json"), "utf8")).lectures.L1.watched, true);
await p.getByRole("button", { name: "Pause" }).click();
await p.getByText("Paused.").waitFor();
await p.getByRole("button", { name: "Go on" }).click();
await p.getByRole("button", { name: "Leave" }).click();
await p.getByRole("button", { name: /Stay \(leaving in/ }).click();
await p.getByRole("button", { name: "Leave", exact: true }).waitFor();
assert.deepEqual(blocked.splice(0), ["open", "canvas.edu,pathoma.com"]);
await p.locator(".now").getByRole("button", { name: "Done" }).click();
await p.getByRole("button", { name: "Start" }).waitFor();
assert.deepEqual(blocked.splice(0), ["open"]);
await p.getByRole("heading", { name: "20 cardiology questions" }).waitFor();
assert.match(get("Todo/To-do.md"), /- \[x] Hypertension/);
await door(p, "plan"); await p.getByRole("button", { name: "Not this one" }).click();
await p.getByRole("heading", { name: "Plan the January meeting" }).waitFor();

// A clear memo is sent at once, and Undo takes it back.
await door(p, "memo"); const memo = p.getByRole("textbox", { name: "Memo" }); assert.ok(await memo.evaluate((e) => e === document.activeElement), "one click, and you can write");
await memo.fill("Add eggs to Groceries"); await memo.press("Enter");
await p.getByText("Added to Groceries").waitFor();
assert.match(get("Keep/g.md"), /- \[ ] Eggs/);
await p.getByRole("button", { name: "Undo" }).click();
await p.getByText("Taken back").waitFor();
assert.doesNotMatch(get("Keep/g.md"), /Eggs/);
// One with several parts is checked first.
await memo.fill("Lunch with Sam on Friday at noon. Remind me to pack my charger. Something about dots breathing. Ask Claude to outline the renal talk"); await memo.press("Enter");
await p.getByText("Is this right?").waitFor();
await shot(p, "4-memo-check");
const [cal] = await Promise.all([p.context().waitForEvent("page"), p.locator(".memo-check .go").click()]);
assert.match(cal.url(), /calendar\.google\.com/); await cal.close();
await p.getByText("4 things sorted").waitFor();
await p.getByRole("button", { name: "2 in your Inbox" }).click();
await p.getByRole("heading", { name: "Inbox" }).waitFor();
await shot(p, "5-waiting");
const dots = p.locator(".card").filter({ has: p.locator("textarea") }).first();
await dots.getByRole("textbox").fill("Dots breathing, buy a frame");
await dots.getByRole("button", { name: "Keep" }).click();
await p.getByPlaceholder("Find a note to add it to").fill("groc");
await p.getByRole("button", { name: "Groceries" }).waitFor(); await shot(p, "5b-keep");
await p.getByRole("button", { name: "Groceries" }).click(); await p.getByText("Added to Groceries").last().waitFor();
assert.match(get("Keep/g.md"), /- \[ ] Dots breathing, buy a frame/);
await cards(1);
await p.locator(".did").getByRole("button", { name: "Undo" }).click(); await p.getByText("Undone").waitFor();
assert.doesNotMatch(get("Keep/g.md"), /Dots/); await p.waitForTimeout(400); await cards(2);
await p.locator(".card").first().getByRole("button", { name: "Delete" }).click(); await p.getByText("Deleted").waitFor(); await p.waitForTimeout(400);
await p.getByRole("button", { name: /^To-do/ }).filter({ has: p.locator("small") }).click(); await p.waitForTimeout(300); await p.locator(".went:not(.all)").first().click(); await p.waitForTimeout(300); await shot(p, "5c-sorted");
await p.getByRole("button", { name: "Back to New" }).click(); await p.getByText("Back in your Inbox").waitFor(); await p.waitForTimeout(400);
await cards(2);
await p.locator(".did").getByRole("button", { name: "Undo" }).click(); await p.getByText("Undone").waitFor(); await p.waitForTimeout(400);
await p.getByRole("button", { name: "Back", exact: true }).click(); await door(p, "plan");

// The plan changed on the phone: nothing is overwritten.
put("Todo/Plan/2026-12-30.md", get("Todo/Plan/2026-12-30.md").replace("Plan the January meeting", "Call home"));
await p.getByRole("button", { name: /^Done: Plan the/ }).click();
await p.getByRole("heading", { name: "Call home" }).waitFor();

// The helper stops: Home keeps the last plan, and a memo waits and then goes through.
const { port } = server.address();
server.closeAllConnections(); await new Promise((r) => server.close(r));
await door(p, "memo"); await memo.fill("Buy batteries"); await memo.press("Enter");
await p.getByText("Waiting to save").waitFor();
await p.evaluate(() => window.dispatchEvent(new Event("focus")));
await p.getByText("Your notes can't be reached right now. This is from").waitFor();
await p.getByRole("heading", { name: "Call home" }).waitFor();
await new Promise((r) => server.listen(port, "127.0.0.1", r));
await p.getByText("Your waiting memo is saved").waitFor({ timeout: 20_000 });
await p.getByText("Your notes can't be reached right now.").waitFor({ state: "detached" });
assert.equal(get("Todo/To-do.md").match(/Buy batteries/g).length, 1);

const night = await open("/", "dark");
await night.waitForTimeout(500); await door(night, "memo"); await night.locator(".inbox").click(); await night.getByRole("heading", { name: "Inbox" }).waitFor(); await shot(night, "5d-inbox-night"); await night.keyboard.press("Escape"); await night.keyboard.press("Escape");
await night.getByRole("heading", { name: "Call home" }).waitFor(); await night.waitForTimeout(400); await shot(night, "6-home-night"); for (const k of ["plan", "today", "pages", "memo"]) { await door(night, k); await night.waitForTimeout(400); await shot(night, `6-night-${k}`); }
const small = await open("/", "light", { width: 1280, height: 640 });
await small.getByRole("heading", { name: "Call home" }).waitFor(); await door(small, "plan"); await small.waitForTimeout(400); await shot(small, "7-small-screen");
const pop = await open("/see/memo", "light", { width: 760, height: 420 });
await pop.getByRole("textbox", { name: "Memo" }).fill("Something about shelves"); await pop.keyboard.press("Enter");
await pop.getByText("Where does this go?").waitFor(); await shot(pop, "8-memo");
// Sticky notes: write one, tick it, add to it, unpin it.
const notes = await open("/see/notes", "light", { width: 760, height: 460 });
await notes.getByRole("button", { name: "New sticky note" }).click();
await notes.getByRole("textbox", { name: "New sticky note" }).fill("Clinic bag\nStethoscope\nBadge");
await shot(notes, "10-new-note");
await notes.getByRole("button", { name: "Pin to the top" }).click();
await notes.getByRole("button", { name: /Clinic bag/ }).click();
await notes.getByRole("checkbox", { name: "Badge" }).click();
await notes.getByLabel("Add a line").fill("Snack"); await notes.keyboard.press("Enter");
await notes.getByRole("checkbox", { name: "Snack" }).waitFor();
await shot(notes, "11-note");
const file = fs.readdirSync(path.join(dir, "Keep")).find((f) => f.includes("clinic-bag"));
assert.match(get(`Keep/${file}`), /screen_pin: true[\s\S]*- \[ ] Stethoscope\n- \[x] Badge\n- \[ ] Snack/);
await notes.getByRole("button", { name: "Unpin" }).click();
await notes.getByRole("button", { name: /Clinic bag/ }).waitFor({ state: "detached" });
await notes.getByRole("button", { name: "New sticky note" }).click();
await notes.getByRole("textbox", { name: "New sticky note" }).pressSequentially("groc");
await notes.getByRole("button", { name: "Pin “Groceries”" }).click();
await notes.getByRole("button", { name: /Groceries/ }).waitFor();
// The bar on top, and leaving early.

const send = (body) => fetch(`${base}/study`, { method: "POST", headers: { "x-ondah-key": settings.all.key }, body: JSON.stringify(body) }).then((r) => r.json());
await send({ do: "start", task: "20 cardiology questions" });
const bar = await open("/see/study", "light", { width: 760, height: 90 });
await bar.locator(".bar").hover(); await bar.getByRole("button", { name: "Pause" }).waitFor(); await shot(bar, "12-study-bar");
now = new Date(+now + 26 * 60_000);
await bar.reload(); await bar.getByText("Time's up").waitFor();
await bar.getByRole("button", { name: "10 more" }).click(); await bar.getByText("10:00").waitFor();
await bar.locator(".bar").hover(); await bar.getByRole("button", { name: "Leave" }).click();
await bar.locator(".bar").waitFor({ state: "detached", timeout: 13_000 });
assert.equal((await fetch(`${base}/study`, { headers: { "x-ondah-key": settings.all.key } }).then((r) => r.json())).on, false);
assert.equal(blocked.at(-1), "open");

// Three things for Claude, sent and forgotten. Nothing shows until the session is over.
claude.there = true;
const c = await open("/");
const tell = async (words) => { await door(c, "memo"); await c.getByRole("textbox", { name: "Memo" }).fill(words); await c.keyboard.press("Enter"); await c.getByText("Given to Claude").waitFor(); };
await tell("Ask Claude to compare lisinopril and losartan");
await send({ do: "start", task: "20 cardiology questions" }); await c.reload(); await c.getByRole("button", { name: "Pause" }).waitFor();
await tell("Ask Claude to make a schedule for next week");
await tell("Ask Claude to summarize the video notes");
await new Promise((r) => setTimeout(r, 1500));
assert.equal(await c.locator(".jobs").isVisible(), false);
await send({ do: "leave" }); await c.reload();
await c.locator('[data-door="memo"]').getByText("Claude has a question").waitFor(); await door(c, "memo"); await c.waitForTimeout(400); await shot(c, "13-claude-home");
await c.locator(".jobs").click();
await c.getByText("Should it cover weekends too?").waitFor(); await c.getByText("You reached a limit in Claude.").waitFor();
assert.equal(await c.locator(".answer img").count(), 0);
await c.waitForTimeout(400); await shot(c, "14-claude-jobs");
await c.getByRole("textbox", { name: "Your answer" }).fill("No, weekdays only"); await c.getByRole("button", { name: "Send", exact: true }).last().click();
await c.getByText("Has a question", { exact: true }).waitFor({ state: "detached" });
await c.getByText("Finished", { exact: true }).nth(1).waitFor({ timeout: 10_000 });
await c.getByRole("button", { name: "Put away" }).first().click();
// The phone: Home says when it has drifted, and the code from Kula puts it right.
await c.keyboard.press("Escape");
await c.getByRole("button", { name: /Your phone last matched on/ }).waitFor(); await c.waitForTimeout(400); await shot(c, "15-phone-apart");
await c.getByRole("button", { name: /Your phone last matched on/ }).click();
await c.getByLabel("Code from Kula").fill("hello"); await c.getByRole("button", { name: "Connect" }).click();
await c.getByText("That isn't a Kula code.").waitFor();
await c.getByLabel("Code from Kula").fill("kula-cloud-v1\nKULA-X\nhttps://x\ny"); await c.getByRole("button", { name: "Connect" }).click();
await c.getByText("In step. Last checked just now.").waitFor(); await c.waitForTimeout(300); await shot(c, "16-phone");
assert.equal(await c.locator(".apart").isVisible(), false);
// A plan filled in on the phone, with a skip, a name of its own and a second Later. What the laptop does keeps all of it.
const today = `Todo/Plan/${now.toLocaleDateString("en-CA")}.md`;
put(today, "---\ntype: day-plan\n---\n- **First ✓** Edema lecture\n- **Then, skipped** Laundry\n- **Main idea** Starling forces\n- **Later** Ten questions\n- **Later** Call the clinic\n");
const ph = await open("/");
await ph.getByRole("heading", { name: "Starling forces" }).waitFor(); await shot(ph, "17-plan-from-phone");
assert.equal(await ph.getByText("Laundry").count(), 0);
await door(ph, "plan"); await ph.getByRole("button", { name: "Done: Starling forces" }).click(); await ph.getByRole("heading", { name: "Ten questions" }).waitFor();
await ph.getByRole("button", { name: "Not this one" }).click(); await ph.getByRole("heading", { name: "Call the clinic" }).waitFor();
assert.equal(get(today).split("---\n")[2], "- **First ✓** Edema lecture\n- **Then, skipped** Laundry\n- **Main idea ✓** Starling forces\n- **First** Call the clinic\n- **Then** Ten questions\n");
// Someone new: one question at a time, all of it skippable, and nothing about anyone filled in.
{ await settings.change({ welcomed: false, name: "", sites: [] }); while (settings.all.calendars.length) await settings.change({ dropCalendar: 0 });
  const w = await open("/"); const next = async () => { await w.getByRole("button", { name: "Next" }).click(); await w.waitForTimeout(350); };
  await w.getByText("What should Ondah call you?").waitFor(); assert.equal(await w.locator(".doors").isVisible(), false); await shot(w, "w1-name");
  await w.getByLabel("Your name").fill("Priya"); await w.keyboard.press("Enter"); await w.getByText("What are you working toward?").waitFor(); assert.equal(settings.all.name, "Priya");
  await w.getByRole("button", { name: "Deadlines" }).click(); await w.getByRole("button", { name: "50 minutes" }).click(); await w.waitForTimeout(350); await shot(w, "w2-focus"); assert.equal(settings.all.examWord, "deadline"); assert.equal(settings.all.studyMinutes, 50); await next();
  const url = w.getByLabel("Address of a site"); await url.fill("nonsense here"); await w.keyboard.press("Enter"); await w.getByText("doesn't look right").waitFor(); await w.getByLabel("Address of a site").fill("github.com"); await w.keyboard.press("Enter"); await w.locator(".mine").getByText("Github").waitFor(); await w.waitForTimeout(350); await w.getByRole("button", { name: "Study", exact: true }).click(); await w.waitForTimeout(350); await shot(w, "w3-sites"); assert.equal(settings.all.sites[0].study, true);
  await w.reload(); await w.getByText("Which sites do you open every day?").waitFor(); await next(); await w.getByText("Where is your calendar?").waitFor(); await shot(w, "w4-calendar"); await w.getByRole("button", { name: "Skip", exact: true }).click();
  await w.getByText("Light or dark?").waitFor(); await w.waitForTimeout(350); await shot(w, "w5-look"); await w.getByRole("button", { name: "Dark" }).click(); await w.waitForTimeout(300); assert.deepEqual(looks, [true]); await w.waitForTimeout(800); await next();
  await w.getByText("Ready, Priya.").waitFor(); await shot(w, "w6-ready"); await w.getByRole("button", { name: "Open Home" }).click(); await w.locator(".doors").waitFor(); assert.equal(settings.all.welcomed, true);
  await w.waitForTimeout(500); await door(w, "pages"); await w.getByRole("button", { name: "Change sites" }).click(); await w.locator("#you").getByRole("button", { name: "Light", exact: true }).click(); await w.waitForTimeout(200); assert.deepEqual(looks, [true, false]); await w.getByRole("button", { name: "Ask me the first questions again" }).click(); await w.getByText("What should Ondah call you?").waitFor(); assert.equal(await w.getByLabel("Your name").inputValue(), "Priya");
  await settings.change({ welcomed: false }); const v = await open("/", "dark"); await v.getByRole("button", { name: "Skip all" }).click(); await v.getByRole("button", { name: "Open Home" }).click(); await v.locator(".doors").waitFor(); await v.reload(); await v.locator(".doors").waitFor(); }
await browser.close(); server.close();
assert.deepEqual(problems, []);
console.log("ok: Home and Memo do what they should");
process.exit(0);
