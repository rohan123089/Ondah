import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { close, homeFolders, Library, openLibrary, places } from "../src/library.mjs";
import { office, Reader, readFile, wants } from "../src/reader.mjs";

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
/** A small zip, as Word would make it. */
function zip(files) {
  const parts = [], list = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), data = deflateRawSync(Buffer.from(text)), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(text.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(Buffer.byteLength(text), 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); list.push(c, n); at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(list), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, e]);
}
/** One page for each text. An empty one is a scan. */
function pdf(texts) {
  const objs = ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Count ${texts.length}/Kids[${texts.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}]>>`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  texts.forEach((t, i) => { const s = `BT /F1 12 Tf 40 700 Td (${t}) Tj ET`; objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`, `<</Length ${s.length}>>stream\n${s}\nendstream`); });
  let out = "%PDF-1.4\n"; const at = objs.map((o, i) => { const a = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return a; }), x = out.length;
  return Buffer.from(`${out}xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
}
async function world(files) {
  const dir = temp(), db = path.join(temp(), "files.db"); process.env.SHARED_OCR_ROOT = temp();
  for (const [name, data] of Object.entries(files)) { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); }
  const w = await openLibrary(db, { write: true }), hub = { at: null }, r = new Reader(w, { battery: async () => false, find: async () => hub.at, pace: 0 }), go = async (only) => { await r.walk([dir], only); await r.read(); await r.scans(); };
  await go(); return { dir, r, w, go, hub, lib: new Library({ file: db }) };
}
const names = async (l, q, n) => (await l.names(q, n)).files.map((f) => f.name), inside = async (l, q) => (await l.inside(q)).inside.map((f) => f.name);

test("a space parts words, and the same spacing comes first", async () => {
  const w = await world({ "Projects/FileExtensions.txt": "x", "Projects/file-extensions.md": "x", "Projects/file extensions/list.txt": "x", "Neuro/Week 3 slides.pptx": "x", "Projects/my_extensions.js": "x", "node_modules/file extensions.js": "x", "Projects/extension notes on a file.txt": "x" });
  const all = await names(w.lib, "file extensions"); assert.equal(all[0], "file extensions", "the same words first"); assert.ok(all.includes("file-extensions.md")); assert.ok(!all.includes("FileExtensions.txt"), "written together is something else");
  assert.deepEqual(await names(w.lib, "fileextensions"), ["FileExtensions.txt"]); assert.deepEqual(await names(w.lib, "my ext"), ["my_extensions.js"]); assert.deepEqual(await names(w.lib, "myextensions"), ["my_extensions.js"], "when nothing else fits");
  assert.ok((await names(w.lib, "slide")).length === 1); assert.deepEqual(await names(w.lib, "slide "), [], "a finished word"); assert.ok((await names(w.lib, "extensions file")).includes("file-extensions.md"), "in any order");
  assert.deepEqual(await names(w.lib, "neuro slides"), ["Week 3 slides.pptx"], "a word may be in the folder"); assert.ok(!all.includes("file extensions.js"), "not in node_modules");
  assert.ok((await names(w.lib, "file extentions")).includes("file-extensions.md"), "one letter wrong"); assert.deepEqual(await names(w.lib, "100%"), []); assert.deepEqual(await names(w.lib, "x"), []);
});
test("Word, PowerPoint, Excel, web pages and PDFs, with the page", async () => {
  assert.deepEqual(office(zip({ "word/document.xml": "<w:p><w:t>Renal &amp; cardiac</w:t></w:p><w:p><w:t>Two</w:t></w:p>" }), "docx"), ["Renal & cardiac\nTwo\n"]);
  assert.deepEqual(office(zip({ "ppt/slides/slide2.xml": "<a:t>Second</a:t></a:p>", "ppt/slides/slide1.xml": "<a:t>First</a:t></a:p>", "ppt/notesSlides/notesSlide2.xml": "<a:t>Said</a:t></a:p>" }), "pptx").map((s) => s.trim().replace(/\n+/g, " ")), ["First", "Second Said"]);
  assert.deepEqual(office(zip({ "xl/sharedStrings.xml": "<si><t>Name</t></si><si><t>Dose</t></si>", "xl/worksheets/sheet1.xml": '<row r="1"><c t="s"><v>1</v></c><c><v>25</v></c></row>' }), "xlsx"), ["Dose 25"]);
  assert.deepEqual(office(Buffer.from("not a zip"), "docx"), [""]);
  const w = await world({ "a.pdf": pdf(["The nephrotic syndrome causes heavy protein loss", "Second page about minimal change disease in children"]), "b.docx": zip({ "word/document.xml": "<w:p><w:t>Loop diuretics and hypokalemia</w:t></w:p>" }), "c.html": "<script>var hidden</script><p>Edema lecture</p>", "d.md": "---\nprivacy: local\n---\nsecret words" });
  const [hit] = (await w.lib.inside("minimal change")).inside; assert.equal(hit.name, "a.pdf"); assert.equal(hit.page, 2); assert.match(hit.line, /\u0001minimal change\u0002|\u0001minimal\u0002 \u0001change\u0002/);
  assert.deepEqual(await inside(w.lib, "hypokalemia diuretics"), ["b.docx"]); assert.deepEqual(await inside(w.lib, "edem"), ["c.html"], "while still typing"); assert.deepEqual(await inside(w.lib, "hidden"), []); assert.deepEqual(await inside(w.lib, "secret"), []);
  assert.deepEqual(await inside(w.lib, "nefrotic"), ["a.pdf"], "misspelled"); await inside(w.lib, 'loop" OR *'); assert.deepEqual(await inside(w.lib, "minimalchange"), ["a.pdf"], "two words as one");
});
test("scans: read by Organizer, found here, and small mistakes of the scan don't matter", async () => {
  const scan = pdf(["", "This page has its own letters already, more than enough"]), w = await world({ "scan.pdf": scan, "Pictures/Camera Roll/dog.jpg": Buffer.alloc(20_000, 1), "Pictures/Screenshots/s.png": Buffer.alloc(20_000, 2) });
  assert.deepEqual(w.w.prepare("SELECT name FROM files WHERE state = 2 ORDER BY name").all().map((r) => r.name), ["s.png", "scan.pdf"], "photos aren't scans");
  assert.deepEqual(await inside(w.lib, "own letters"), ["scan.pdf"]); assert.deepEqual(await inside(w.lib, "invoice"), []);
  const asked = [], s = http.createServer((q, r) => { let t = ""; q.on("data", (d) => { t += d; }); q.on("end", () => { asked.push(JSON.parse(t)); r.end("{}"); }); }); await new Promise((r) => s.listen(0, "127.0.0.1", r)); w.hub.at = `http://127.0.0.1:${s.address().port}`;
  await w.go(); assert.deepEqual(asked.map((a) => [a.from, a.paths.length]), [["ondah", 2]]); await w.go(); assert.equal(asked.length, 1, "asked once"); s.close();
  const sha = crypto.createHash("sha256").update(scan).digest("hex"), at = path.join(process.env.SHARED_OCR_ROOT, "v1", sha.slice(0, 2)); fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, `${sha}.json`), JSON.stringify({ v: 1, sha256: sha, kind: "pdf", pages: { 1: { text: "INV0ICE\n\nAmount due for the moming clinic", engine: "tesseract.js@7" }, 2: { text: "wrong", engine: "x" } } }));
  await w.go(); const [hit] = (await w.lib.inside("amount due")).inside; assert.equal(hit.scan, true); assert.equal(hit.page, 1); assert.deepEqual(await inside(w.lib, "invoice"), ["scan.pdf"], "0 for O"); assert.deepEqual(await inside(w.lib, "morning clinic"), ["scan.pdf"], "m for rn"); assert.deepEqual(await inside(w.lib, "own letters"), ["scan.pdf"], "the page with letters stays"); assert.deepEqual(await inside(w.lib, "wrong"), []);
});
test("changes, removals and only one folder", async () => {
  const w = await world({ "a/one.txt": "alpha words", "b/two.txt": "beta words" });
  fs.writeFileSync(path.join(w.dir, "a/one.txt"), "gamma words now"); fs.rmSync(path.join(w.dir, "b/two.txt")); await w.go([path.join(w.dir, "a")]);
  assert.deepEqual(await inside(w.lib, "alpha"), []); assert.deepEqual(await inside(w.lib, "gamma"), ["one.txt"]); assert.deepEqual(await inside(w.lib, "beta"), ["two.txt"], "the other folder wasn't looked at"); await w.go(); assert.deepEqual(await names(w.lib, "two"), []); assert.equal(w.w.prepare("SELECT count(*) n FROM page").get().n, 1);
  assert.equal(await w.lib.has(path.join(w.dir, "a/one.txt")), true); assert.equal(await w.lib.has("/etc/passwd"), false); assert.equal((await w.lib.state()).files, 1);
});
test("on the battery only names are read", async () => {
  const w = await world({}); fs.writeFileSync(path.join(w.dir, "late.txt"), "quiet words"); const r = new Reader(w.w, { battery: async () => true, find: async () => null, pace: 0 }); await r.walk([w.dir]); await r.read();
  assert.deepEqual(await names(w.lib, "late"), ["late.txt"]); assert.deepEqual(await inside(w.lib, "quiet"), []); assert.equal((await w.lib.state()).left, 1); await r.read({ fast: true }); assert.deepEqual(await inside(w.lib, "quiet"), ["late.txt"]);
});
test("what isn't read, and where it looks", () => {
  assert.ok(!wants("/x/shelf-signing/notes.txt", "txt", 10)); assert.ok(!wants("/x/my passwords.txt", "txt", 10)); assert.ok(!wants("/x/Photos/a.jpg", "jpg", 50_000)); assert.ok(wants("/x/Photos/Screenshot 1.png", "png", 50_000)); assert.ok(!wants("/x/a.exe", "exe", 10));
  assert.ok(close("nephrotic", "nefrotic") && close("oedema", "edema") && close("extention", "extension") && close("invoice", "inv0ice") && close("form", "from") && !close("cat", "dogs"));
  const home = temp(); for (const d of ["Downloads", "AppData", ".ssh", "OneDrive"]) fs.mkdirSync(path.join(home, d)); const all = homeFolders(home); assert.deepEqual(all.map((p) => path.basename(p)).sort(), ["Downloads", "OneDrive"]);
  assert.deepEqual(places({ notes: path.join(home, "OneDrive"), lookOff: [path.join(home, "Downloads")], lookAlso: ["/extra"] }, all).map((p) => [p.name, p.on, p.own]).sort(), [["Downloads", false, false], ["OneDrive", true, false], ["extra", true, true]]);
});
