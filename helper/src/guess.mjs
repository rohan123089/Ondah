// What today is probably for, from the calendar and dated to-dos. It only knows what is written down, so it asks instead of
// telling, and never says there is nothing when it couldn't look. Plain rules, no AI.
// Ported from calm ports at acac482 (days/Guesser.kt). helper/test/guess.test.mjs holds the phone's own tests.
import { addDays, dayLabel, isoDay } from "./kula.mjs";

export const REST = "rest";
/** At or above this it is close enough to offer again after it was turned down. */
const PRESSING = 75, REST_WEIGHT = 68, STALE_DAYS = 14, SOON = 30 * 60_000, LONG = 8 * 3_600_000;

const EXAM = /\b(exams?|midterms?|finals|osces?|comlex|usmle|nbme|comat)\b/i;
const QUIZ = /\bquiz(zes)?\b/i;
const NOT_IT = /\b(eye|dental|vision|physical exam|placeholder|week|study|studying|prep|practice|lecture|review|results?|scores?|registration|register|fees?|sign[- ]?ups?|canceled|cancelled|no (exam|quiz|midterm)s?)\b/i;
const ASSIGNMENT = /\bassignment\b/i;
const EXAM_CALENDAR = /\b(assessments?|exams?|quizzes|tests)\b/i;
const CANVAS = /\bcanvas\b/i;
const MANY = /\b(osces|exams|quizzes|midterms|finals)$/i;

export const isExam = (t) => EXAM.test(t) && !NOT_IT.test(t);
export const isQuiz = (t) => QUIZ.test(t) && !isExam(t) && !NOT_IT.test(t);
const assignmentName = (t) => t.trim().replace(/^assignment\s*-\s*/i, "").replace(/\s*\(Section\b.*\)/, "").replace(/\s{2,}/g, " ").trim();

/**
 * Which calendars to believe about exams, by name. One kept for exams comes first, then the ones that are yours. Canvas is always
 * about you. Null means all of them.
 */
export function sources(calendars) {
  const names = (l) => l.map((c) => c.name.trim());
  const mine = names(calendars.filter((c) => c.mine !== false));
  const own = calendars.filter((c) => EXAM_CALENDAR.test(c.name));
  const from = own.length ? names(own) : mine;
  return { exams: from.length ? new Set([...from, ...names(calendars.filter((c) => CANVAS.test(c.name)))]) : null, mine: mine.length ? new Set(mine) : null, hidden: own.length > 0 && own.every((c) => c.shown === false) };
}
const isMine = (i, from) => !from.mine || from.mine.has((i.source ?? "").trim());
const hasExams = (i, from) => !from.exams || from.exams.has((i.source ?? "").trim());

/** Real things with a start and an end. Whole days, trips and markers don't fill your time. */
const fills = (i) => i.kind === "event" && !i.allDay && i.to > i.from && i.to - i.from <= LONG;
export const busy = (items, now) => items.some((i) => fills(i) && i.from <= +now + SOON && i.to > +now);
/** When the next thing starts, or "" if the rest of the day is open. */
export const freeUntil = (items, now) => items.filter((i) => fills(i) && i.day === isoDay(now) && i.from > +now).sort((a, b) => a.from - b.from)[0]?.time ?? "";

const NOON = (iso) => Date.parse(`${iso}T12:00:00Z`);
const dayWords = (day, today) => { const l = dayLabel(day, today); return ["Today", "Tomorrow"].includes(l) ? l.toLowerCase() : l; };

