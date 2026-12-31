import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Apps } from "../src/apps.mjs";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-")), kept = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
const get = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const space = (view, more = "") => `---\r\ntype: space\r\nview: ${view}\r\n${more}---\r\nWords\r\n`;
put("School/Study Dashboard/space.md", space("dashboard.html")); put("School/Study Dashboard/dashboard.html", "<!doctype html><html><head><title>Understory - today</title></head><body>hi</body></html>");
put("School/Study Dashboard/state.json", '{"lectures":{"L1":{"watched":true}},"keep":1}'); put("School/Study Dashboard/app.js", "1"); put("School/lecture.pdf", "x"); put("School/run.exe", "x"); put("secret.md", "no");
put("Map/space.md", space("index.html", "needs: practice-index\n")); put("Map/index.html", "<title>Practice Map</title>"); put("Trip/space.md", space("go.html", "name: Trips\n")); put("Trip/go.html", "x");
put("Old/space.md", space("gone.html")); put("_backups/a/space.md", space("a.html")); put("_backups/a/a.html", "x"); put("Bad/space.md", space("../secret.md"));

const opened = [], shown = [];
const apps = new Apps({ key: "k", notes: () => root, open: async (f) => opened.push(path.relative(root, f).split(path.sep).join("/")), show: async (u) => shown.push(u), dir: kept, now: () => new Date(2027, 0, 5, 10) });
const port = await apps.listen(0);
test.after(() => apps.close());
const ask = (host, method, at, body, headers = {}) => new Promise((ok, no) => { const r = http.request({ host: "127.0.0.1", port, method, path: at, headers: { host, ...(method === "POST" ? { origin: `http://${host}` } : {}), ...headers } }, (a) => { let t = ""; a.on("data", (d) => { t += d; }); a.on("end", () => ok({ status: a.statusCode, text: t, json: () => JSON.parse(t) })); }); r.on("error", no); r.end(body && JSON.stringify(body)); });

test("apps are found by their space.md, with the names people know", async () => {
  assert.deepEqual((await apps.shown()).map((a) => [a.name, a.rel, a.inKula]), [["Practice Map", "Map", true], ["Trips", "Trip", false], ["Understory", "School/Study Dashboard", false]]);
  assert.equal((await apps.forStudy("")).name, "Understory"); assert.equal((await apps.forStudy("Trip")).name, "Trips"); assert.equal(await apps.forStudy("none"), null); assert.equal(await apps.forStudy("Deleted"), null);
  await assert.rejects(apps.start("Map"), /open it there/); await assert.rejects(apps.start("Nope"), /no longer there/);
});
test("each has its own address, and nobody else gets in", async () => {
  await apps.start("School/Study Dashboard"); await apps.start("Trip");
  const [a, b] = shown.map((u) => new URL(u)); assert.notEqual(a.host, b.host); assert.equal(a.pathname, "/dashboard.html");
  const page = await ask(a.host, "GET", "/dashboard.html"); assert.match(page.text, /<head><script data-kula-bridge/); assert.equal((await ask(a.host, "GET", "/app.js")).text, "1");
  for (const host of [`127.0.0.1:${port}`, `evil.com:${port}`, `${"0".repeat(32)}.localhost:${port}`]) assert.equal((await ask(host, "GET", "/dashboard.html")).status, 404, host);
  assert.equal((await ask(a.host, "POST", "/api/set", { unit: "L1", field: "x", value: 1 }, { origin: "https://evil.com" })).status, 403); assert.equal((await ask(a.host, "POST", "/__ondah/read", { rel: "state.json" }, { origin: `http://${b.host}` })).status, 403);
  assert.equal((await ask(a.host, "GET", "/api/state", null, { "sec-fetch-site": "cross-site" })).status, 403);
  for (const at of ["/../../secret.md", "/%2e%2e/%2e%2e/secret.md", "/..%5c..%5csecret.md"]) assert.notEqual((await ask(a.host, "GET", at)).status, 200, at);
  for (const rel of ["../../secret.md", "/etc/passwd", "C:\\x", "", "a//b"]) assert.notEqual((await ask(a.host, "POST", "/__ondah/write", { rel, text: "x" })).status, 200, rel);
  fs.symlinkSync(root, path.join(root, "School/Study Dashboard/out")); assert.equal((await ask(a.host, "POST", "/__ondah/read", { rel: "out/secret.md" })).status, 403);
  assert.equal(get("secret.md"), "no");
});
test("ticks are kept, also many at once, and the day's first version stays", async () => {
  const host = new URL(shown[0]).host;
  await Promise.all(Array.from({ length: 20 }, (_, i) => ask(host, "POST", "/api/set", { unit: `U${i}`, field: "watched", value: true })));
  await ask(host, "POST", "/api/set", { unit: "L1", field: "noted", value: true }); await ask(host, "POST", "/api/log", { at: "2027-01-05T10:00", text: "did it" });
  const s = JSON.parse(get("School/Study Dashboard/state.json")); assert.equal(Object.keys(s.lectures).length, 21); assert.deepEqual(s.lectures.L1, { watched: true, noted: true }); assert.equal(s.keep, 1); assert.equal(s.log.length, 1); assert.equal(s.updated, "2027-01-05");
  assert.equal((await ask(host, "GET", "/api/state")).json().state.log[0].text, "did it");
  assert.equal((await ask(host, "POST", "/api/set", { unit: "__proto__", field: "x", value: 1 })).status, 400);
  const old = fs.readdirSync(kept, { recursive: true }).map(String).filter((f) => f.endsWith("state.json")); assert.equal(old.length, 1); assert.match(fs.readFileSync(path.join(kept, old[0]), "utf8"), /^\{"lectures":\{"L1":\{"watched":true\}\},"keep":1\}$/);
  put("School/Study Dashboard/state.json", "{broken"); assert.equal((await ask(host, "POST", "/api/set", { unit: "L1", field: "x", value: 1 })).status, 409); assert.equal(get("School/Study Dashboard/state.json"), "{broken");
});
test("it opens its own files and ones named from the top of the notes, but no programs", async () => {
  const host = new URL(shown[0]).host;
  assert.equal((await ask(host, "POST", "/api/open", { rel: "School/lecture.pdf" })).status, 200); assert.deepEqual(opened, ["School/lecture.pdf"]);
  assert.equal((await ask(host, "POST", "/api/open", { rel: "School/run.exe" })).status, 400); assert.equal((await ask(host, "POST", "/api/open", { rel: "../x.pdf" })).status, 404); assert.equal((await ask(host, "GET", "/api/files")).json().scannedAt, null);
  assert.ok((await ask(host, "POST", "/__ondah/list", {})).json().entries.some((e) => e.name === "app.js"));
});
