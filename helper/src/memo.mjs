// Splits a memo into pieces and decides where each belongs. Plain rules, no AI involved.
// Ported from calm ports at acac482 (MemoParts.kt, MemoRouter.kt, ActionParser.kt, LabelSense.tagged).
// The tests in test/memo.test.mjs are the phone's own, so both split a memo the same way.

import { isDay, newTaskLine, parseWhen, pad } from "./kula.mjs";

export const AGENTS = ["Claude", "ChatGPT", "Antigravity", "Instinct"];
export const PLACES = ["To-do", "Calendar", "To read", "Keep"];

const NAMES = "claude|chat ?gpt|codex|anti-?\\s?gravity|instinct";
const ASK = "(?:have|ask|tell|get|let)";
const LEAD = "(?:(?:and|then|also|once (?:that|it|this)(?:'s| is)(?: all)? done|when (?:that|it|this)(?:'s| is)(?: all)? done|after that),?\\s+)*";
const re = (s, f = "i") => new RegExp(s, f);

/** Speech often hears "Claude" as "cloud". Only put right where an agent's name belongs. */
const misheard = /\b(have|ask|tell) (?:cloud|clod|claud|clawed|clyde)\b(?! (?:storage|provider|service))/gi;
const cut = re(`(?<!\\b(?:dr|mr|mrs|ms|st|vs))[.!?;]+\\s+|\\n+|,?\\s+(?=(?:(?:and then|then|and|also) )?(?:${ASK} (?:${NAMES})|remind me)\\b)`);
const onlyJoin = /^(?:and|then|and then|also),?$/i;
const everything = re(`^(?:use |send )?(?:(?:all|everything|this) to )?(${NAMES})(?: for (?:all|everything|this)(?: of (?:it|this))?)?$`);
const sticky = re(`^(?:hey |use )?(${NAMES})(?:,|:| for (?:all|everything|this)\\b)`);
const askLead = re(`^${LEAD}${ASK} ((?:${NAMES})(?:(?:, and |, | and )(?:${NAMES}))*)\\b,?\\s*(?:to )?`);
const nameLead = re(`^${LEAD}(?:hey |use )?(?:${NAMES})[,:]\\s*`);
const joinLead = re(`^${LEAD}`);
const name = re(`\\b(?:${NAMES})\\b`, "gi");
const chatWords = re(`\\b(?:the|my) ([\\w ]{2,40}?) chat\\b(?: (?:in|with|on) (?:${NAMES}))?,?\\s*(?:to )?`);
const linked = /^(?:and )?then\b|^(?:once|after|when) (?:that|it|this)\b/i;
const todoLead = re(`^${LEAD}(?:remind me|don'?t (?:let me )?forget|remember to|(?:i )?(?:need|have|got) to|make sure i|to-?do\\b|task\\b)`);
const day = /\b(?:today|tonight|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i;
const time = /\bat (?:noon|midnight|\d)|\b\d{1,2}(?::\d{2})?\s?(?:am|pm)\b|\bat noon\b/i;
const build = re(`^${LEAD}(?:build|fix|code|add|change|test|make|update|deploy|merge)\\b.*\\b(?:code|bugs?|app|site|website|page|screen|button|links?|login|repo|branch)\\b`);
const think = re(`^${LEAD}(?:plan|write|draft|summari[sz]e|research|explain|compare|review|outline|brainstorm)\\b`);
const errand = re(`^${LEAD}(?:book|reserve)\\b|^${LEAD}find (?:me |a |an |out )`);
const addLead = re(`^${LEAD}(?:please )?(?:add|put|stick|write) `);
/** Your to-do list is To-do, even when a note is called that too. "In Keep" or "note" means the note. */
const onTodo = re(`^${LEAD}(?:please )?(?:add|put|stick|write) (.+?) (?:to|on|onto|in|into) (?:my |the |our )?to-?\\s?dos?(?: list)?[.!]?$`);

/** A link stays as it is: the phone turns a lone "https" into "Https", and then can't tell the link is already saved. */
const cap = (s) => (/^https?:/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1));
const trimEndOf = (s, chars) => { let e = s.length; while (e && chars.includes(s[e - 1])) e--; return s.slice(0, e); };

