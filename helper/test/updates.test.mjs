import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { newer, Updates } from "../src/updates.mjs";

const b = (t) => Buffer.from(t).toString("base64");
const GOOD = { "setup.ps1": b("new"), "install.ps1": b("i"), "dist/helper/helper.mjs": b("h"), "theme/shared/_colors.scss": b("c"), VERSION: b("0.14.0\n") };
function world({ files = GOOD, needs = { node: "20.0.0" }, version = "v0.14.0", closed = false, login = "secret", spoil = false, digest } = {}) {
  const pack = gzipSync(JSON.stringify({ needs, files })), asked = [], started = [], dir = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
  const sum = digest ?? `sha256:${crypto.createHash("sha256").update(pack).digest("hex")}`;
  const get = async (url, { headers }) => {
    asked.push([url, headers.authorization ?? ""]);
    if (closed && headers.authorization !== "Bearer secret") return new Response("{}", { status: 404 });
    if (url.endsWith("/releases/latest")) return Response.json({ tag_name: version, body: "- New things", assets: [{ id: 7, name: "ondah.pack", size: pack.length, digest: sum }, { id: 8, name: "Ondah-Setup.exe" }] });
    return new Response(spoil ? Buffer.concat([pack, Buffer.from("x")]) : pack);
  };
  return { u: new Updates({ here: "0.13.0", at: "C:\\Ondah", get, login: async () => login, start: (...a) => started.push(a), dir }), asked, started, dir };
}

test("versions compare as numbers", () => { assert.ok(newer("0.13.0", "0.9.9") > 0 && newer("0.9.0", "0.13.0") < 0 && newer("1.0.0", "1.0.0") === 0); });
test("it looks, gets, checks and hands over to Setup's script", async () => {
  const w = world();
  assert.deepEqual((await w.u.check()).ready, { version: "0.14.0", words: "- New things" });
  assert.equal((await w.u.apply()).busy, "placing");
  assert.deepEqual(w.started, [[path.join(w.dir, "update", "setup.ps1"), "C:\\Ondah"]]);
  assert.equal(fs.readFileSync(path.join(w.dir, "update/theme/shared/_colors.scss"), "utf8"), "c");
  assert.ok(w.asked.every(([url, who]) => url.startsWith("https://api.github.com/repos/rohan123089/Ondah/") && !who), "no login unless it is needed");
  await assert.rejects(w.u.apply(), /already updating/);
});
test("while the code is private, git's own login is used, and only then", async () => {
  const w = world({ closed: true }); assert.ok((await w.u.check()).ready); assert.deepEqual(w.asked.map((a) => a[1]), ["", "Bearer secret"]);
  await assert.rejects(world({ closed: true, login: "" }).u.check(), /Sign in to GitHub/); await assert.rejects(world({ closed: true, login: "old" }).u.check(), /Sign in to GitHub/);
});
test("nothing is put on when something isn't right", async () => {
  for (const [o, why] of [[{ version: "v0.13.0" }, /already the newest/], [{ spoil: true }, /damaged/], [{ digest: null }, /damaged|only be put on/], [{ digest: "" }, /only be put on/], [{ needs: { node: "99.0.0" } }, /whole Setup/],
    [{ files: { ...GOOD, "../evil.ps1": b("x") } }, /isn't an Ondah/], [{ files: { ...GOOD, "dist/../../evil": b("x") } }, /isn't an Ondah/], [{ files: { ...GOOD, "node.exe": b("x") } }, /isn't an Ondah/], [{ files: { VERSION: b("1") } }, /isn't an Ondah/]]) {
    if (o.digest === null) continue;
    const w = world(o); await assert.rejects(w.u.apply(), why); assert.equal(w.started.length, 0); assert.equal((await w.u.shown()).busy, "");
  }
  const by = world(); by.u.at = ""; await assert.rejects(by.u.apply(), /wasn't put on with Setup/);
});
