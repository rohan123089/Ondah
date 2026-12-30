// The phone's own Memo tests (MemoParserTest.kt and MemoRouterTest.kt), so both split a memo the same way.
import test from "node:test";
import assert from "node:assert/strict";
import { clear, message, parse, route, todo, toNote } from "../src/memo.mjs";

const today = "2026-12-24";
const phone = ["Claude", "Antigravity", "Instinct"];
const read = (s, ready = phone, notes = []) => parse(s, { today, ready, notes });
const places = (s) => read(s).map((p) => p.place);

test("splits a big memo", () => {
  const p = read("Have Claude plan the agents page, then have Antigravity build it and get Instinct to find a dinner table for Friday and remind me to pack my charger");
  assert.deepEqual(p.map((x) => x.place), ["Claude", "Antigravity", "Instinct", "To-do"]);
  assert.equal(p[1].after, 0);
  assert.equal(p[2].after, null);
  assert.deepEqual(p.slice(0, 3).map((x) => message(x.text)), ["Plan the agents page", "Build it", "Find a dinner table for Friday"]);
  assert.equal(todo(p[3].text, today).title, "Pack my charger");
});
test("keeps titles with full stops together", () => assert.equal(read("Remind me to email Dr. Lee").length, 1));
test("sends one thing to two agents", () => {
  const p = read("Ask Claude and Instinct which name is better");
  assert.deepEqual(p.map((x) => x.place), ["Claude", "Instinct"]);
  assert.equal(message(p[0].text), "Which name is better");
});
test("uses one agent for everything", () => {
  assert.deepEqual(places("Use Claude for everything. Plan the quiz page. Fix the login bug"), ["Claude", "Claude"]);
  assert.deepEqual(places("Antigravity, fix the login bug. Then check the links. Remind me to pack"), ["Antigravity", "Antigravity", "To-do"]);
});
test("picks by the kind of work", () => {
  const p = read("Fix the broken links on the site. Plan the quiz screen. Book a table for two. Something about dots breathing");
  assert.deepEqual(p.map((x) => x.place), ["Antigravity", "Claude", "Instinct", "Keep"]);
  assert.ok(p.slice(0, 3).every((x) => x.picked) && p[3].unsure);
});
test("saves only clear things without checking", () => {
  for (const s of ["Remind me to email Dr. Lee tomorrow", "Buy milk. Call mom tomorrow", "Ask Claude to plan the page", "Remind me to pack"]) assert.ok(clear(read(s), phone), s);
  for (const s of ["Buy milk. Ask Claude to plan the page", "Something about dots breathing", "Lunch with Sam on Friday at noon", "", "Ask ChatGPT to plan the page", "Plan the page", "Ask Claude to plan it. Buy milk"]) assert.ok(!clear(read(s), phone), s);
});
test("never picks an agent that is not ready", () => assert.ok(!read("Plan the quiz screen", ["Instinct"]).some((p) => phone.includes(p.place))));
test("ordinary things stay yours", () => {
  assert.deepEqual(places("Buy milk"), ["To-do"]);
  assert.deepEqual(places("Call mom tomorrow"), ["To-do"]);
  assert.deepEqual(places("I need to fix the sink"), ["To-do"]);
  assert.deepEqual(places("Lunch with Sam on Friday at noon"), ["Calendar"]);
  assert.deepEqual(places("Read later https://example.com/a"), ["To read"]);
});
test("hears cloud as Claude", () => {
  assert.equal(message(read("Ask cloud to summarize the renal lecture")[0].text), "Summarize the renal lecture");
  assert.deepEqual(places("Buy cloud storage"), ["To-do"]);
});
test("reads noon", () => assert.deepEqual(todo("Lunch with Sam on Friday at noon", today), { title: "Lunch with Sam", at: "12:00", due: "2026-12-25" }));

const shop = { rel: "Keep/g.md", name: "Groceries", list: true };
const notes = [shop, { rel: "Keep/c.md", name: "SEVA clinic" }, { rel: "Keep/t1.md", name: "Trip" }, { rel: "Keep/t2.md", name: "Trips" }, { rel: "Keep/n.md", name: "Notes" }];
test("a note you name is where it goes", () => {
  const said = (s, all = notes) => { const r = toNote(s, all); return r && [r.note.name, r.words]; };
  assert.deepEqual(said("Add eggs to Groceries"), ["Groceries", "Eggs"]);
  assert.deepEqual(said("please add eggs to my grocery list."), ["Groceries", "Eggs"]);
  assert.deepEqual(said("add to groceries eggs and milk"), ["Groceries", "Eggs and milk"]);
  assert.deepEqual(said("Add eggs, milk and rice to the groceries note in Keep"), ["Groceries", "Eggs\nMilk\nRice"]);
  assert.deepEqual(said("Groceries: oat milk"), ["Groceries", "Oat milk"]);
  assert.deepEqual(said("put talk to Mary, then Sam in SEVA clinic"), ["SEVA clinic", "Talk to Mary, then Sam"]);
  for (const no of ["add Rome to trip", "add eggs to the basket", "add eggs to notes", "Buy groceries", "Go to groceries", "add groceries", "todo: eggs"]) assert.equal(said(no), null, no);
});
test("a named note is saved without checking", () => {
  const p = read("Add eggs to Groceries. Remind me to call mom tomorrow", phone, notes);
  assert.deepEqual(p.map((x) => x.into?.name ?? null), ["Groceries", null]);
  assert.ok(clear(p));
  assert.ok(!clear(read("Add eggs to the basket", phone, notes)));
  assert.equal(read("Remind me to add eggs to Groceries", phone, notes)[0].place, "To-do");
  assert.equal(read("Ask Claude to add eggs to Groceries", phone, notes)[0].place, "Claude");
});
test("your to-do list is To-do even if a note is called that", () => {
  const all = [...notes, { rel: "Keep/td.md", name: "To do list", list: true }];
  for (const s of ["Add milk to my to-do list", "put milk on the to do list", "add milk to my todo"]) {
    const [p] = read(s, phone, all);
    assert.equal(p.place, "To-do", s);
    assert.equal(p.into, null, s);
    assert.equal(todo(p.text, today).title, "Milk", s);
  }
  assert.equal(toNote("add milk to my to do list in Keep", all)?.note.name, "To do list");
  assert.equal(toNote("add milk to the to do list note", all)?.note.name, "To do list");
  assert.equal(toNote("To do: milk", all), null);
});
test("routes plain words", () => {
  const t = "2026-12-22";
  assert.equal(route("   ", t), null);
  assert.deepEqual(route("todo submit tax form tomorrow at 9am", t), { kind: "todo", title: "submit tax form", due: "2026-12-23", at: "09:00" });
  assert.deepEqual(route("note great book quote", t), { kind: "inbox", text: "great book quote", sort: false });
  assert.equal(route("read https://example.com/article", t).text, "https://example.com/article");
  assert.equal(route("hey google turn off kitchen light", t).kind, "assistant");
  assert.deepEqual(route("remind me to call Alex tomorrow at 2pm", t), { kind: "todo", title: "call Alex", due: "2026-12-23", at: "14:00" });
  assert.equal(route("buy oat milk", t).title, "buy oat milk");
  assert.equal(route("don't forget to pay rent friday", t).due, "2026-12-25");
  assert.equal(route("check this out https://news.ycombinator.com", t).kind, "read");
  assert.equal(route("read later The Pragmatic Programmer", t).text, "The Pragmatic Programmer");
  assert.ok(route("interesting pattern for the living room shelves", t).sort);
});
