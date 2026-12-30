// Who is waiting for you, worked out from what Windows shows. calm ports sorts the same way on the phone (InboxLogic.kt,
// MessageInbox.kt). Nothing is left out, only ordered, and no message text is ever stored.
export const SECTIONS = [["needs", "Needs you"], ["people", "People"], ["groups", "Group chats"], ["email", "Email"],
  ["updates", "Updates", true], ["apps", "Other apps", true], ["quiet", "Quiet", true], ["later", "Later", true]];
const FOLDS = new Set(SECTIONS.filter((s) => s[2]).map((s) => s[0])), ORDER = SECTIONS.map((s) => s[0]);

const CHAT = /whatsapp|telegram|signal|messenger|instagram|discord|slack|teams|skype|yourphone|phone ?link|phoneexperiencehost|groupme|beeper|messages\.google|google messages/i;
const MAIL = /outlook|windowscommunicationsapps|thunderbird|gmail|mail\.google|proton ?mail|hey\.com/i;
const REMINDER = /calendar|windowsalarms|\balarms?\b|\breminders?\b/i;
const SITE = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?\/?$/i;
const BROWSER = /chrome|msedge|microsoft edge|firefox|brave|vivaldi|opera/i;
const URL = /https?:\/\/[^\s<>"]+/gi;
const URGENT = /\b(urgent|asap|emergency|call me|right now|immediately)\b/i;
const ASK = /\b(can you|could you|would you|are you|will you|did you|do you|let me know|lmk)\b/i;
const AUTOMATED = /\b(no[-_. ]?reply|do[-_. ]?not[-_. ]?reply|newsletters?|notifications?|digest|alerts?|marketing|promotions?|mailer)\b/i;
const CALLED = /\bmissed (?:(?:voice|video) )?call\b/i;
// "Sam: see you there" inside a chat is somebody speaking in a group. "Note: bring a pen" is not.
const SPEAKER = /^[~+\p{Lu}\d][^:\n]{0,28}: \S/u, NOT_A_NAME = /^(re|fwd?|note|ps|p\.s\.|fyi|update|reminder|today|tomorrow|time|date|place|room|when|where|who|what|link|address|question|answer|\d{1,2}):/i;

export const senderKey = (who) => who.trim().toLowerCase();
export const isAutomated = (who) => AUTOMATED.test(who) || /^\d{3,6}$/.test(who.trim());
/** A subject line with a question is usually marketing, so email only counts when it sounds urgent. */
export function signal(text, kind) {
  const t = (text ?? "").replace(URL, " ");
  return URGENT.test(t) ? "urgent" : kind === "chat" && (t.includes("?") || ASK.test(t)) ? "question" : "";
}

function words(children) {
  return children.flatMap((c) => c.text ? [c.text.$value] : c.group ? (c.group.subgroup ?? []).flatMap((s) => words(s.$value ?? [])) : [])
    .map((t) => String(t ?? "").trim()).filter(Boolean);
}

/** One notification, read. */
export function read(n) {
  const lines = words(n.content?.visual?.binding?.$value ?? []);
  let app = n.appName || "An app", from = `${n.appUmid} ${n.appName}`;
  // A browser says which site it speaks for in its last line.
  const site = BROWSER.test(from) && lines.length > 1 && lines.at(-1).match(SITE)?.[1];
  if (site) { lines.pop(); app = site.replace(/^(www|web|app)\./, ""); from = site; }
  const first = lines[0] ?? "", text = lines.slice(1).join("\n");
  let kind = REMINDER.test(from) ? "reminder" : CHAT.test(from) ? "chat" : MAIL.test(from) ? "mail" : "app";
  const itself = !first || senderKey(first) === senderKey(app) || /^\d+ (new )?messages?( from \d+ chats?)?$/i.test(text) || /^checking for new messages/i.test(text);
  if (itself && kind !== "reminder") kind = "app"; // the app talking about itself, not a person
  const who = (kind === "chat" ? first.replace(/\s*\(\d+ (new )?messages?\).*$/i, "") : first).trim() || app;
  const group = kind === "chat" && (/\(#[^)]+\)|^#/.test(first) || (SPEAKER.test(text) && !NOT_A_NAME.test(text)));
  const called = kind === "chat" && CALLED.test(`${first}\n${text}`);
  return { id: n.id, n, app, kind, who, group, called, text: text || (who === first ? "" : first), at: Number(n.date) || 0, signal: signal(kind === "mail" ? lines.slice(1).join("\n") : text, kind) };
}

/** One row per person, in the part it belongs to. `s` is what you said about people: `{important, quiet, later}`. */
export function organize(all, s = {}, now = Date.now()) {
  const important = new Set(s.important), quiet = new Set(s.quiet), rows = new Map();
  for (const it of all.map(read)) {
    const key = it.kind === "app" ? `app|${it.app}` : it.group ? `group|${it.app}|${senderKey(it.who)}` : senderKey(it.who);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(it);
  }
  return [...rows].map(([key, items]) => {
    items.sort((a, b) => a.at - b.at);
    const last = items.at(-1), app = last.kind === "app", who = app ? last.app : last.who, k = senderKey(who);
    const put = (section, reason = "", rank = 0) => ({ key, who, items, section, reason, rank, at: last.at, important: important.has(k), quiet: quiet.has(k),
      apps: [...new Set(items.map((i) => i.app))].join(", "), last: app && last.who !== who ? [last.who, last.text].filter(Boolean).join("\n") : last.text });
    const calls = items.filter((i) => i.called).length;
    // Something urgent stays urgent while it shows; a question is answered by what follows it, app by app.
    const newest = [...new Map(items.map((i) => [i.app, i])).values()];
    if ((s.later?.[k] ?? 0) > now) return put("later");
    if (important.has(k)) return put("needs", "Important", 1);
    if (quiet.has(k)) return put("quiet");
    if (app) return put("apps");
    if (items.some((i) => i.kind === "reminder")) return put("needs", "Reminder", 0);
    if (items.some((i) => i.group)) return put("groups");
    if (isAutomated(who)) return put("updates");
    if (items.some((i) => i.signal === "urgent")) return put("needs", "Sounds urgent", 2);
    if (calls) return put("needs", calls > 1 ? `Called ${calls} times` : "Called you", 3);
    if (newest.some((i) => i.signal === "question")) return put("needs", "Asked you something", 4);
    return put(items.every((i) => i.kind === "mail") ? "email" : "people");
  }).sort((a, b) => ORDER.indexOf(a.section) - ORDER.indexOf(b.section) || a.rank - b.rank || b.at - a.at);
}

/** The few words beside "Messages". While you study, only people you marked important get through. */
export function inShort(rows, studying) {
  if (studying) { const vip = rows.filter((r) => r.section === "needs" && r.important); return vip.length === 1 ? `${vip[0].who} wrote` : vip.length ? `${vip.length} important` : "Held"; }
  const needs = rows.filter((r) => r.section === "needs").length, open = rows.filter((r) => !FOLDS.has(r.section)).length;
  return needs ? `${needs} need${needs === 1 ? "s" : ""} you` : open ? `${open} waiting` : rows.length ? "Nothing urgent" : "None";
}

/** "Later" choices: in three hours, this evening if it is still ahead, tomorrow morning. */
export function snoozes(now = new Date()) {
  const at = (days, hour) => +new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
  return [["3 hours", +now + 3 * 3_600_000], ...(now.getHours() < 17 ? [["This evening", at(0, 18)]] : []), ["Tomorrow", at(1, 8)]];
}

/** Changes what you said about one person. */
export function said(s, who, what, until, now = Date.now()) {
  const k = senderKey(who), without = (list = []) => list.filter((x) => x !== k), has = (s[what] ?? []).includes?.(k);
  const later = Object.fromEntries(Object.entries(s.later ?? {}).filter(([x, t]) => x !== k && t > now));
  if (what === "later") return { ...s, later: until ? { ...later, [k]: until } : later };
  return { ...s, later, important: [...without(s.important), ...(what === "important" && !has ? [k] : [])], quiet: [...without(s.quiet), ...(what === "quiet" && !has ? [k] : [])] };
}
