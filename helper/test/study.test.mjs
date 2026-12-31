import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as K from "../src/kula.mjs";
import { Vault } from "../src/vault.mjs";
import { Settings } from "../src/settings.mjs";

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
process.env.ONDAH_HOME = temp();
const { Study } = await import("../src/study.mjs");
const { Blocker } = await import("../src/blocker.mjs");
const put = (dir, rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
const get = (dir, rel) => fs.readFileSync(path.join(dir, rel), "utf8");

test("a session blocks, pauses, goes on and always unblocks", async () => {
  const settings = await new Settings().load();
  await settings.change({ sites: [{ url: "www.canvas.edu", study: true }, { url: "youtube.com" }] });
  let at = new Date(2026, 11, 30, 10, 0);
  const log = [];
  const blocker = { there: true, async on(h) { log.push(["on", h.join()]); return ""; }, async off() { log.push(["off"]); return ""; } };
  const study = await new Study(settings, blocker, () => at).load();
  assert.deepEqual(log.splice(0), [["off"]], "nothing stays blocked after a restart");
  await assert.rejects(study.do("start", { task: " " }));
  let s = await study.do("start", { task: "Renal" });
  assert.equal(s.left, 25 * 60_000);
  assert.ok(s.blocking);
  await assert.rejects(study.do("start", { task: "Other" }), /already running/);
  at = new Date(+at + 10 * 60_000);
  s = await study.do("pause");
  assert.equal(s.left, 15 * 60_000);
  at = new Date(+at + 30 * 60_000);
  assert.equal(study.shown.left, 15 * 60_000);
  s = await study.do("resume");
  assert.equal(s.left, 15 * 60_000);
  assert.deepEqual(log.splice(0), [["on", "canvas.edu"], ["off"], ["on", "canvas.edu"]]);

  const again = await new Study(settings, blocker, () => at).load();
  assert.equal(again.shown.task, "Renal", "it goes on after a restart");
  assert.deepEqual(log, []);
  let ticked = "";
  await assert.rejects(study.do("done", { finish: async (t) => { ticked = t; throw new Error("no notes"); } }));
  assert.equal(ticked, "Renal");
  assert.deepEqual(log.splice(0), [["off"]], "unblocked even when ticking fails");
  assert.equal(study.shown.on, false);

  await study.do("start", { task: "Left open" });
  at = new Date(+at + 9 * 3600_000);
  log.length = 0;
  assert.equal((await new Study(settings, blocker, () => at).load()).shown.on, false);
  assert.deepEqual(log, [["off"]]);
});

const cli = process.env.FOCUSER_CLI;
test("Focuser gets a list with only the study sites allowed", { skip: !cli }, async () => {
  const b = new Blocker(() => cli, ["--db", path.join(temp(), "f.db")]);
  const { execFileSync } = await import("node:child_process");
  const lists = () => JSON.parse(execFileSync(cli, ["--json", ...b.extra, "list", "ls"])).data;
  const check = (d) => JSON.stringify(JSON.parse(execFileSync(cli, ["--json", ...b.extra, "check", d])).data);
  assert.equal(await b.off(), "");
  assert.equal(await b.on([]), "");
  assert.equal(lists().length, 0, "nothing allowed means nothing blocked");
  const closes = () => execFileSync(cli, [...b.extra, "setting", "get", "block_unsupported_browsers"]).toString().trim();
  assert.equal(await b.on(["canvas.edu", "uworld.com"]), "");
  assert.equal(closes(), "false", "no browser is ever closed because of Ondah");
  execFileSync(cli, [...b.extra, "setting", "set", "block_unsupported_browsers", "true"]);
  await b.spareBrowsers(); assert.equal(closes(), "true", "unless you chose it yourself");
  console.log(check("youtube.com"), check("canvas.edu"), check("www.uworld.com"));
  assert.notEqual(check("youtube.com").replace("youtube.com", ""), check("canvas.edu").replace("canvas.edu", ""));
  assert.equal(await b.on(["canvas.edu"]), "");
  assert.equal(lists().length, 1);
  assert.equal(lists()[0].exceptions.length, 5);
  assert.equal(check("uworld.com").replace("uworld.com", ""), check("youtube.com").replace("youtube.com", ""));
  assert.equal(await b.off(), "");
  assert.equal(lists()[0].enabled, false);
});

test("sticky notes are Keep cards", async () => {
  const dir = temp(), v = new Vault(dir), now = new Date(2026, 11, 30, 10, 5), today = "2026-12-30";
  const card = (extra, body) => `---\ntype: keep-card\nkeep: true\nrank: "V"\n${extra}---\n${body}`;
  put(dir, "Keep/a.md", card("screen_pin: true\n", "Before the exam\n\n- [ ] Print the card\n- [x] Sleep\n- [ ] \n"));
  put(dir, "Keep/b.md", card("screen_pin: true\nscreen_pin_until: 2026-12-29\n", "Old\n"));
  put(dir, "Keep/c.md", card("", "Not pinned\n"));
  put(dir, "Keep/d.md", card("screen_pin: true\narchived: true\n", "Put away\n"));
  assert.deepEqual((await v.pins(today)).map((p) => [p.title, p.lines]), [["Before the exam", [{ text: "Print the card", done: false }, { text: "Sleep", done: true }]]]);
  await v.tick("Keep/a.md", "Print the card", true);
  assert.ok(get(dir, "Keep/a.md").includes("- [x] Print the card\n- [x] Sleep\n- [ ] \n"));
  await assert.rejects(v.tick("Keep/a.md", "Print the card", true), /changed/);
  await v.addLine("Keep/a.md", "Bring water");
  assert.ok(get(dir, "Keep/a.md").includes("- [x] Sleep\n- [ ] Bring water\n- [ ] \n"));
  await v.pin({ rel: "Keep/b.md" }, now);
  await v.pin({ words: "Clinic bag\nStethoscope\nBadge" }, now);
  assert.equal((await v.pins(today)).length, 3);
  await assert.rejects(v.pin({ rel: "Keep/c.md" }, now), /Three is the most/);
  const made = (await v.pins(today)).find((p) => p.title === "Clinic bag");
  assert.deepEqual(made.lines.map((l) => l.text), ["Stethoscope", "Badge"]);
  assert.equal(made.rel, "Keep/2026-12-30-1005-laptop-clinic-bag.md");
  await v.unpin("Keep/a.md");
  assert.match(get(dir, "Keep/a.md"), /screen_pin: false/);
  assert.ok(K.keepNote("Keep/a.md", get(dir, "Keep/a.md")), "it stays in Keep");
  await assert.rejects(v.unpin("Todo/To-do.md"), /isn't in Keep/);
});

test("the first questions are only for someone new", async () => {
  const was = process.env.ONDAH_HOME, go = async (had) => { const d = process.env.ONDAH_HOME = temp(); if (had) fs.writeFileSync(path.join(d, "settings.json"), JSON.stringify(had)); const { Settings: S } = await import(`../src/settings.mjs?${Math.random()}`); return (await new S().load()).shown.welcomed; };
  assert.deepEqual([await go(null), await go({ key: "k" }), await go({ key: "k", name: "R" }), await go({ key: "k", sites: [{ name: "a", url: "https://a.com" }] }), await go({ key: "k", name: "R", welcomed: false })], [false, false, true, true, false]); process.env.ONDAH_HOME = was;
});
