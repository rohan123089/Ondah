import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { busy, choose, freeUntil, Guesses, isExam, isQuiz, options, REST, sources } from "../src/guess.mjs";
import { nameIn } from "../src/calendar.mjs";
import { known, spelled, suggest } from "../src/labels.mjs";
import { addDays, isoDay, pad } from "../src/kula.mjs";

// The phone's own tests (calm ports, DaysTest.kt and LabelSenseTest.kt).
const now = new Date(2027, 0, 18, 10, 0), today = isoDay(now);
const at = (h) => new Date(2027, 0, 18, h, 0);
function event(title, inDays, { hour = 13, minutes = 60, allDay = false, source = "" } = {}) {
  const s = new Date(2027, 0, 18 + inDays, hour, 0);
  return { kind: "event", day: isoDay(s), time: allDay ? "" : `${pad(hour)}:00`, title, from: +s, to: +s + minutes * 60_000, allDay, source };
}
const todo = (title, inDays) => ({ kind: "todo", title, day: addDays(today, inDays) });
const first = (items, o = {}) => options(items, o.at ?? now, o)[0];

test("near exams come first", () => {
  assert.equal(first([event("Micro exam", 1), todo("Send the form", 0)]).line, "Micro exam is tomorrow. Work on it?");
  assert.equal(first([event("Micro exam", 5), todo("Send the form", 0)]).line, "Send the form is due today. Start there?");
  assert.equal(first([event("Micro exam", 5), todo("Old thing", -40)]).line, "Micro exam is in 5 days. Work on it?");
  assert.equal(first([event("MICRD 1653 Exam 2", 0)]).line, "MICRD 1653 Exam 2 is today at 13:00. One last look?");
  assert.equal(first([event("CLIND 1663 OSCEs", 2)]).line, "CLIND 1663 OSCEs are in 2 days. Work on it?");
  assert.equal(first([event("Assignment - Ultrasound PRE lab quiz  (Section D (Raut - Yu) ) [CLIND 1663]", 0, { minutes: 0 })]).line, "Ultrasound PRE lab quiz [CLIND 1663] is due today. Start there?");
});
test("only real exams count", () => {
  for (const t of ["Path Exam 2", "Exam No. 3", "OSCE", "Midterm", "COMLEX Level 1", "OMEDD 1671 Practical Exam 1"]) assert.ok(isExam(t), t);
  for (const t of ["Eye exam", "Exam review session", "Example lecture", "COMLEX registration", "Final fitting", "No exam today", "Final Exam Week [CCOM 2029]", "OSCE Placeholder [CLIND 1663]", "Study for path exam", "PHYSD 1501 Post-Exam Review [Optional]"]) assert.ok(!isExam(t), t);
  assert.ok(isQuiz("Bug quiz 3"));
});
test("other people's exams are not yours", () => {
  const cal = (name, mine = true) => ({ name, mine });
  const from = sources([cal("Assessments"), cal("Lectures"), cal("CCOM Class of 2029", false), cal("My Calendar (Canvas)", false)]);
  const theirs = event("ANATD 1555 Written Exam 2", 1, { source: "CCOM Class of 2029" }), yours = event("PATHD 1602 Exam", 2, { source: "Assessments" });
  assert.equal(first([theirs, yours], { from }).title, "PATHD 1602 Exam");
  assert.equal(first([theirs], { from }).key, REST);
  assert.deepEqual([...sources([cal("Me"), cal("Feed", false)]).exams], ["Me"]);
  assert.equal(sources([]).exams, null);
});
test("rest is a real answer, but not when it couldn't look", () => {
  assert.equal(first([]).line, "Nothing is due in the next two weeks. Take it easy today?");
  assert.equal(first([event("Micro exam", 5)], { at: at(19) }).title, "Rest");
  assert.equal(first([event("Micro exam", 1)], { at: at(19) }).title, "Micro exam");
  assert.equal(first([event("Micro exam", 0, { hour: 8 })]).key, REST);
  assert.equal(first([], { sawAll: false }), undefined);
});
test("it doesn't change its mind unless something is pressing", () => {
  const far = event("Micro exam", 6), offered = first([far]).key;
  assert.equal(choose(options([far, event("Path exam", 5)], now), offered).title, "Micro exam");
  assert.equal(choose(options([far, todo("Send the form", 0)], now), offered).title, "Send the form");
  assert.equal(first([far, todo("Read chapter", 3)], { skipped: new Set([offered]) }).title, "Read chapter");
  const near = first([event("Micro exam", 1)]).key;
  assert.equal(first([event("Micro exam", 1), todo("Read chapter", 3)], { skipped: new Set([near]) }).title, "Micro exam");
});
test("leaves you alone when busy", () => {
  const lecture = event("Lecture", 0, { hour: 10 });
  assert.ok(busy([lecture], now) && busy([lecture], new Date(+now - 20 * 60_000)) && !busy([lecture], at(11)));
  assert.ok(!busy([event("Trip", 0, { hour: 1, minutes: 2000 }), event("Holiday", 0, { allDay: true })], now));
  assert.equal(freeUntil([event("Clinic", 0), event("Later", 0, { hour: 16 })], now), "13:00"); assert.equal(freeUntil([], now), "");
});
test("an answer holds for the day, and a no steps back tomorrow", async () => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "ondah-")), "s.json");
  const items = [event("Micro exam", 6), todo("Read chapter", 3)], look = (g, d = now) => g.today({ items, calendars: [{ name: "" }], sawAll: true, now: d, clock: (t) => t });
  const g = new Guesses(file, fs);
  const pick = await look(g); assert.equal(pick.title, "Micro exam");
  assert.equal(await g.answer(today, "other", "yes"), null);
  assert.equal(await g.answer(today, pick.key, "else"), "");
  assert.equal(await look(new Guesses(file, fs)), null, "also after a restart");
  const next = await look(new Guesses(file, fs), new Date(2027, 0, 19, 10)); assert.equal(next.title, "Read chapter");
  assert.equal(await look(g, new Date(2027, 0, 20, 21)), null, "not at night");
  const h = new Guesses(`${file}2`, fs); await look(h); assert.equal(await h.answer(today, pick.key, "yes"), "Get ready for Micro exam");
});
test("a calendar's own name is read, also over two lines", () => {
  assert.equal(nameIn("BEGIN:VCALENDAR\r\nX-WR-CALNAME:Assess\r\n ments\\, 2029\r\nBEGIN:VEVENT"), "Assessments, 2029"); assert.equal(nameIn("x"), "");
});

const note = (words, ...labels) => ({ words, labels });
test("labels come from your own notes, or everyday words", () => {
  assert.deepEqual(suggest("Buy oat milk", []), ["Shopping"]); assert.deepEqual(suggest("Ask the preceptor about Friday", []), ["Clinic"]);
  assert.deepEqual(suggest("Something about dots breathing", []), []); assert.deepEqual(suggest("Buy oat milk", [], { have: ["shopping"] }), []);
  const mine = [note("Strap clasp for the puck, 3D print", "Hardware"), note("Puck battery and strap", "Hardware"), note("Call mum about the lamp", "Home"), note("Lamp is broken, call the shop")];
  assert.deepEqual(suggest("New strap for the puck", mine), ["Hardware"]); assert.deepEqual(suggest("Call Sam", mine), []);
  const s = [note("a", "groceries"), note("b", "groceries"), note("c", "clinic")], names = known(s);
  assert.deepEqual(names, ["groceries", "clinic"]); assert.equal(spelled("#Clinic", names), "clinic"); assert.equal(spelled("Grocery", names), "groceries"); assert.equal(spelled("lab_codes", names), "Lab codes");
  assert.equal(suggest("clinic door code", s)[0], "clinic");
});
