import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import * as K from "../src/kula.mjs";
import { Vault } from "../src/vault.mjs";

// The phone's own tests hold the same note (calm ports, PlanNoteTest.kt), so both read one file the same way.
const note = "---\ntype: day-plan\ndate: 2026-12-30\n---\n- **First ✓** Edema lecture\n- **Then** Ten questions\n- **Later, skipped** Laundry\n- **Main idea** Starling forces\n\nMy own words\n";
const items = [{ text: "Edema lecture", slot: "first", done: true }, { text: "Ten questions", slot: "then", done: false }, { text: "Laundry", slot: "later", done: false, skipped: true }, { text: "Starling forces", slot: "Main idea", done: false }];

test("the plan note is the phone's plan note", () => {
  assert.deepEqual(K.readPlan(note), items);
  assert.equal(K.writePlan(note, "2026-12-30", items), note);
  assert.equal(K.writePlan(null, "2026-12-30", items), note.split("\nMy own")[0]);
  assert.deepEqual(K.readPlan(note.replaceAll("\n", "\r\n")), items);
});
test("a change on the laptop keeps skips and names from the phone", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
  fs.mkdirSync(path.join(dir, "Todo/Plan"), { recursive: true });
  fs.writeFileSync(path.join(dir, "Todo/Plan/2026-12-30.md"), note);
  const v = new Vault(dir);
  const was = await v.plan("2026-12-30");
  await v.setPlan("2026-12-30", was.map((i) => (i.text === "Ten questions" ? { ...i, done: true } : i)), was);
  assert.equal(fs.readFileSync(path.join(dir, "Todo/Plan/2026-12-30.md"), "utf8"), note.replace("**Then**", "**Then ✓**"));
  await assert.rejects(v.setPlan("2026-12-30", [{ text: "x", slot: "**" }], await v.plan("2026-12-30")), /can't be saved/);
});
