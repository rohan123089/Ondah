// Reads calendars from their private links. It only ever reads.
import ICAL from "ical.js";
import { isoDay, pad } from "./kula.mjs";

const EVERY = 15 * 60_000;
const DAY = 86_400_000;

/** Google and others write "webcal" for the same address. */
export function cleanLink(link) {
  let url;
  try { url = new URL(String(link).trim().replace(/^webcal:/i, "https:")); } catch { return ""; }
  return url.protocol === "https:" ? url.href : "";
}

/** Everything in a calendar that touches the time between two moments, repeats included. */
export function eventsIn(text, from, to) {
  const cal = new ICAL.Component(ICAL.parse(text));
  for (const z of cal.getAllSubcomponents("vtimezone")) {
    const id = z.getFirstPropertyValue("tzid");
    if (id && !ICAL.TimezoneService.has(id)) ICAL.TimezoneService.register(new ICAL.Timezone(z), id);
  }
  const all = cal.getAllSubcomponents("vevent").filter((e) => e.getFirstPropertyValue("status") !== "CANCELLED").map((e) => new ICAL.Event(e));
  const byId = new Map(all.filter((e) => !e.isRecurrenceException()).map((e) => [e.uid, e]));
  const out = [];
  const add = (event, start, end) => {
    const s = start.toJSDate(), e = end.toJSDate();
    if (s < to && (e > from || (+e === +s && s >= from))) out.push({ title: event.summary?.trim() || "Busy", start: s, end: e, allDay: start.isDate, id: `${event.uid}|${+s}` });
  };
  for (const e of all.filter((x) => x.isRecurrenceException())) {
    if (byId.has(e.uid)) byId.get(e.uid).relateException(e); else add(e, e.startDate, e.endDate);
  }
  for (const e of byId.values()) {
    if (!e.isRecurring()) { add(e, e.startDate, e.endDate); continue; }
    const each = e.iterator();
    for (let n = 0, next; n < 5000 && (next = each.next()); n++) {
      if (next.toJSDate() >= to) break;
      const o = e.getOccurrenceDetails(next);
      add(o.item, o.startDate, o.endDate);
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** What a calendar calls itself. */
export const nameIn = (text) => /^X-WR-CALNAME[^:\r\n]*:(.*(?:\r?\n[ \t].*)*)/m.exec(text)?.[1].replace(/\r?\n[ \t]/g, "").replace(/\\([,;\\])/g, "$1").trim() ?? "";

const show = (e) => ({ title: e.title, allDay: e.allDay, day: isoDay(e.start), start: `${pad(e.start.getHours())}:${pad(e.start.getMinutes())}`, end: `${pad(e.end.getHours())}:${pad(e.end.getMinutes())}`, from: +e.start, to: +e.end });

export class Calendars {
  #kept = new Map();
  constructor(get = (url) => fetch(url, { signal: AbortSignal.timeout(15_000), redirect: "follow" })) { this.get = get; }

  async #text(link, now) {
    const old = this.#kept.get(link);
    if (old && now - old.asked < EVERY) return old;
    const kept = { asked: +now, at: old?.at ?? 0, text: old?.text ?? "", problem: "" };
    try {
      const r = await this.get(link);
      if (!r.ok) throw new Error(String(r.status));
      const text = await r.text();
      if (!text.includes("BEGIN:VCALENDAR")) throw new Error("not a calendar");
      Object.assign(kept, { text, at: +now });
    } catch { kept.problem = "A calendar can't be reached right now."; kept.asked = now - EVERY + 60_000; }
    this.#kept.set(link, kept);
    return kept;
  }

  /** Today's events, the next one with [word] in its name, and what is coming in two weeks, with the name of its calendar. */
  async look(links, word, now = new Date()) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const events = new Map();
    const names = [];
    let problem = "";
    for (const c of await Promise.all(links.map((l) => this.#text(l, now)))) {
      problem ||= c.problem;
      if (!c.text) continue;
      const source = nameIn(c.text);
      names.push(source);
      try { for (const e of eventsIn(c.text, start, new Date(+start + 120 * DAY))) events.set(e.id, { ...e, source }); } catch { problem ||= "One calendar couldn't be read."; }
    }
    const all = [...events.values()].sort((a, b) => a.start - b.start);
    const exam = word ? all.find((e) => e.end > now && new RegExp(`(?<![\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?(?![\\p{L}])`, "iu").test(e.title)) : null;
    const examDay = exam && new Date(exam.start.getFullYear(), exam.start.getMonth(), exam.start.getDate());
    return { events: all.filter((e) => e.start < end).map(show), exam: exam ? { ...show(exam), days: Math.round((examDay - start) / DAY) } : null, problem,
      coming: all.filter((e) => e.start < new Date(+start + 15 * DAY)).map((e) => ({ ...show(e), source: e.source })), names };
  }
}
