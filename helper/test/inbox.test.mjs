import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Vault } from "../src/vault.mjs";

const now = new Date();
function start(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  for (const [rel, text] of Object.entries(files)) put(rel, text);
  const all = () => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".md")).sort().map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]));
  return { v: new Vault(dir), put, all, get: (rel) => fs.readFileSync(path.join(dir, rel), "utf8") };
}
const TODO = "---\ntype: todo\n---\n\n- [ ] Old\n", KEEP = "---\ntype: keep-card\nkind: list\nlabels: [Home]\n---\nGroceries\n\n- [ ] Milk\n";
const waits = async (v, text) => (await v.file({ text, place: "Keep", unsure: true }, { now })).card;

test("a card goes anywhere, moves on, and every step can be taken back exactly", async () => {
  const { v, all } = start({ "Todo/To-do.md": TODO, "Keep/g.md": KEEP });
  const card = await waits(v, "Bread");
  const states = [], undos = [];
  for (const [place, more] of [["To-do", { words: "Rye bread tomorrow" }], ["Keep", { into: "Keep/g.md" }], ["To read"], ["Keep", { labels: ["food"] }], ["Claude"], ["Inbox"], ["Away"]]) {
    states.push(all()); undos.push((await v.sort(card, place, { now, ready: ["Claude"], ...more })).undo);
  }
  assert.equal((await v.inbox(now)).cards.length, 0);
  // Notes that were made on the way are put away, not deleted; everything else is as it was, letter for letter.
  while (undos.length) {
    await v.takeBack(undos.pop()); const then = states.pop(), got = all();
    for (const rel of Object.keys(then)) assert.equal(got[rel], then[rel], rel);
    for (const rel of Object.keys(got)) if (!(rel in then)) assert.match(got[rel], /archived: true|status: archived|^---\n[^]*?---\n\n?$/, rel);
  }
  await assert.rejects(v.takeBack("x"), /can't be undone/);
});
test("the words, the place and the note it went to are shown", async () => {
  const { v, get } = start({ "Todo/To-do.md": TODO, "Keep/g.md": KEEP });
  await v.sort(await waits(v, "Bred"), "Keep", { now, into: "Keep/g.md", words: "Bread" });
  await v.sort(await waits(v, "Call Sam tomorrow"), "To-do", { now });
  assert.ok(get("Keep/g.md").endsWith("- [ ] Milk\n- [ ] Bread\n"));
  const box = await v.inbox(now);
  assert.deepEqual(box.sorted.map((c) => [c.words, c.to, c.tag]).sort(), [["Bread", "Keep", "Groceries"], ["Call Sam tomorrow", "To-do", "Tomorrow"]]);
  assert.deepEqual(box.notes, [{ rel: "Keep/g.md", name: "Groceries" }]);
  const t = (await v.todos()).find((x) => x.title === "Call Sam");
  assert.ok(t); await v.setPlan("2027-01-01", [{ text: "Call Sam", slot: "first", done: false }], []); await v.finish("Call Sam", "2027-01-01");
  const done = (await v.inbox(now)).sorted.find((c) => c.to === "To-do"); assert.equal(done.tag, "Done");
  // Finished things stay where they are: moving would make a second one, deleting only takes the card.
  const before = get("Todo/To-do.md");
  await assert.rejects(v.sort(done.rel, "Keep", { now }), /changed since/); assert.equal((await v.inbox(now)).sorted.find((c) => c.rel === done.rel).to, "To-do");
  assert.equal((await v.sort(done.rel, "Away", { now })).left, "To-do"); assert.equal(get("Todo/To-do.md"), before);
});
test("undo keeps what the phone wrote meanwhile, or changes nothing", async () => {
  const { v, put, get, all } = start({ "Todo/To-do.md": TODO });
  const { undo } = await v.sort(await waits(v, "Bread"), "To-do", { now });
  put("Todo/To-do.md", get("Todo/To-do.md").replace("- [ ] Old", "- [ ] From the phone\n- [ ] Old"));
  await v.takeBack(undo);
  assert.equal(get("Todo/To-do.md"), TODO.replace("- [ ] Old", "- [ ] From the phone\n- [ ] Old")); assert.equal((await v.waiting()).length, 1);
  const again = await v.sort((await v.waiting())[0].rel, "To-do", { now });
  put("Todo/To-do.md", get("Todo/To-do.md").replace("- [ ] Bread", "- [x] Bread ✅ 2026-12-30"));
  const was = all(); await assert.rejects(v.takeBack(again.undo), /can't be undone/); assert.deepEqual(all(), was);
});
test("what can't be done leaves everything as it was", async () => {
  const { v, all } = start({ "Todo/To-do.md": TODO });
  const card = await waits(v, "Bread"), was = all();
  await assert.rejects(v.sort(card, "Keep", { now, into: "Keep/none.md" }), /no longer in Keep/); await assert.rejects(v.sort(card, "Moon", { now }), /Pick a place/); await assert.rejects(v.sort("../x.md", "Keep", { now }), /isn't in your Inbox/);
  assert.deepEqual(all(), was);
});
