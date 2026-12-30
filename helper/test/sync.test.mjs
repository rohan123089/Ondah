import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import CS from "../src/kula-sync/cardSync.cjs";
import clientLib from "../src/kula-sync/client.cjs";
import keysLib from "../src/kula-sync/keys.cjs";
import * as K from "../src/kula.mjs";
import { readCode, Sync } from "../src/sync.mjs";
import { Vault } from "../src/vault.mjs";

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
const put = (dir, rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
const get = (dir, rel) => { try { return fs.readFileSync(path.join(dir, rel), "utf8"); } catch { return null; } };
const rest = (ms) => new Promise((r) => setTimeout(r, ms));
const files = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".md")).sort();

/** An online copy on this machine, spoken to with Kula's own client. */
async function online() {
  const blobs = new Map(), o = { blobs, down: false, refuse: false };
  o.server = http.createServer(async (q, s) => {
    const body = []; for await (const c of q) body.push(c);
    if (o.down) return q.socket.destroy();
    if (o.refuse || q.headers.authorization !== "Bearer token") { s.writeHead(401); return s.end(); }
    if (q.url === "/ingest/status") return s.end("{}");
    const id = /^\/ingest\/blob\/([a-f0-9]+)$/.exec(q.url)?.[1];
    if (q.method === "PUT") { blobs.set(id, Buffer.concat(body)); return s.end("{}"); }
    if (!blobs.has(id)) { s.writeHead(404); return s.end(); }
    s.end(blobs.get(id));
  });
  await new Promise((r) => o.server.listen(0, "127.0.0.1", r));
  const master = keysLib.newMaster();
  o.code = ["kula-cloud-v1", keysLib.toRecovery(master), "https://copy.example", "token"].join("\n");
  o.client = () => clientLib.createClient({ url: `http://127.0.0.1:${o.server.address().port}`, token: "token" });
  o.other = (root) => { const state = CS.loadState("/none"); return { root, state, sync: () => CS.runCardSync({ root, client: o.client(), keys: keysLib.deriveAll(master), state }) }; };
  return o;
}
async function laptop(o, dir, kula = () => null) {
  process.env.ONDAH_HOME = temp();
  const locker = { seal: async (t) => Buffer.from(t).toString("base64"), open: async (t) => Buffer.from(t, "base64").toString() };
  const make = () => new Sync({ all: { notes: dir } }, { client: o.client, locker, kula }).load();
  return { s: await make(), make };
}