// ---- plain commands and to-dos ----

const DAY_WORDS = new Set("today tomorrow tmrw mon tue wed thu fri sat sun monday tuesday wednesday thursday friday saturday sunday".split(" "));

/** "9am" is 09:00 and "15:30" is 15:30. A bare number is not a time. */
function clock(token) {
  const m = /^(\d{1,2})(?::(\d{2}))?(am|pm)?$/i.exec(token.trim());
  if (!m || (!m[2] && !m[3])) return "";
  let h = Number(m[1]);
  if (m[3]) { if (h < 1 || h > 12) return ""; h = (h % 12) + (/pm/i.test(m[3]) ? 12 : 0); }
  return h > 23 || Number(m[2] ?? 0) > 59 ? "" : `${pad(h)}:${m[2] ?? "00"}`;
}

function command(input, today) {
  const s = input.trim();
  if (/^(?:hey|ok|okay)\s+google[,\s]+.+$/i.test(s)) return { kind: "assistant" };
  let m = /^read\s+(.+)$/i.exec(s);
  if (m) return { kind: "read", text: m[1].trim() };
  m = /^(?:note|n)\s+(.+)$/i.exec(s);
  if (m) return { kind: "note", text: m[1].trim() };
  m = /^(?:(?:todo|task)\s+|\+\s*)(.+)$/i.exec(s);
  if (!m) return null;
  const words = m[1].trim().split(/\s+/);
  let at = "";
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i].toLowerCase() === "at" && clock(words[i + 1])) { at = clock(words[i + 1]); words.splice(i, 2); break; }
  }
  let due = "";
  for (let i = 0; i < words.length; i++) {
    const w = words[i].toLowerCase();
    if (!DAY_WORDS.has(w) && !isDay(w)) continue;
    due = parseWhen(w, today);
    if (!due) continue;
    words.splice(i, 1);
    if (i > 0 && words[i - 1].toLowerCase() === "on") words.splice(i - 1, 1);
    break;
  }
  if (at && !due) due = today; // A time with no day means today.
  const title = words.join(" ").trim();
  return title ? { kind: "todo", title, due, at } : null;
}

