import assert from "node:assert/strict";
import { test } from "node:test";
import { inShort, isAutomated, organize, read, said, signal, snoozes } from "../../screens/messages.js";

// What Seelen passes on. The rules are the phone's (calm ports, InboxLogicTest.kt and MessageInboxTest.kt).
let id = 0;
const note = (app, texts, { at = 1, umid = app } = {}) => ({ id: ++id, appName: app, appUmid: umid, date: at, content: { "@launch": "x", visual: { binding: { $value: texts.map((t) => ({ text: { "@id": null, $value: t } })) } } } });
const wa = (who, text = "hi", at = 1) => note("WhatsApp", [who, text], { at }), mail = (who, subject = "Hello", at = 1) => note("Outlook", [who, subject], { at, umid: "Microsoft.OutlookForWindows" });
const one = (n, s) => organize([n].flat(), s, 1000)[0], part = (n, s) => one(n, s).section;

test("the phone's sections", () => {
  assert.equal(part(wa("Ann")), "people"); assert.equal(part(wa("Ann", "dinner at 8?")), "needs"); assert.equal(part(wa("Study", "Sam: are you in?")), "groups");
  assert.equal(part(mail("Dr Lee")), "email"); assert.equal(part(mail("Canvas Notifications")), "updates"); assert.equal(part(mail("no-reply@bank.com", "Urgent")), "updates"); assert.equal(part(wa("72727")), "updates");
  assert.equal(one([wa("Mona", "Missed voice call")]).reason, "Called you"); assert.equal(one([wa("Mona", "Missed call"), wa("Mona", "Missed call", 2)]).reason, "Called 2 times");
  assert.ok(isAutomated("no_reply") && !isAutomated("Ann"));
});
test("what a message wants", () => {
  assert.equal(signal("call me ASAP", "chat"), "urgent"); assert.equal(signal("are you free", "chat"), "question"); assert.equal(signal("Big sale, are you in?", "mail"), ""); assert.equal(signal("see https://a.test/?q=1", "chat"), "");
  assert.equal(part(wa("Ann", "Note: bring a pen")), "people"); assert.equal(part(wa("Ann", "Room: 4?")), "needs");
});
test("urgent stays, a question is answered by what follows, one person is one row", () => {
  assert.equal(part([wa("Mona", "coming?", 1), wa("Mona", "never mind", 2)]), "people"); assert.equal(part([wa("Mona", "call me now, urgent", 1), wa("Mona", "ok", 2)]), "needs");
  const rows = organize([wa("Mona", "coming?", 1), mail("mona ", "Slides", 5), wa("Sam", "hi", 3)], {}, 1000);
  assert.deepEqual(rows.map((r) => [r.who, r.items.length, r.section]), [["mona", 2, "needs"], ["Sam", 1, "people"]]); assert.equal(rows[0].apps, "WhatsApp, Outlook");
});
test("what you said about somebody wins, and can be taken back", () => {
  let s = said({}, " Ann", "quiet"); assert.equal(part(wa("Ann", "urgent"), s), "quiet");
  s = said(s, "ann", "important"); assert.deepEqual([s.quiet, s.important], [[], ["ann"]]); assert.equal(part(mail("Ann"), s), "needs");
  s = said(s, "Ann", "later", 2000, 1000); assert.equal(part(wa("Ann"), s), "later"); assert.equal(organize([wa("Ann")], s, 3000)[0].section, "needs", "it comes back by itself");
  s = said(s, "Ann", "later"); assert.deepEqual(s.later, {}); assert.deepEqual(said(s, "Ann", "important").important, []);
});
test("a browser speaks for its site, and nothing is ever lost", () => {
  const web = read(note("Google Chrome", ["Sam", "you there?", "web.whatsapp.com"])); assert.deepEqual([web.app, web.kind, web.who, web.text, web.signal], ["whatsapp.com", "chat", "Sam", "you there?", "question"]);
  assert.equal(part(note("Google Chrome", ["New sign-in", "Was this you?", "bank.example.com"])), "apps");
  assert.equal(part(note("Google Chrome", ["Path exam", "Tomorrow at 9", "calendar.google.com"])), "needs");
  assert.equal(part(wa("WhatsApp", "3 new messages")), "apps"); assert.equal(part(wa("Mona", "5 new messages from 2 chats")), "apps");
  assert.equal(part(note("Discord", ["Sam (#general, Lab)", "anyone up?"])), "groups");
  const odd = [note("", []), { id: 9, appName: "X", appUmid: "", date: null, content: {} }, note("Steam", ["Update ready"]), note("Steam", ["Sale", "Now on"]), wa("Ann"), { id: 10, appName: "Y", appUmid: "y", date: 1, content: { visual: { binding: { $value: [{ image: {} }, { group: { subgroup: [{ $value: [{ text: { $value: "In a group" } }] }] } }] } } } }];
  assert.equal(organize(odd).flatMap((r) => r.items).length, odd.length); assert.equal(read(odd.at(-1)).who, "In a group");
  assert.equal(one(odd.slice(2, 4)).last, "Sale\nNow on");
});
test("the few words, and order", () => {
  const rows = organize([wa("Old", "a", 1), wa("New", "a", 8), wa("Asks", "ok?", 9), wa("Urgent", "asap", 3), mail("Vip", "x", 2)], { important: ["vip"] }, 1000);
  assert.deepEqual(rows.map((r) => r.who), ["Vip", "Urgent", "Asks", "New", "Old"]);
  assert.equal(inShort(rows), "3 need you"); assert.equal(inShort(rows, true), "Vip wrote"); assert.equal(inShort(rows.slice(1), true), "Held"); assert.equal(inShort(rows.slice(3)), "2 waiting"); assert.equal(inShort(organize([wa("72727")])), "Nothing urgent"); assert.equal(inShort([]), "None");
  assert.deepEqual(snoozes(new Date(2026, 11, 21, 9)).map((x) => x[0]), ["3 hours", "This evening", "Tomorrow"]); assert.deepEqual(snoozes(new Date(2026, 11, 21, 20)).map((x) => x[0]), ["3 hours", "Tomorrow"]);
});
