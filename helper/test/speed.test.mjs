import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Speed, untouchable } from "../src/speed.mjs";
import { idleApps, isBrowser } from "../../screens/speed.js";

const A = "c:\\apps\\a.exe", B = "c:\\apps\\b.exe", C = "c:\\apps\\c.exe", min = 60_000;
const app = (name, p, id = name) => ({ name, windows: [{ id, appName: name, process: { id: 7, path: p } }], item: {} });
test("only apps you left long enough, and never one that is working", () => {
  const used = new Map(), apps = [app("A", A), app("B", B), app("Google Chrome", "C:\\x\\chrome.exe"), app("C", C)], o = { used, focused: "B", after: 30, alone: [], players: [], ins: [] };
  assert.deepEqual(idleApps(apps, o, 0), [], "nothing is known yet, so nothing is slowed"); assert.deepEqual(idleApps(apps, o, 29 * min), []); assert.deepEqual(idleApps(apps, o, 31 * min), [A, C]);
  assert.deepEqual(idleApps(apps, { ...o, alone: [{ path: A }] }, 32 * min), [C]); assert.deepEqual(idleApps(apps, { ...o, after: 0 }, 32 * min), []);
  assert.deepEqual(idleApps(apps, { ...o, players: [{ umid: "x", owner: { name: "A" }, playing: true }] }, 33 * min), [C]); assert.deepEqual(idleApps(apps, o, 40 * min), [C], "it has to be idle again from then");
  assert.deepEqual(idleApps([app("C", C)], { ...o, ins: [{ sessions: [{ name: "c.exe", appId: "", processId: 1 }] }] }, 90 * min), [], "listening through the microphone"); assert.ok(isBrowser("C:\\x\\msedge.exe") && !isBrowser("c:\\chrome\\x.exe"));
});
test("Windows, Seelen and Ondah are never touched", () => {
  for (const p of ["C:\\Windows\\explorer.exe", "c:\\windows\\system32\\notepad.exe", "C:\\x\\seelen-ui.exe", "c:\\x\\msedgewebview2.exe", "c:\\x\\..\\windows\\a.exe", "notepad", "", "\\\\server\\a.exe", "c:\\ondah\\node.exe"]) assert.ok(untouchable(p, "C:\\Windows", "C:\\Ondah\\node.exe"), p);
  assert.ok(!untouchable(A, "C:\\Windows", "x"));
});
function world({ slowAfter = 30, leaveAlone = [], dir = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-")) } = {}) {
  const did = [], settings = { all: { slowAfter, leaveAlone }, async change(w) { if ("slowAfter" in w) this.all.slowAfter = w.slowAfter; if (w.alone) this.all.leaveAlone = w.alone; } };
  let at = 0; return { dir, did, settings, tick: (t) => { at = t; }, s: new Speed(settings, { there: true, dir, now: () => at, run: async (x) => { did.push(x); return { done: x.end }; } }) };
}
test("slowed, sped up again, and only when something changes", async () => {
  const w = world({ leaveAlone: [{ path: C, name: "C" }] });
  await w.s.idle([A.toUpperCase(), B, C, "c:\\windows\\x.exe"]); await w.s.idle([A, B]); await w.s.idle([B]); await w.s.idle([B]);
  assert.deepEqual(w.did, [{ slow: [A, B], wake: [], end: [] }, { slow: [], wake: [A], end: [] }]); assert.deepEqual(w.s.shown.slowed, [B]);
  await w.s.change({ alone: [{ path: B, name: "B" }] }); assert.deepEqual(w.did.at(-1).wake, [B], "leaving one alone counts at once"); await w.s.idle([A]); await w.s.change({ after: 0 }); assert.deepEqual(w.did.at(-1).wake, [A]); await w.s.idle([A]); assert.deepEqual(w.s.shown.slowed, []);
});
test("after a crash nothing stays slow", async () => {
  const w = world(); await w.s.idle([A]); const again = world({ dir: w.dir }); await again.s.load(); assert.deepEqual(again.did, [{ slow: [], wake: [A], end: [] }]); const third = world({ dir: w.dir }); await third.s.load(); assert.deepEqual(third.did, []);
});
test("quitting completely has the same limits", async () => {
  const w = world({ leaveAlone: [{ path: C, name: "C" }] }); assert.deepEqual(await w.s.end(A), { ended: true }); await assert.rejects(w.s.end(C), /leave that app alone/); await assert.rejects(async () => w.s.end("c:\\windows\\explorer.exe"), /belongs to Windows/);
});
