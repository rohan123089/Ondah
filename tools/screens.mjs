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
const now = new Date(2026, 11, 30, 10, 5);
const settings = await new Settings().load();
await settings.change({ notes: dir, name: "Rohan" });
const pages = Object.fromEntries([["/", "home"], ["/memo", "memo"]].map(([at, n]) => [at, fs.readFileSync(new URL(`../dist/helper/pages/${n}.html`, import.meta.url), "utf8")]));
const server = serve(settings, { pages, calendars: new Calendars(async () => new Response(ics)), now: () => now });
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

const p = await open("/");
await p.getByText("What comes first today?").waitFor();
assert.equal(new URL(p.url()).hash, "", "the key leaves the address bar");
await shot(p, "1-first-start");

// Plan the day from to-dos.
await p.getByRole("button", { name: "Hypertension lecture and notes" }).click();
await p.getByRole("button", { name: "20 cardiology questions" }).click();
await p.getByLabel("Later", { exact: true }).fill("Plan the January meeting");
await p.getByRole("button", { name: "Set today" }).click();
await p.getByRole("heading", { name: "Hypertension lecture and notes" }).waitFor();
assert.match(get("Plan/2026-12-30.md"), /- \[ ] 20 cardiology questions \[slot:: then]/);

// Sites and a calendar are added, renamed, moved and removed on Home.
await p.getByRole("button", { name: "Add the sites you open every day" }).click();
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
await p.keyboard.press("Escape");
await p.getByText("9 days").waitFor();
await p.mouse.move(0, 0);
await shot(p, "3-home-day");
const [tab] = await Promise.all([p.context().waitForEvent("page"), p.getByRole("button", { name: "Canvas" }).click()]);
assert.match(tab.url(), /canvas\.edu/); await tab.close();

// Working through the plan.
await p.getByRole("button", { name: "Start" }).click();
await p.getByText("Since 10:05").waitFor();
await p.getByRole("button", { name: "Done" }).click();
await p.getByRole("heading", { name: "20 cardiology questions" }).waitFor();
assert.match(get("Todo/To-do.md"), /- \[x] Hypertension/);
await p.getByRole("button", { name: "Not this one" }).click();
await p.getByRole("heading", { name: "Plan the January meeting" }).waitFor();

// A clear memo is sent at once, and Undo takes it back.
const memo = p.getByRole("textbox", { name: "Memo" });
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
await p.getByRole("button", { name: "2 waiting" }).click();
await p.getByText("Waiting for a place").waitFor();
await shot(p, "5-waiting");
await p.locator(".card").first().getByRole("button", { name: "Keep" }).click();
await p.waitForTimeout(300);
assert.equal(await p.locator(".card").count(), 1);
await p.getByRole("button", { name: "Close" }).click();

// The plan changed on the phone: nothing is overwritten.
put("Plan/2026-12-30.md", get("Plan/2026-12-30.md").replace("Plan the January meeting", "Call home"));
await p.getByRole("button", { name: "Done" }).click();
await p.getByRole("heading", { name: "Call home" }).waitFor();

// The helper stops: Home keeps the last plan, and a memo waits and then goes through.
const { port } = server.address();
server.closeAllConnections(); await new Promise((r) => server.close(r));
await memo.fill("Buy batteries"); await memo.press("Enter");
await p.getByText("Waiting to save").waitFor();
await p.evaluate(() => window.dispatchEvent(new Event("focus")));
await p.getByText("Your notes can't be reached right now. This is from").waitFor();
await p.getByRole("heading", { name: "Call home" }).waitFor();
await new Promise((r) => server.listen(port, "127.0.0.1", r));
await p.getByText("Your waiting memo is saved").waitFor({ timeout: 20_000 });
await p.getByText("Your notes can't be reached right now.").waitFor({ state: "detached" });
assert.equal(get("Todo/To-do.md").match(/Buy batteries/g).length, 1);

const night = await open("/", "dark");
await night.getByRole("heading", { name: "Call home" }).waitFor(); await shot(night, "6-home-night");
const small = await open("/", "light", { width: 1280, height: 640 });
await small.getByRole("heading", { name: "Call home" }).waitFor(); await shot(small, "7-small-screen");
const pop = await open("/memo", "light", { width: 760, height: 420 });
await pop.getByRole("textbox", { name: "Memo" }).fill("Something about shelves"); await pop.keyboard.press("Enter");
await pop.getByText("Where does this go?").waitFor(); await shot(pop, "8-memo");
await browser.close(); server.close();
assert.deepEqual(problems, []);
console.log("ok: Home and Memo do what they should");
process.exit(0);