/** Best first. [skipped] were turned down in the last couple of days. Without [sawAll] rest is not offered. */
export function options(all, now, { skipped = new Set(), sawAll = true, from = { exams: null, mine: null, hidden: false }, clock = (t) => t } = {}) {
  const today = isoDay(now);
  const away = (i) => Math.round((NOON(i.day) - NOON(today)) / 86_400_000);
  const key = (kind, i) => `${kind}|${i.title.trim().toLowerCase()}|${i.day}`;
  const ahead = (i) => i.allDay || i.from > +now;
  const once = (list, by) => [...new Map(list.map((i) => [by(i), i]).reverse()).values()].reverse();
  const assignments = once(all.filter((i) => i.kind === "event" && ASSIGNMENT.test(i.title) && (hasExams(i, from) || isMine(i, from)) && ahead(i))
    .map((i) => ({ ...i, title: assignmentName(i.title), kind: "todo", made: true })), (i) => `${i.title.toLowerCase()}|${i.day}`);
  const tests = once(all.filter((i) => i.kind === "event" && !ASSIGNMENT.test(i.title) && hasExams(i, from) && (isExam(i.title) || isQuiz(i.title)) && ahead(i) && away(i) >= 0)
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)), (i) => i.title.trim().toLowerCase());
  const todos = [...all.filter((i) => i.kind === "todo" && i.day), ...assignments];
  const out = [];
  for (const t of tests) {
    const d = away(t), quiz = isQuiz(t.title), title = t.title.trim(), be = MANY.test(title) ? "are" : "is";
    if (quiz && d > 3) continue;
    out.push({
      key: key("test", t), kind: "test", title, weight: quiz ? (d <= 1 ? 92 - d : 55) : d <= 3 ? 100 - d : d <= 7 ? 70 - d : 40 - d,
      line: d === 0 ? `${title} ${be} today${t.time ? ` at ${clock(t.time)}` : ""}. One last look?` : d === 1 ? `${title} ${be} tomorrow. Work on it?` : `${title} ${be} in ${d} days. Work on it?`,
    });
  }
  for (const t of todos) {
    const d = away(t);
    // Overdue for more than two weeks is probably not happening, so it isn't brought up.
    if (d > 3 || d < -STALE_DAYS) continue;
    out.push({
      key: key("todo", t), kind: "todo", title: t.title, weight: d === 0 ? 90 : d === 1 ? 75 : d > 1 ? 50 : d >= -3 ? 80 : 60,
      line: d === 0 ? `${t.title} is due today. Start there?` : d === 1 ? `${t.title} is due tomorrow. Start on it?` : d > 1 ? `${t.title} is due in ${d} days. Start on it?`
        : d === -1 ? `${t.title} was due yesterday. Do it now?` : `${t.title} was due ${-d} days ago. Do it now?`,
    });
  }
  const evening = now.getHours() >= 18;
  if (sawAll && !from.hidden && !out.some((o) => o.weight >= PRESSING) && (evening || !out.length)) {
    const next = [...tests, ...todos.filter((t) => away(t) > 0)].sort((a, b) => (a.day < b.day ? -1 : 1))[0];
    const start = todos.some((t) => away(t) < 0) ? "Nothing is due today." : !next ? "Nothing is due in the next two weeks." : `Nothing is due until ${dayWords(next.day, today)}.`;
    out.push({ key: REST, kind: REST, title: "Rest", line: `${start} ${evening ? "Take the evening off?" : "Take it easy today?"}`, weight: REST_WEIGHT });
  }
  return out.map((o) => (skipped.has(o.key) && o.weight < PRESSING ? { ...o, weight: o.weight - 100 } : o)).sort((a, b) => b.weight - a.weight);
}

/** Stays with what was offered first, so it doesn't change its mind all day, unless that has gone or something pressing turned up. */
export function choose(all, offered) {
  const best = all[0];
  const before = all.find((o) => o.key === offered);
  return !best ? null : !before ? best : best.weight >= PRESSING && before.weight < PRESSING ? best : before;
}

/** What was suggested and answered, for three days. It stays on this laptop. */
export class Guesses {
  #days = null;
  constructor(file, fs) { this.file = file; this.fs = fs; }
  async #all() { return (this.#days ??= await this.fs.readFile(this.file, "utf8").then(JSON.parse).catch(() => ({}))); }
  async #put(day, value) {
    const all = await this.#all();
    this.#days = Object.fromEntries(Object.entries({ ...all, [day]: value }).filter(([d]) => d >= addDays(day, -3)));
    await this.fs.writeFile(this.file, JSON.stringify(this.#days)).catch(console.error); // Only a suggestion: losing it is no harm.
  }
  /** One suggestion, or null. [items] are events and to-dos, [calendars] their names. */
  async today({ items, calendars, sawAll, now, clock }) {
    const day = isoDay(now), said = (await this.#all())[day] ?? {};
    if (said.answer === "yes" && said.key === REST) return { rest: true };
    if (said.answer || now.getHours() >= 20 || now.getHours() < 5) return null;
    const from = sources(calendars), mine = items.filter((i) => isMine(i, from));
    if (busy(mine, now)) return null;
    const all = await this.#all();
    const skipped = new Set([1, 2].map((n) => all[addDays(day, -n)]).filter((d) => d?.answer === "else").map((d) => d.key));
    const pick = choose(options(items, now, { skipped, sawAll, from, clock }), said.key);
    if (!pick) return null;
    if (pick.key !== said.key) await this.#put(day, { key: pick.key, kind: pick.kind, title: pick.title });
    const free = freeUntil(mine, now);
    return { key: pick.key, kind: pick.kind, title: pick.title, line: pick.line, free: free && clock(free) };
  }
  /** The words that go first in the plan, or "" for a rest or a no. Null when that is no longer the suggestion. */
  async answer(day, key, answer) {
    const said = (await this.#all())[day];
    if (said?.key !== key) return null;
    await this.#put(day, { ...said, answer });
    return answer !== "yes" || said.kind === REST ? "" : said.kind === "test" ? `Get ready for ${said.title}` : said.title;
  }
}