test("everything Ondah writes reaches the phone, and comes back changed", async () => {
  const o = await online(), dir = temp(), phone = o.other(temp()), v = new Vault(dir), today = K.isoDay();
  const { s } = await laptop(o, dir);
  try {
    await s.pair(o.code);
    await v.file({ text: "Remind me to call Sam", place: "To-do" });
    await v.file({ text: "A quote to keep", place: "Keep" });
    await v.file({ text: "https://example.com/story", place: "To read" });
    await v.file({ text: "Ask Claude to plan", place: "Claude" }, { ready: ["Claude"] });
    const [job] = await v.tasks(); await v.startTask(job.rel); await v.endTask(job.rel, { done: true, words: "The answer" });
    await v.pin({ words: "Clinic bag\nBadge" });
    await v.setPlan(today, [{ text: "Renal", slot: "first" }], []);
    await s.now(); await s.now(); await phone.sync();
    assert.deepEqual(files(phone.root), files(dir));
    for (const f of files(dir)) assert.equal(get(phone.root, f), get(dir, f), f);
    assert.ok(files(dir).some((f) => f.startsWith("Read/Claude/Results/")) && get(phone.root, `Todo/Plan/${today}.md`));
    // Ticked on the phone.
    const [pin] = await v.pins(today);
    put(phone.root, pin.rel, K.withTick(get(phone.root, pin.rel), "Badge", true));
    await phone.sync(); await s.now();
    assert.equal((await v.pins(today))[0].lines[0].done, true);
    assert.equal(s.shown.problem, undefined); assert.ok(s.shown.last);
  } finally { await s.stop(); o.server.close(); }
});
test("a to-do added on both at once stays on both, also while there is no internet", async () => {
  const o = await online(), dir = temp(), phone = o.other(temp()), v = new Vault(dir);
  put(dir, "Todo/To-do.md", "- [ ] Old\n");
  const { s } = await laptop(o, dir);
  try {
    await s.pair(o.code); await s.now(); await phone.sync();
    o.down = true;
    await v.file({ text: "Buy milk", place: "To-do" });
    put(phone.root, "Todo/To-do.md", "- [ ] Old\n- [ ] From the phone\n");
    await s.now(); assert.match(s.shown.problem, /No connection|problem just now/);
    o.down = false;
    await phone.sync(); await s.now(); await phone.sync(); await s.now();
    assert.deepEqual(get(dir, "Todo/To-do.md").trim().split("\n").sort(), ["- [ ] Buy milk", "- [ ] From the phone", "- [ ] Old"]);
    assert.equal(get(phone.root, "Todo/To-do.md"), get(dir, "Todo/To-do.md"));
    assert.equal(s.shown.problem, undefined);
  } finally { await s.stop(); o.server.close(); }
});
test("Kula and Ondah share the folder without undoing each other, and old deletions stay deleted", async () => {
  const o = await online(), dir = temp(), phone = o.other(temp()), kula = o.other(dir);
  for (let n = 0; n < 12; n++) put(dir, `Keep/${n}.md`, `card ${n}\n`);
  kula.state.root = dir; await kula.sync(); await phone.sync();
  // Kula is closed. The phone goes on.
  fs.unlinkSync(path.join(phone.root, "Keep/3.md")); put(phone.root, "Keep/4.md", "card 4, changed\n"); await phone.sync();
  const { s } = await laptop(o, dir, () => ({ state: JSON.parse(JSON.stringify(kula.state)), at: 1 }));
  try {
    await s.pair(o.code); await s.now(); await s.now();
    assert.equal(get(dir, "Keep/3.md"), null, "deleted on the phone while Kula was closed");
    assert.equal(get(dir, "Keep/4.md"), "card 4, changed\n");
    assert.ok(!files(dir).some((f) => f.includes("sync-conflicts")), "nothing was seen as a clash");
    assert.ok(files(dir).some((f) => f.includes("sync-deleted")), "a copy of the deleted one is kept");
    put(dir, "Keep/5.md", "card 5, laptop\n"); await s.now();
    // Kula opens again, and all three keep taking turns.
    for (let n = 0; n < 4; n++) { await Promise.all([kula.sync(), s.now()]); await phone.sync(); }
    const cards = (d) => files(d).filter((f) => f.startsWith("Keep/")).map((f) => [f, get(d, f)]);
    assert.deepEqual(cards(dir), cards(phone.root));
    assert.equal(cards(dir).length, 11);
    assert.equal(get(phone.root, "Keep/5.md"), "card 5, laptop\n");
    const quiet = await Promise.all([kula.sync(), phone.sync()]);
    assert.deepEqual(quiet.map((r) => [r.uploaded, r.downloaded, r.conflicts, r.removed]), [[0, 0, 0, 0], [0, 0, 0, 0]]);
  } finally { await s.stop(); o.server.close(); }
});
test("losing the connection in the middle of a round never loses or doubles a line", async () => {
  for (let fail = 1; fail < 24; fail++) {
    const o = await online(), dir = temp(), phone = o.other(temp()), v = new Vault(dir);
    put(dir, "Todo/To-do.md", "- [ ] Old\n");
    const { s } = await laptop(o, dir);
    try {
      await s.pair(o.code); await s.now(); await phone.sync();
      const real = s.client; let n = 0;
      s.client = () => { const c = real(); const cut = (f) => async (...a) => { if (++n >= fail) throw new Error("fetch failed"); return f(...a); }; return { getBlobOrNull: cut(c.getBlobOrNull), putBlob: cut(c.putBlob) }; };
      put(phone.root, "Todo/To-do.md", "- [ ] Old\n- [ ] Phone\n"); await phone.sync();
      await v.file({ text: "Laptop thing", place: "To-do" }); await s.now();
      s.client = real;
      put(phone.root, "Todo/To-do.md", get(phone.root, "Todo/To-do.md").replace("Phone\n", "Phone\n- [ ] Phone again\n")); await phone.sync();
      for (let k = 0; k < 3; k++) { await s.now(); await phone.sync(); }
      assert.deepEqual(get(dir, "Todo/To-do.md").trim().split("\n").sort(), ["- [ ] Laptop thing", "- [ ] Old", "- [ ] Phone", "- [ ] Phone again"], `cut at ${fail}`);
      assert.equal(get(phone.root, "Todo/To-do.md"), get(dir, "Todo/To-do.md"));
    } finally { await s.stop(); o.server.close(); }
  }
});
test("saving while the phone's change arrives loses neither", async () => {
  const o = await online(), dir = temp(), phone = o.other(temp()), v = new Vault(dir);
  put(dir, "Todo/To-do.md", "- [ ] Start\n");
  const { s } = await laptop(o, dir);
  try {
    await s.pair(o.code); await s.now(); await phone.sync();
    for (let n = 0; n < 15; n++) {
      put(phone.root, "Todo/To-do.md", `${get(phone.root, "Todo/To-do.md")}- [ ] Phone ${n}\n`); await phone.sync();
      await Promise.all([s.now(), v.file({ text: `Laptop thing ${n}`, place: "To-do" }), v.file({ text: `Second thing ${n}`, place: "To-do" })]);
      await s.now(); await phone.sync();
    }
    await s.now(); await phone.sync();
    const all = get(dir, "Todo/To-do.md");
    for (let n = 0; n < 15; n++) for (const w of [`Phone ${n}`, `Laptop thing ${n}`, `Second thing ${n}`]) assert.equal(all.split("\n").filter((l) => l === `- [ ] ${w}`).length, 1, w);
    assert.equal(get(phone.root, "Todo/To-do.md"), all);
  } finally { await s.stop(); o.server.close(); }
});
test("it syncs by itself after a change, goes on after a restart, and never takes a missing folder for a deletion", async () => {
  const o = await online(), dir = temp(), phone = o.other(temp());
  for (let n = 0; n < 12; n++) put(dir, `Keep/${n}.md`, `card ${n}\n`);
  const { s, make } = await laptop(o, dir);
  let again;
  try {
    await s.pair(o.code); await s.now(); await s.stop();
    again = await make(); await rest(1200);
    put(dir, "Keep/new.md", "typed now\n"); await rest(1500);
    await phone.sync(); assert.equal(get(phone.root, "Keep/new.md"), "typed now\n");
    fs.renameSync(dir, `${dir}-gone`); await again.now();
    assert.match(again.shown.problem, /Stopping/);
    fs.mkdirSync(path.join(dir, "Keep"), { recursive: true }); await again.now(); assert.match(again.shown.problem, /cards are missing/);
    fs.rmSync(dir, { recursive: true }); fs.renameSync(`${dir}-gone`, dir); await again.now();
    await phone.sync(); assert.equal(files(phone.root).length, 13);
    o.refuse = true; await again.now(); assert.match(again.shown.problem, /Connect again/);
    await again.unpair(); assert.equal(again.shown.on, false); assert.equal(files(dir).length, 13);
  } finally { await again?.stop(); o.server.close(); }
});
test("a wrong code or another folder is said, not kept", async () => {
  const o = await online(), dir = temp();
  const { s } = await laptop(o, dir, () => ({ state: { root: "/somewhere/else" }, at: 5 }));
  try {
    await assert.rejects(s.pair("hello"), /isn't a Kula code/);
    await assert.rejects(s.pair("kula-live-v1\nx"), /no online copy/);
    await assert.rejects(s.pair(o.code.replace("https:", "http:")), /isn't secure/);
    await assert.rejects(s.pair(o.code.replace("KULA-", "KULA-A")), /doesn't read right/);
    await assert.rejects(s.pair(o.code), /another folder: \/somewhere\/else/);
    assert.deepEqual(s.shown, { on: false, last: 5, elsewhere: "/somewhere/else" });
    assert.equal(readCode(`${o.code}\n~~~\nkula-live-v1\nmore`).token, "token");
    s.kula = () => null; o.refuse = true; await assert.rejects(s.pair(o.code), /didn't accept/);
  } finally { await s.stop(); o.server.close(); }
});
