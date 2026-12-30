import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Search, ignoring } from "../src/search.mjs";
import { kulaFrom } from "../src/programs.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
const put = (rel, text = "") => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };

test("finds notes by name first, then by their words", async () => {
  put("Medical School/Renal/Acid-base.md", "---\ntype: note\n---\n# Acid-base\nWinter's formula predicts the PCO2 in metabolic acidosis.\n");
  put("Medical School/Renal/Winter's formula.md", "x");
  put("Medical School/Renal/Renal lecture 4.pdf");
  put("Ideas/Café.md", "naïve plan\n");
  put("Photos/winter.md", "winter");
  put("Private.md", "---\nprivacy: local-only\n---\nwinter secret\n");
  put("Old/_Backups/winter.md", "winter");
  put(".journal/winter.md", "winter");
  const s = new Search(dir);
  assert.deepEqual((await s.find("winter")).map((h) => [h.name, h.line]), [["Winter's formula", ""], ["Acid-base", "Winter's formula predicts the PCO2 in metabolic acidosis."]]);
  assert.deepEqual((await s.find("lecture renal")).map((h) => h.name), ["Renal lecture 4.pdf"]);
  assert.equal((await s.find("cafe"))[0].folder, "Ideas");
  assert.equal((await s.find("naive")).length, 1);
  assert.deepEqual(await s.find("w"), []);
  assert.ok(await s.has("Ideas/Café.md"));
  assert.ok(!(await s.has("../etc/passwd")) && !(await s.has("Photos/winter.md")));
});
test("is quick on a big folder", async () => {
  const big = fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
  for (let i = 0; i < 4000; i++) { if (i % 100 === 0) fs.mkdirSync(path.join(big, `f${i / 100}`)); fs.writeFileSync(path.join(big, `f${Math.floor(i / 100)}`, `note ${i}.md`), `# Note ${i}\n${"words about the heart and lungs ".repeat(60)}${i === 3777 ? "zebra" : ""}\n`); }
  const s = new Search(big);
  let t = performance.now(); assert.equal((await s.find("zebra")).length, 1); const first = performance.now() - t;
  await s.find("zebra"); t = performance.now(); await s.find("heart lungs"); const next = performance.now() - t;
  console.log(`first ${Math.round(first)} ms, after that ${Math.round(next)} ms`);
  assert.ok(next < 150);
});
test("follows Kula's ignore file", () => {
  const no = ignoring("# mine\nDrafts/\n/Archive\n*.tmp.md\n!Drafts/keep.md\n**/_Backups/");
  assert.deepEqual(["Drafts/a.md", "x/Drafts/b.md", "Archive/a.md", "x/Archive/a.md", "a.tmp.md", "x/_Backups/q.md", "Drafts/keep.md"].map(no), [true, true, true, false, true, true, true && false]);
});
test("knows where Kula is", () => {
  assert.deepEqual(kulaFrom('\r\nHKEY_CURRENT_USER\\Software\\Classes\\kula\\shell\\open\\command\r\n    (Default)    REG_SZ    "C:\\My Apps\\Kula.exe" "%1"\r\n'), ["C:\\My Apps\\Kula.exe"]);
  assert.deepEqual(kulaFrom('    (Default)    REG_SZ    "C:\\k\\electron.exe" "C:\\k\\app" "%1"'), ["C:\\k\\electron.exe", "C:\\k\\app"]);
  assert.equal(kulaFrom("ERROR"), null);
});
