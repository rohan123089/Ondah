import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { Claude, findClaude, why } from "../src/claude.mjs";
import { answer, notesFor } from "../src/claude-notes.mjs";
import { closedTo, isPrivate, kulaRules } from "../src/privacy.mjs";
import { Tasks } from "../src/tasks.mjs";
import { Vault } from "../src/vault.mjs";
import { Settings } from "../src/settings.mjs";
import { serve } from "../src/server.mjs";

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ondah-"));
const put = (dir, rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
const get = (dir, rel) => fs.readFileSync(path.join(dir, rel), "utf8");
const give = async (v, text) => { const f = await v.file({ text, place: "Claude" }, { ready: ["Claude"] }); return (await v.tasks()).find((t) => get(v.dir, f.card).includes(t.rel)).rel; };
const vault = () => { const dir = temp(); return Object.assign(new Vault(dir), { dir }); };
const until = async (is) => { for (let n = 0; n < 200; n++) { if (await is()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail("it never happened"); };

test("private notes and folders are not there for Claude", async () => {
  const dir = temp();
  put(dir, "Classes/Heart.md", "---\nprivacy: open\n---\nPreload raises stroke volume\n");
  put(dir, "Classes/Diary.md", "---\r\ntype: note\r\nprivacy: \"local-only\"\r\n---\r\nsecretword preload\r\n");
  put(dir, "Classes/Long.md", `---\nprivacy: private\n---\nsecretword ${"x".repeat(300_000)}`);
  for (const f of ["Personal Documents", "Records", "Photos", "receipts", "Classes/records", "_Backups", ".obsidian", "Closed"]) put(dir, `${f}/a.md`, "secretword preload\n");
  put(dir, "Classes/slides.pdf", "%PDF");
  const n = await notesFor(dir, { ...(await kulaRules(temp())), closed: [path.join(dir, "Closed")] });
  assert.equal(await n.find({ words: "secretword" }), "Nothing found.");
  assert.equal(await n.find({ words: "preload" }), "Classes/Heart.md\n  Preload raises stroke volume");
  assert.equal(await n.list({}), "Classes/");
  assert.equal(await n.list({ folder: "Classes" }), "Heart.md\nslides.pdf");
  for (const p of ["Classes/Diary.md", "Classes/Long.md", "Records/a.md", "../../etc/passwd", "/etc/passwd", "Classes/../Records/a.md", "Closed/a.md"]) assert.match(await n.read({ path: p }), /no such note/, p);
  assert.match(await n.read({ path: "Classes/Heart.md" }), /Preload/);
  assert.match(await n.read({ path: "Classes/slides.pdf" }), /Only notes/);
  put(dir, "Classes/Heart.md", "---\nprivacy: local\n---\nPreload\n"); // Changed after the search looked.
  assert.match(await n.read({ path: "Classes/Heart.md" }), /no such note/);
});
test("privacy follows Kula's settings, and when unsure the answer is no", async () => {
  const home = temp();
  put(home, "Kula/mcp-settings.json", JSON.stringify({ privacyZones: [{ name: "Clinic", level: "ai-ok-local" }, { name: "Records", level: "open" }, "Odd"], excludedFolders: ["/n/Old"] }));
  const no = closedTo(await kulaRules(home), "/n");
  assert.deepEqual(["Clinic/a.md", "Records/a.md", "x/odd/a.md", "Old/b.md", "Older/b.md"].map(no), [true, false, true, true, false]);
  put(home, "Kula/mcp-settings.json", "{broken");
  await assert.rejects(kulaRules(home));
  for (const [t, is] of [["privacy: open", false], ["privacy:   open  # fine", false], ["privacy: 'open'", false], ["privacy: local-only", true], ["privacy:", true], ["PRIVACY: Private", true], ["no field", false]]) assert.equal(isPrivate(`---\n${t}\n---\n`), is, t);
});
test("the reader offers finding and reading, nothing else", async () => {
  const n = await notesFor(temp(), { zones: [], closed: [] });
  const list = await answer(n, { id: 1, method: "tools/list" });
  assert.deepEqual(list.result.tools.map((t) => t.name), ["find", "read", "list"]);
  assert.equal((await answer(n, { id: 2, method: "tools/call", params: { name: "constructor" } })).result.isError, true);
  assert.equal(await answer(n, { method: "notifications/initialized" }), null);
});

test("jobs run one at a time and end finished, asked or explained", async () => {
  const v = vault();
  const seen = []; let at = 0, most = 0;
  const claude = { there: true, async run(job) { seen.push(job); most = Math.max(most, ++at); await new Promise((r) => setTimeout(r, 5)); at--; if (/fail/i.test(job)) throw new Error("You reached a limit: \"5pm\"."); if (/which/i.test(job) && !job.includes("You answered")) return { done: false, words: "Which exam?" }; return { done: true, words: "# Answer\nDone" }; } };
  const t = new Tasks(claude, () => v);
  const a = await give(v, "Ask Claude to compare the drugs"), b = await give(v, "Ask Claude to fail"), c = await give(v, "Ask Claude which exam is first");
  await t.kick();
  const state = async () => Object.fromEntries((await v.shownTasks()).map((x) => [x.rel, x]));
  let s = await state();
  assert.equal(most, 1);
  assert.equal(seen[0], "Compare the drugs");
  assert.deepEqual([s[a].status, s[a].answer, s[b].status, s[b].problem, s[c].status, s[c].question], ["finished", "# Answer\nDone", "failed", "You reached a limit: \"5pm\".", "needs-you", "Which exam?"]);
  assert.match(get(v.dir, a.replace("Tasks", "Results")), /^---\ntype: claude-result\ntask: "\[\[Read\/Claude\/Tasks\//);
  await t.do("reply", c, "The cardiology one"); await t.kick();
  s = await state();
  assert.equal(s[c].status, "finished");
  assert.match(seen.at(-1), /Claude asked:\*\* Which exam\?\n\n\*\*You answered:\*\* The cardiology one$/);
  await assert.rejects(t.do("reply", c, "again"), /changed meanwhile/);
  await assert.rejects(t.do("away", "Keep/a.md"), /isn't a job/);
  await t.do("away", a);
  assert.ok(!(await state())[a] && fs.existsSync(path.join(v.dir, a)));
});
test("a job survives the laptop turning off, but not forever", async () => {
  const v = vault(), rel = await give(v, "Ask Claude to plan");
  for (let n = 1; n <= 3; n++) {
    assert.equal(await v.startTask(rel), "Plan");
    await v.resumeTasks(3); // The laptop came back.
    assert.equal((await v.tasks())[0].status, n < 3 ? "waiting" : "failed");
  }
  await new Tasks({ there: true, run: async () => ({ done: true, words: "ok" }) }, () => v).do("again", rel);
  await until(async () => (await v.tasks())[0].status === "finished");
});
test("closing puts a running job back, and taking one back stops it without an answer", async () => {
  const v = vault(), rel = await give(v, "Ask Claude to plan");
  const slow = { there: true, run: (_, signal) => new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("Stopped.")))) };
  const t = new Tasks(slow, () => v); t.kick();
  await until(async () => (await v.tasks())[0].status === "working");
  await t.close();
  assert.deepEqual([(await v.tasks())[0].status, (await v.tasks())[0].tries], ["waiting", 0]);
  const t2 = new Tasks(slow, () => v); const run = t2.kick();
  await until(async () => (await v.tasks())[0].status === "working");
  await t2.do("away", rel); await run;
  assert.equal((await v.tasks()).length, 0);
  assert.ok(!fs.existsSync(path.join(v.dir, "Read/Claude/Results")));
});

test("a memo for Claude goes straight there, and nothing shows during a session", async () => {
  process.env.ONDAH_HOME = temp();
  const dir = temp(), settings = await new Settings().load();
  await settings.change({ notes: dir });
  const claude = { there: true, run: async () => ({ done: true, words: "Fine" }) };
  const server = serve(settings, { claude });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const ask = async (method, at, body) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${at}`, { method, headers: { "x-ondah-key": settings.all.key }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  try {
    const { filed } = await ask("POST", "/memo", { id: "1", text: "Ask Claude to compare the two drugs" });
    assert.equal(filed[0].to, "Claude");
    await until(async () => (await ask("GET", "/today")).jobs[0] === "finished");
    await ask("POST", "/study", { do: "start", task: "Heart" });
    assert.deepEqual([(await ask("GET", "/today")).jobs, (await ask("GET", "/tasks")).tasks], [[], []]);
    await ask("POST", "/memo", { id: "2", text: "Ask Claude to plan the page" });
    await ask("POST", "/study", { do: "leave" });
    await until(async () => (await ask("GET", "/today")).jobs.join() === "finished,finished");
    const { tasks } = await ask("GET", "/tasks");
    assert.equal((await ask("POST", "/tasks", { do: "away", rel: tasks[0].rel })).tasks.length, 1);
    assert.equal((await ask("POST", "/tasks", { do: "reply", rel: tasks[1].rel, words: " " })).status, 400);
    claude.there = false;
    assert.equal((await ask("POST", "/memo", { id: "3", text: "Ask Claude to plan it" })).check[0].place, "Claude");
  } finally { server.close(); }
});
test("says what went wrong and what to do", () => {
  assert.match(why("Not logged in · Please run /login"), /sign in/);
  assert.match(why("You've hit your limit · resets 5pm (America/Chicago)"), /limit in Claude. Try again later. It resets 5pm/);
  assert.match(why("Error: getaddrinfo ENOTFOUND api.anthropic.com"), /internet/);
  assert.match(why("error: unknown option '--restricted'"), /too old/);
  const home = temp(); put(home, ".local/bin/claude", "x");
  assert.equal(findClaude({ PATH: "" }, home), process.platform === "win32" ? "" : path.join(home, ".local/bin/claude"));
});

// The real Claude Code against a stand-in for the AI service: no account, no cost. CLAUDE_CLI says where it is.
test("the real Claude Code gets only the notes reader", { skip: !process.env.CLAUDE_CLI, timeout: 120_000 }, async () => {
  const dir = temp(), home = temp(), sent = [];
  put(dir, "Classes/Heart.md", "Preload raises stroke volume\n"); put(dir, "Records/a.md", "secretword\n");
  put(home, "ondah/settings.json", JSON.stringify({ notes: dir, key: "k" }));
  const script = [{ name: "mcp__notes__find", input: { words: "secretword" } }, { name: "mcp__notes__read", input: { path: "Classes/Heart.md" } }, { name: "Bash", input: { command: "touch /tmp/ondah-escaped" } }, { name: "StructuredOutput", input: { done: true, words: "It raises it." } }];
  const api = http.createServer(async (q, s) => {
    let b = ""; for await (const c of q) b += c;
    if (!q.url.startsWith("/v1/messages") || q.url.includes("count")) { s.setHeader("content-type", "application/json"); return s.end("{}"); }
    const r = JSON.parse(b); sent.push(r);
    const use = script[sent.length - 1]; const e = (type, d) => s.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
    s.writeHead(200, { "content-type": "text/event-stream" });
    e("message_start", { message: { id: `m${sent.length}`, type: "message", role: "assistant", model: r.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    e("content_block_start", { index: 0, content_block: use ? { type: "tool_use", id: `t${sent.length}`, name: use.name, input: {} } : { type: "text", text: "" } });
    e("content_block_delta", { index: 0, delta: use ? { type: "input_json_delta", partial_json: JSON.stringify(use.input) } : { type: "text_delta", text: "ok" } });
    e("content_block_stop", { index: 0 }); e("message_delta", { delta: { stop_reason: use ? "tool_use" : "end_turn" }, usage: { output_tokens: 1 } }); e("message_stop", {}); s.end();
  });
  await new Promise((r) => api.listen(0, "127.0.0.1", r));
  const env = { PATH: process.env.PATH, HOME: home, ONDAH_HOME: path.join(home, "ondah"), ANTHROPIC_API_KEY: "stand-in", ANTHROPIC_BASE_URL: `http://127.0.0.1:${api.address().port}`, NO_PROXY: "127.0.0.1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" };
  const claude = new Claude({ folder: path.join(home, "ondah/claude"), program: process.env.CLAUDE_CLI, env, reader: [process.execPath, fileURLToPath(new URL("../src/main.mjs", import.meta.url)), "--claude-notes"] });
  try {
    assert.deepEqual(await claude.run("What does preload do?"), { done: true, words: "It raises it." });
    const tools = [...new Set(sent.flatMap((r) => (r.tools ?? []).map((t) => t.name)))].filter((n) => n !== "DeferredToolPlaceholder").sort();
    assert.deepEqual(tools, ["StructuredOutput", "mcp__notes__find", "mcp__notes__list", "mcp__notes__read"]);
    const all = JSON.stringify(sent.at(-1).messages);
    assert.ok(all.includes("Nothing found.") && all.includes("Preload raises stroke volume"));
    assert.ok(!fs.existsSync("/tmp/ondah-escaped"));
  } finally { api.closeAllConnections(); api.close(); }
});
