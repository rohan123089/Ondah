import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { isPage, read, reading, readList, savedNote, tickRead } from "../src/article.mjs";
import { getPage, own } from "../src/fetch-page.mjs";
import { almost, boost, initials, learned, oneSlip, sum, usual } from "../../screens/find-smart.js";

// The phone's own tests: ArticleTest.kt, ReadListTest.kt, QuickCalcTest.kt, SuggestTest.kt.
const url = "https://www.smallpaper.org/2026/03/14/why-the-river-turned-green";
const long = "The river was green again on Saturday, and nobody on the bridge seemed surprised by it at all. ".repeat(8).trim();
const page = (inside, head = "") => `<html><head><title>Small Paper</title><meta property="og:title" content="Why the river turned green"><meta name="author" content="By A. Writer">${head}
<script>var p = "<p>not this one, it is only code</p>";</script></head><body><nav><ul><li><a href="/">Home</a></li></ul></nav><header><p><a href="/x">Subscribe to the paper today and save</a></p></header>
<article><ul><li><a href="#">Share</a></li></ul>${inside}</article><footer><p>All rights reserved by the paper.</p></footer></body></html>`;
const full = page(`<p>${long}</p><aside><p>Sign up for our newsletter, it is good.</p></aside><h2>The dye</h2><p>It&rsquo;s <b>orange</b> at first &amp; then turns.</p><article class="card"><p><a href="/other">Another story you might like to read next</a></p></article><ul><li>One thing</li><li>Two things</li></ul><p>Advertisement</p><p>${long}</p><p>That was the end of it.</p><h2>More from us</h2>`);

