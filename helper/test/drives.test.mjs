import assert from "node:assert/strict";
import { test } from "node:test";
import { Drives, named } from "../src/drives.mjs";

const stick = { id: "USB\\A", model: "SanDisk Ultra USB Device", size: 64e9, volumes: [{ letter: "E:", label: "" }, { letter: "F:", label: "Lectures" }] }, disk = { id: "USB\\B", model: "Samsung  PSSD T7", size: 1e12, volumes: [{ letter: "G:", label: "" }] };
test("drives have names people know", () => {
  assert.deepEqual(named(stick), { id: "USB\\A", name: "Lectures", about: "E: F:, 64 GB" }); assert.deepEqual(named(disk), { id: "USB\\B", name: "Samsung PSSD T7", about: "G:, 1 TB" });
  assert.equal(named({ id: "x", model: "", size: 0, volumes: [{ letter: "H:", label: " " }] }).name, "Drive");
});
test("Windows is asked only when something came or went, and a drive in use stays", async () => {
  let look = "E1", asked = 0, answer = { out: false };
  const d = new Drives({ there: true, look: async () => look, run: async (id) => { if (id) return answer; asked++; return { drives: look.includes("G") ? [stick, disk] : [stick] }; } });
  await Promise.all([d.list(), d.list()]); await d.list(); assert.equal(asked, 1);
  look = "E1 G2"; assert.equal((await d.list()).length, 2); assert.equal(asked, 2);
  assert.equal(await d.eject("USB\\A"), "used"); assert.equal((await d.list()).length, 2);
  answer = { out: true }; look = "G2"; assert.equal(await d.eject("USB\\A"), "out");
  answer = { gone: true }; assert.equal(await d.eject("USB\\A"), "gone");
  assert.deepEqual(await new Drives({ there: false }).list(), []);
});