export function route(spoken, today) {
  const text = spoken.trim();
  if (!text) return null;
  let m = /^(?:save(?:\s+(?:this|link|article))?\s+(?:to|for)\s+read(?:ing)?|read\s+later|bookmark)\s+(.+)$/i.exec(text);
  if (m) return { kind: "read", text: m[1].trim() };
  const said = command(text, today);
  if (said) return said.kind === "note" ? { kind: "inbox", text: said.text, sort: false } : said;
  if (/https?:\/\/\S+/i.test(text)) return { kind: "read", text };
  m = /^(?:remind\s+me\s+(?:to\s+)?|don'?t\s+forget\s+(?:to\s+)?|remember\s+to\s+|(?:i\s+)?(?:need|have|got)\s+to\s+|make\s+sure\s+(?:i\s+|to\s+)?)(.+)$/i.exec(text);
  if (m) return command(`todo ${m[1].trim()}`, today) ?? { kind: "todo", title: m[1].trim(), due: "", at: "" };
  if (/^(?:buy|pick\s+up|get|call|text|email|message|reply\s+to|pay|send|submit|book|schedule|cancel|renew|finish|return|drop\s+off|order|check\s+on|follow\s+up(?:\s+with|\s+on)?)\b\s+(.+)$/i.test(text)) {
    const t = command(`todo ${text}`, today);
    if (t) return t;
  }
  if (/\b(?:at\s+\d{1,2}(?::\d{2})?(?:am|pm)?|\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i.test(text) && /\b(?:today|tomorrow|tmrw|(?:mon|tues|wednes|thurs|fri|satur|sun)day|mon|tue|wed|thu|fri|sat|sun)\b/i.test(text)) {
    const t = command(`todo ${text.replace(/\b(\d{1,2}(?::\d{2})?)\s*(am|pm)\b/gi, "$1$2")}`, today);
    if (t) return t;
  }
  return { kind: "inbox", text, sort: true };
}

/** The to-do a piece turns into. */
export function todo(text, today) {
  const plain = trimEndOf(text.replace(joinLead, "").trim(), ".,!");
  const bare = onTodo.exec(plain)?.[1].trim() ?? plain;
  const body = bare.replace(/^(?:please )?remind me (?:to )?|^(?:to-?do|task)[: ]+/i, "") || bare;
  let t = route(body, today);
  if (t?.kind !== "todo") {
    const spaced = body.replace(/\bat noon\b/gi, "at 12pm").replace(/\bat midnight\b/gi, "at 12am").replace(/\b(\d{1,2}(?::\d{2})?)\s+(am|pm)\b/gi, "$1$2");
    t = command(`todo ${spaced}`, today) ?? { title: body, due: "", at: "" };
  }
  return { title: cap(t.title), due: t.due, at: t.at };
}
export const todoLine = (t) => newTaskLine(t.title, t.due) + (t.at ? ` [at:: ${t.at}]` : "");

// ---- agents ----

function agentNamed(words) {
  const hit = [...words.matchAll(name)].at(-1)?.[0].toLowerCase();
  if (!hit) return null;
  if (hit.includes("claude")) return "Claude";
  if (hit.includes("gpt") || hit.includes("codex")) return "ChatGPT";
  return hit.includes("grav") ? "Antigravity" : "Instinct";
}
const agentsNamed = (words) => [...new Set([...words.matchAll(name)].map((m) => agentNamed(m[0])))];

/** What the agent is sent: the job itself, without "have Claude" in front. */
export function message(text) {
  let t = text.trim().replace(askLead, "").replace(nameLead, "").replace(joinLead, "");
  const chat = chatWords.exec(t);
  if (chat && chat.index < 6) t = t.slice(chat.index + chat[0].length);
  return cap(trimEndOf(t.trim(), ", ") || text.trim());
}

// ---- notes you name ----

/** A note's name as said: "my grocery list" is the note called Groceries. */
function called(said) {
  let w = said.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  while (["note", "notes", "list", "keep", "in"].includes(w.at(-1))) w = w.slice(0, -1);
  if (["my", "the", "our"].includes(w[0])) w = w.slice(1);
  return w.map((x) => (x.length > 4 && x.endsWith("ies") ? `${x.slice(0, -3)}y` : x.length > 3 ? x.replace(/s$/, "") : x)).join(" ");
}

/** "Add eggs to Groceries" or "Groceries: eggs": the note and what goes in it. Null unless the name is exactly one note's. */
export function toNote(text, notes) {
  if (!notes.length) return null;
  const find = (said) => {
    const key = called(said);
    if (!key || (["todo", "todos"].includes(key.replace(/ /g, "")) && !/\b(?:keep|note)\b/i.test(said))) return null;
    const same = notes.filter((n) => called(n.name) === key);
    return same.length === 1 ? same[0] : null;
  };
  const give = (note, what) => {
    const w = trimEndOf(what.trim(), ",.!").trim();
    if (!w) return null;
    const each = note.list && w.includes(",") ? w.split(/,\s*(?:and\s+)?|\s+and\s+/i) : [w];
    return { note, words: each.map((x) => cap(x.trim())).filter(Boolean).join("\n") };
  };
  const t = text.trim();
  const lead = addLead.exec(t);
  if (!lead) {
    const colon = t.indexOf(":");
    const note = colon >= 2 && colon <= 40 ? find(t.slice(0, colon)) : null;
    return note && give(note, t.slice(colon + 1));
  }
  const rest = t.slice(lead[0].length);
  for (const m of [...rest.matchAll(/\s(?:to|on|onto|in|into)\s/gi)].reverse()) {
    const note = find(rest.slice(m.index + m[0].length));
    if (note) return give(note, rest.slice(0, m.index));
  }
  const before = /^(?:to|on|onto|in|into)\s+/i.exec(rest);
  if (!before) return null;
  const named = rest.slice(before[0].length);
  const words = [...named.matchAll(/\S+/g)];
  for (let n = Math.min(6, words.length - 1); n >= 1; n--) {
    const note = find(named.slice(0, words[n - 1].index + words[n - 1][0].length));
    if (note) return give(note, named.slice(words[n].index));
  }
  return null;
}

// ---- the whole memo ----

const part = (text, place, more = {}) => ({ text, place, picked: false, unsure: false, named: false, after: null, into: null, ...more });

function placeFor(text, isTodo, ready, today, notes) {
  if (isTodo || onTodo.test(text.trim())) return part(text, "To-do", { named: true });
  const into = toNote(text, notes);
  if (into) return part(text, "Keep", { named: true, into: into.note });
  const guess = build.test(text) ? "Antigravity" : think.test(text) ? "Claude" : errand.test(text) ? "Instinct" : null;
  if (guess && ready.includes(guess)) return part(text, guess, { picked: true });
  if (day.test(text) && time.test(text)) return part(text, "Calendar");
  const dest = route(trimEndOf(text.replace(joinLead, ""), ".!"), today);
  if (dest?.kind === "todo") return part(text, "To-do");
  if (dest?.kind === "read") return part(text, "To read");
  if (dest?.kind === "inbox") return part(text, "Keep", { unsure: dest.sort, named: !dest.sort });
  return part(text, "Keep", { unsure: true });
}

export function parse(memo, { today, ready = [], notes = [] }) {
  const pieces = [];
  let carry = "";
  for (const raw of memo.trim().replace(misheard, "$1 Claude").split(cut)) {
    const piece = raw.trim();
    if (!piece) continue;
    if (onlyJoin.test(piece)) { carry += `${piece} `; continue; } // A lone "and then" belongs to what follows it.
    pieces.push(carry + piece);
    carry = "";
  }
  let forAll = null;
  if (pieces.length > 1) {
    const all = everything.exec(trimEndOf(pieces[0], ".,"));
    if (all) { forAll = agentNamed(all[1]); pieces.shift(); }
  }
  const out = [];
  for (const text of pieces) {
    const stuck = sticky.exec(text);
    if (stuck) forAll = agentNamed(stuck[1]);
    const isTodo = todoLead.test(text);
    const asked = askLead.exec(text);
    const direct = asked ? agentsNamed(asked[1]) : stuck ? [agentNamed(stuck[1])] : [];
    const inText = chatWords.test(text) ? agentNamed(text) : null;
    const chosen = direct.length ? direct : inText ? [inText] : !isTodo && forAll ? [forAll] : [];
    const previous = out.length && linked.test(text) && AGENTS.includes(out.at(-1).place) ? out.length - 1 : null;
    if (chosen.length) for (const agent of chosen) out.push(part(text, agent, { named: true, after: previous }));
    else {
      const p = placeFor(text, isTodo, ready, today, notes);
      out.push(AGENTS.includes(p.place) ? { ...p, after: previous } : p);
    }
  }
  return out;
}

/** True when a typed memo is one clear thing, or nothing but to-dos and things for notes you named. Then it is sent at once. */
export function clear(parts, ready = []) {
  if (!parts.length) return false;
  const one = parts.length === 1 && parts[0].named && (!AGENTS.includes(parts[0].place) || ready.includes(parts[0].place));
  return one || parts.every((p) => (p.place === "To-do" && !p.unsure) || p.into);
}

/** The labels typed as #words, and the text without them. */
export function tagged(text) {
  const tag = /(?<![\w&/#])#(\p{L}[\p{L}\p{N}_-]{1,30})(?![\w#])/gu;
  const labels = [...new Map([...text.matchAll(tag)].map((m) => [m[1].toLowerCase(), m[1]])).values()];
  if (!labels.length) return { text, labels };
  const ends = "(?:#\\p{L}[\\p{L}\\p{N}_-]{1,30}(?![\\w#])[\\s,]*)+";
  const rest = text.trim().replace(new RegExp(`(?<![\\w&/#])${ends}$`, "u"), "").replace(new RegExp(`^${ends}`, "u"), "").trim();
  return { text: rest.replace(tag, "$1") || text.trim().replace(tag, "$1"), labels: labels.map((l) => cap(l.replace(/_/g, " "))) };
}