test("the writing stays and nothing else", () => {
  const a = read(full, url);
  assert.deepEqual([a.title, a.byline, a.site, a.readable, a.locked], ["Why the river turned green", "A. Writer", "smallpaper.org", true, false]);
  assert.equal(a.markdown, `${long}\n\n## The dye\n\nIt’s orange at first & then turns.\n\n- One thing\n- Two things\n\nThat was the end of it.`);
});
test("a subscribers' page keeps only its opening", () => {
  const a = read(page(Array.from({ length: 9 }, (_, i) => `<p>This is paragraph number ${i + 1} of a story for subscribers.</p>`).join(""), "<script type=\"application/ld+json\">{\"isAccessibleForFree\": false}</script>"), url);
  assert.ok(a.locked && a.markdown.includes("number 3") && !a.markdown.includes("number 4")); assert.match(reading(savedNote(url, a, new Date())[1]).about, /subscribers/);
});
test("pages with nothing to read say so, and broken ones don't hang", () => {
  assert.ok(!read("", url).readable && !read("<html><body><div id=root></div><script>x</script></body></html>", url).readable); assert.ok(!isPage("https://www.instagram.com/reel/abc/") && !isPage("https://youtu.be/x") && isPage(url));
  const from = Date.now(); read("<p>".repeat(20_000) + "<article>".repeat(5_000) + "<script>".repeat(5_000), url); assert.ok(Date.now() - from < 2000);
});
test("a kept page reads back, whichever app wrote it", () => {
  const [rel, note] = savedNote(url, { title: "Green: a river", site: "smallpaper.org", byline: "A. Writer", markdown: long, locked: false }, new Date(2026, 2, 14, 9, 5));
  assert.equal(rel, "Saved/2026-03-14-0905-ondah-green-a-river.md"); assert.deepEqual(reading(note), { title: "Green: a river", body: long, about: "A. Writer, smallpaper.org, 1 min" });
  assert.deepEqual(reading(`---\ntype: saved-page\nurl: ${url}\ntitle: River\nsite: www.smallpaper.org\n---\n\nRiver\n\n# River\n\nIt was green.\n`), { title: "River", body: "It was green.", about: "smallpaper.org, 1 min" });
});
test("the list, and one line ticked", () => {
  const note = "# Mine\r\n- [ ] [Dal](https://x.org/p) #recipe ➕ 2026-12-01\r\n- [ ] [[Read/Files/notes.pdf|notes.pdf]] ➕ 2026-12-02\r\n- [x] old\r\n* [ ] the paper https://x.org/q\r\n- [ ] Robbins ch. 12\r\n- [ ] https://youtu.be/abcdefg\r\n";
  assert.deepEqual(readList(note).map((r) => [r.title, r.url, r.file, r.page]), [["Dal", "https://x.org/p", "", true], ["notes.pdf", "", "Read/Files/notes.pdf", false], ["the paper", "https://x.org/q", "", true], ["Robbins ch. 12", "", "", false], ["youtu.be/abcdefg", "https://youtu.be/abcdefg", "", false]]);
  const raw = readList(note)[0].raw, done = tickRead(note, raw, true); assert.equal(done, note.replace("- [ ] [Dal]", "- [x] [Dal]")); assert.equal(tickRead(done, raw, false), note); assert.equal(tickRead(note, "- [ ] gone", true), null);
});
test("only pages out on the web are fetched", async () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.169.254", "0.0.0.0", "100.70.1.1", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1"]) assert.ok(own(ip), ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700::1"]) assert.ok(!own(ip), ip);
  for (const bad of ["https://127.0.0.1/", "https://[::1]/", "https://localhost/", "file:///etc/passwd", "https://1.1.1.1:8443/", "https://me:pw@1.1.1.1/"]) assert.equal(await getPage(bad, { get: () => { throw new Error(`asked ${bad}`); } }), null, bad);
  const asked = [], get = async (u) => { asked.push(u); return u.endsWith("/short") ? new Response(null, { status: 302, headers: { location: "https://127.0.0.1/secret" } }) : new Response("x", { headers: { "content-type": "text/html" } }); };
  assert.equal(await getPage("https://1.1.1.1/short", { get }), null); assert.deepEqual(asked, ["https://1.1.1.1/short"], "a page can't send it inside either");
  const loop = async () => new Response(null, { status: 302, headers: { location: "/again" } }); assert.equal(await getPage("https://1.1.1.1/", { get: loop }), null);
  const latin = async () => new Response(Buffer.from([0xe9]), { headers: { "content-type": "text/html; charset=iso-8859-1" } }); assert.equal((await getPage("https://1.1.1.1/", { get: latin })).text, "é"); assert.equal(await getPage("https://1.1.1.1/", { get: async () => new Response("%PDF", { headers: { "content-type": "application/pdf" } }) }), null);
});
test("sums, but not dates or numbers to call", () => {
  for (const [q, a] of [["12 + 30", "42"], ["2 + 3 * 4", "14"], ["(2 + 3) × 4", "20"], ["5 ÷ 2", "2.5"], ["15% of 84", "12.6"], ["-6 + 10", "4"], ["70*1.5", "105"], ["0.1+0.2", "0.3"]]) assert.equal(sum(q), a, q);
  for (const q of ["", "42", "2026-12-23", "2026-12", "2020-2025", "555-123-4567", "+1-415-555-0100", "555-0199", "10 / 0", "hello + world", "(2 + 3", `${"(".repeat(30)}1${")".repeat(30)}`, `${"1+".repeat(50)}1`]) assert.equal(sum(q), null, q);
});
test("one slip still finds, first letters too", () => {
  for (const q of ["calender", "calednar", "clendar", "callendar"]) assert.ok(almost("Google Calendar", q), q);
  assert.ok(almost("WhatsApp", "whatsup") && !almost("Google Calendar", "xyzzy") && !almost("Calculator", "cat") && oneSlip("spotfy", "spotify")); assert.ok(initials("Google Calendar", "gc") && !initials("Anki", "a") && !initials("Google Calendar", "cg"));
});
test("what you pick comes first, and old habits fade", () => {
  const day = 86_400_000, now = 400 * day, rows = [{ key: "Apps|Calculator" }, { key: "Sites|Calendar" }]; let m = {};
  m = learned(m, "Sites|Calendar", "cal", now); assert.equal(usual(rows, m, "cal", now)[0].key, "Apps|Calculator", "once is not a habit");
  m = learned(m, "Sites|Calendar", "cal", now); assert.equal(usual(rows, m, "ca", now)[0].key, "Sites|Calendar"); assert.equal(usual(rows, m, "x", now)[0].key, "Apps|Calculator"); assert.equal(usual(rows, m, "cal", now + 60 * day)[0].key, "Apps|Calculator");
  assert.ok(boost(m, "Sites|Calendar", "", now + 90 * day) < boost(m, "Sites|Calendar", "", now)); assert.equal(boost(m, "x", "cal"), 0);
  for (let i = 0; i < 400; i++) m = learned(m, `k${i}`, "z", now + i); assert.equal(Object.keys(m).length, 300);
});
test("through the helper: open, keep, say why not, tick", async () => {
  process.env.ONDAH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
  const { Settings } = await import("../src/settings.mjs"), { serve } = await import("../src/server.mjs"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
  fs.mkdirSync(path.join(dir, "Read")); fs.mkdirSync(path.join(dir, "Keep")); const list = path.join(dir, "Read/To read.md");
  fs.writeFileSync(list, `- [ ] [River](${url}?utm_source=x) ➕ 2026-12-01\n- [ ] [Clip](https://youtu.be/abcdefg)\n- [ ] [Closed](https://closed.org/a)\n- [ ] [Thin](https://thin.org/a)\n`);
  const settings = await new Settings().load(); await settings.change({ notes: dir }); let asked = 0;
  const server = serve(settings, { page: async (u) => { asked++; return u.includes("closed") ? null : { url: u, text: u.includes("thin") ? "<p>Hi.</p>" : full }; } }); await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const ask = async (method, at, body) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${at}`, { method, headers: { "x-ondah-key": settings.all.key }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  try {
    const { items } = await ask("GET", "/read"); assert.deepEqual(items.map((r) => r.title), ["Thin", "Closed", "Clip", "River"]);
    const open = (r) => ask("POST", "/read", { do: "open", url: r.url }), river = items[3];
    const a = await open(river); assert.equal(a.title, "Why the river turned green"); assert.equal((await open(river)).body, a.body); assert.equal(asked, 1, "the kept page is used"); assert.equal(fs.readdirSync(path.join(dir, "Saved")).length, 1);
    assert.match((await open(items[2])).why, /video or a post/); assert.match((await open(items[1])).why, /didn't give the page/); assert.match((await open(items[0])).why, /too little text/); assert.equal((await ask("POST", "/read", { do: "open", url: "https://evil.com" })).status, 404, "only what is on your list");
    await ask("POST", "/read", { do: "done", raw: river.raw }); assert.match(fs.readFileSync(list, "utf8"), /^- \[x] \[River]/); await ask("POST", "/read", { do: "undone", raw: river.raw }); assert.match(fs.readFileSync(list, "utf8"), /^- \[ ] \[River]/);
    assert.equal((await ask("GET", `/find?q=${encodeURIComponent("call mum tomorrow at 5pm")}`)).todo.when, "tomorrow at 5:00 PM"); assert.equal((await ask("GET", "/find?q=renal%20physiology")).todo, null);
  } finally { server.close(); }
});
