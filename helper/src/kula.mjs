// Kula's file formats: front matter, to-dos, inbox cards, Keep cards and the To read list.
// Ported from calm ports at acac482 (TodoFormat, CaptureFormat, Frontmatter, KeepFormat, RankFormat,
// KeepNote, InboxCard, ReadList). Keep in step with it, so the phone and the laptop write the same files.

export const pad = (n) => String(n).padStart(2, "0");

// ---- days ----

export const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
export const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && isoDay(dayDate(s)) === s;
export const addDays = (iso, n) => { const d = dayDate(iso); d.setDate(d.getDate() + n); return isoDay(d); };
export function isoTime(d = new Date()) {
  const off = -d.getTimezoneOffset();
  const zone = off === 0 ? "Z" : `${off < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
  return `${isoDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${zone}`;
}

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "tomorrow", "friday" or "jan 8" as a date, or "". */
export function parseWhen(input, today) {
  const s = input.trim().toLowerCase();
  if (!s) return "";
  if (isDay(s)) return s;
  if (s === "today") return today;
  if (s === "tomorrow" || s === "tmrw") return addDays(today, 1);
  const wd = s.length >= 3 && s.length <= 9 && !/\d/.test(s) ? WEEKDAYS.findIndex((w) => s.startsWith(w)) : -1;
  if (wd >= 0) return addDays(today, (wd - dayDate(today).getDay() + 7) % 7 || 7);
  const md = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})$/.exec(s);
  const month = md ? MONTHS.indexOf(md[1]) : -1;
  if (month < 0) return "";
  const year = Number(today.slice(0, 4));
  const make = (y) => `${y}-${pad(month + 1)}-${pad(md[2])}`;
  if (!isDay(make(year))) return "";
  return make(year) < today ? (isDay(make(year + 1)) ? make(year + 1) : "") : make(year);
}

export function dayLabel(due, today) {
  if (!due) return "";
  if (due === today) return "Today";
  if (due === addDays(today, 1)) return "Tomorrow";
  if (due === addDays(today, -1)) return "Yesterday";
  return dayDate(due).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).replace(",", "");
}

// ---- front matter ----

const FM = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

function unquote(raw) {
  const v = raw.trim();
  if (v.length >= 2 && v[0] === '"' && v.endsWith('"')) return v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  if (v.length >= 2 && v[0] === "'" && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v.replace(/\s+#.*$/, "");
}

/** The fields and the words below them. */
export function split(text) {
  const m = FM.exec(text);
  const fm = {};
  if (!m) return { fm, body: text };
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    const key = line.slice(0, Math.max(i, 0)).trim();
    if (i > 0 && /^[A-Za-z_][\w-]*$/.test(key)) fm[key] = unquote(line.slice(i + 1));
  }
  return { fm, body: text.slice(m[0].length) };
}

export function parseList(raw = "") {
  const v = raw.trim();
  if (!v) return [];
  if (v.startsWith("[") && v.endsWith("]")) return v.slice(1, -1).split(",").map(unquote).filter(Boolean);
  return [unquote(v)];
}

export function setFields(text, fields) {
  const m = FM.exec(text);
  const all = Object.entries(fields);
  if (!m) return `---\n${all.map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\n${text.trimStart()}`;
  const lines = m[1].split(/\r?\n/);
  for (const [k, v] of all) {
    const at = lines.findIndex((l) => l.startsWith(`${k}:`));
    if (at >= 0) lines[at] = `${k}: ${v}`; else lines.push(`${k}: ${v}`);
  }
  return `---\n${lines.join("\n")}\n---\n${text.slice(m[0].length)}`;
}

export function appendRouted(text, entry) {
  const m = FM.exec(text);
  if (!m) return text;
  const lines = m[1].split(/\r?\n/);
  const at = lines.findIndex((l) => l.trimStart().startsWith("routed:"));
  if (at < 0) lines.push("routed:", entry);
  else {
    lines[at] = "routed:";
    let end = at + 1;
    while (end < lines.length && /^( {2}|- )/.test(lines[end])) end++;
    lines.splice(end, 0, entry);
  }
  return `---\n${lines.join("\n")}\n---\n${text.slice(m[0].length)}`;
}

export function yamlValue(v) {
  const s = v.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return !s || /[\s:#[\]{}|>*&!%@`'"]/.test(s) || s === "true" || s === "false" ? `"${s}"` : s;
}

// ---- to-dos ----

export const TODO_PATH = "Todo/To-do.md";
const OPEN = /^(\s*)- \[ \] (.*)$/;

export function newTaskLine(title, due = "") {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t) throw new Error("Write what you need to do.");
  return `- [ ] ${t}${due ? ` 📅 ${due}` : ""}`;
}

/** The words of a to-do without its day, list or other marks. */
export function parseTask(text) {
  const written = /📅\s*(\d{4}-\d{2}-\d{2})/u.exec(text)?.[1] ?? /\[due::\s*(\d{4}-\d{2}-\d{2})\s*]/.exec(text)?.[1] ?? "";
  const title = text
    .replace(/\[list::\s*[^\]]*?\s*]/g, "").replace(/📅\s*\d{4}-\d{2}-\d{2}/gu, "").replace(/\[?due::\s*\d{4}-\d{2}-\d{2}]?/g, "")
    .replace(/\s*✅\s*\d{4}-\d{2}-\d{2}/gu, "").replace(/[⏫🔼🔽]/gu, "").replace(/\s{2,}/g, " ").trim();
  return { title: title.replace(/\s*\[at::[^\]]*]/g, "").trim(), due: isDay(written) ? written : "", at: /\[at::\s*([\d:]+)\s*]/.exec(text)?.[1] ?? "", raw: text };
}

/** Open to-dos that are not steps of another one. */
export const openTasks = (note) => note.split(/\r?\n/).map((l) => OPEN.exec(l)).filter((m) => m && !m[1]).map((m) => parseTask(m[2]));

/** Ticks the one open to-do written exactly like this. Null if there is none, or more than one. */
export function tickByText(note, raw, today = isoDay()) {
  const lines = note.split("\n");
  const hits = lines.flatMap((l, i) => (OPEN.exec(l.replace(/\r$/, ""))?.[2].trim() === raw.trim() ? [i] : []));
  if (hits.length !== 1) return null;
  const m = OPEN.exec(lines[hits[0]].replace(/\r$/, ""));
  lines[hits[0]] = `${m[1]}- [x] ${m[2].replace(/\s*✅\s*\d{4}-\d{2}-\d{2}/gu, "").trimEnd()} ✅ ${today}`;
  return lines.join("\n");
}

export function appendLine(note, line, header = "---\ntype: todo\n---\n\n") {
  if (note === null) return `${header}${line}\n`;
  return `${note}${note.endsWith("\n") || !note ? "" : "\n"}${line}\n`;
}

/** Takes out the last line that is exactly this one. Null if it is no longer there. */
export function withoutLine(note, line) {
  const lines = note.split("\n");
  const at = lines.findLastIndex((l) => l.replace(/\r$/, "") === line);
  if (at < 0) return null;
  lines.splice(at, 1);
  return lines.join("\n");
}

// ---- links and the To read list ----

export const READ_PATH = "Read/To read.md";
const READ_HEADER = "---\ntype: reading-list\n---\n\n";
const URLS = /https?:\/\/[^\s<>"]+/gi;
const TYPED = /(?<![\w@./:-])(?:www\.[\w-]+\.[^\s<>"]+|(?:[\w-]+\.)+(?:com|org|net|edu|gov|news|be)\/[^\s<>"]+)/gi;
const TRACKING = /[?&](?:utm_[a-z]+|fbclid|gclid|igsh|igshid|si|smid|smtyp|mc_cid|mc_eid|ref_src|cmpid)=[^&#]*/gi;

function unwrap(url) {
  const amp = url.replace(/^https?:\/\/(?:www\.)?google\.[a-z.]+\/amp\/s\//i, "https://");
  if (amp !== url) return amp;
  const inside = /^https?:\/\/(?:(?:www\.)?google\.[a-z.]+\/url|lm?\.(?:instagram|facebook)\.com\/(?:l\.php)?)\?(?:[^#]*&)?(?:q|url|u)=(https?[^&#]+)/i.exec(url)?.[1];
  if (!inside) return url;
  try { const plain = decodeURIComponent(inside); return /^https?:\/\/[^\s<>"]+$/i.test(plain) ? plain : url; } catch { return url; }
}

/** The same post shared twice carries different tracking codes. This is the same for both. */
export function linkKey(address) {
  const url = unwrap(address);
  const known = /^https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/i.exec(url)?.[1]
    ?? /^https?:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/i.exec(url)?.[1]
    ?? /^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@[\w.-]+\/video\/(\d+)/i.exec(url)?.[1];
  if (known) return known;
  let clean = url.replace(TRACKING, "");
  if (!clean.includes("?")) clean = clean.replace("&", "?");
  return clean.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
}

const found = (text) => { const full = [...text.matchAll(URLS)]; return full.length ? full : [...text.matchAll(TYPED)]; };
const whole = (hit) => unwrap(hit.replace(/[.,;]+$/, "").replace(/^(?!\w+:\/\/)/, "https://"));
const oneSpace = (s) => s.replace(/\s+/g, " ").trim();
const linkLabel = (s) => oneSpace(s).replace(/\[/g, "(").replace(/]/g, ")").slice(0, 160);
const shortUrl = (url) => { const s = url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, ""); return s.length > 60 ? `${s.slice(0, 59)}…` : s; };

function readLine(text, subject, today) {
  const hit = found(text)[0]?.[0];
  const words = oneSpace(hit ? text.replace(hit, " ") : text);
  const title = linkLabel(subject.trim() ? subject : words);
  if (hit) return `- [ ] [${title || linkLabel(shortUrl(whole(hit)))}](${whole(hit).replace(/\(/g, "%28").replace(/\)/g, "%29")}) ➕ ${today}`;
  return words ? `- [ ] ${words.slice(0, 400)} ➕ ${today}` : null;
}

/** A line for a page whose title is known. */
export const readPage = (title, url, today) => readLine(url, title || " ", today);

/** One line for each link in some words, or one line for the words. */
export function readLines(text, today) {
  const seen = new Set();
  const hits = found(text).filter((m) => { const k = linkKey(whole(m[0])); return !seen.has(k) && seen.add(k); });
  if (hits.length < 2) return [readLine(text, "", today)].filter(Boolean);
  const near = (s, last) => { const l = s.split("\n").map((x) => x.trim().replace(/^[-*•:|]+|[-*•:|]+$/g, "").trim()).filter(Boolean); return (last ? l.at(-1) : l[0]) ?? ""; };
  const end = (m) => m.index + m[0].length;
  const before = text.slice(0, hits[0].index).trim() !== "";
  return hits.map((m, i) => readLine(m[0], before
    ? near(text.slice(i ? end(hits[i - 1]) : 0, m.index), true)
    : near(text.slice(end(m), hits[i + 1]?.index ?? text.length), false), today)).filter(Boolean);
}

/** Adds a line to the To read note. A link still waiting there is not added twice. */
export function addRead(note, line) {
  const link = (l) => /\[[^\]]*]\((https?:\/\/[^\s)]+)\)/.exec(l)?.[1];
  const url = link(line);
  if (note !== null && url && note.split("\n").some((l) => /^\s*[-*]\s\[ ]/.test(l) && link(l) && linkKey(link(l)) === linkKey(url))) return note;
  return appendLine(note, line, READ_HEADER);
}

// ---- inbox cards ----

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const bareLink = (t) => { const s = t.trim(); try { return /^https?:\/\/\S+$/i.test(s) && new URL(s).host ? s : ""; } catch { return ""; } };

export function slug(text) {
  let first = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
  if (bareLink(first)) first = first.replace(/^https?:\/\/(www\.)?/i, "");
  // eslint-disable-next-line no-control-regex
  const s = first.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/[^\w\s-]+/g, "").trim().toLowerCase()
    .replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "capture";
  return RESERVED.test(s) ? `_${s}` : s;
}

export const cardPath = (text, device, now) => `Inbox/${isoDay(now)}-${pad(now.getHours())}${pad(now.getMinutes())}-${device}-${slug(text)}.md`;

export function cardText(words, { source, labels = [], now }) {
  const text = words.replace(/\r\n/g, "\n").trim();
  const url = bareLink(text);
  const kind = url ? "link" : /^\s*[-*]\s\[[ xX]]\s/m.test(text) ? "list" : "note";
  return ["---", "type: capture", "tags: [type/capture]", `date: ${isoDay(now)}`, `created: ${isoTime(now)}`, `source: ${source}`, "status: new", `kind: ${kind}`,
    ...(url ? [`url: ${yamlValue(url)}`] : []), ...(labels.length ? [`labels: [${labels.map(yamlValue).join(", ")}]`] : []),
    "privacy: open", "---", "", text, "", ""].join("\n");
}

export const cardWords = (text) => split(text).body.trim();
const KINDS = { "To-do": "task", Keep: "keep", "To read": "read-later", Calendar: "event" };
const oneLine = (s) => s.replace(/\n/g, " ⏎ ");
export const spread = (s) => s.replace(/ ⏎ /g, "\n");
const filedIn = (text, into) => (into || "filed_in" in split(text).fm ? { filed_in: yamlValue(into) } : {});

/** The card with its words put right. Photos and recordings in it stay, and so does everything else about it. */
export function cardReworded(text, words) {
  const { fm, body } = split(text), said = words.replace(/\r\n/g, "\n").trim();
  const files = body.split("\n").filter((l) => /^\s*!\[\[[^\]]+]]\s*$/.test(l) && !said.includes(l.trim()));
  const out = `${text.slice(0, text.length - body.length)}\n${[said, ...files].join("\n")}\n`;
  return "title" in fm ? setFields(out, { title: yamlValue(said.split("\n")[0].trim()) }) : out;
}
export const cardLabelled = (text, labels) => setFields(text, { labels: `[${labels.map(yamlValue).join(", ")}]` });

/** The card after it was sent on. Its words are never touched. */
export function cardSent(text, to, line, into = "", now = new Date()) {
  const entry = `  - { to: ${to}, as: ${KINDS[to] ?? "sent"}, ts: ${yamlValue(isoTime(now))}, by: ondah }`;
  return setFields(appendRouted(text, entry), { status: "routed", filed_line: yamlValue(oneLine(line)), ...filedIn(text, into) });
}
export const cardWaiting = (text) => setFields(text, { status: "new", filed_line: '""', ...filedIn(text, "") });
export const cardLetGo = (text) => setFields(text, { status: "archived" });

/** What a card is and where it went, or null when it was thrown away. */
export function readCard(rel, text) {
  const { fm, body } = split(text);
  if ((fm.status ?? "new") === "archived") return null;
  const sent = fm.status === "routed";
  const trail = [...text.slice(0, text.length - body.length).matchAll(/\{\s*to:\s*"?([^,"}]+)"?\s*,\s*as:/g)].at(-1)?.[1].trim() ?? "";
  const marks = ["recipe", "place", "places", "article", "study", "idea", "liked", "let-go"];
  const isLink = Boolean(fm.url || bareLink(body.trim().split("\n")[0] ?? "") || parseList(fm.labels).some((l) => marks.includes(l)));
  return { rel, words: body.trim(), created: fm.created ?? fm.date ?? "", to: sent ? trail || "Sorted" : isLink ? "To read" : "",
    line: sent ? fm.filed_line ?? "" : "", into: sent ? fm.filed_in ?? "" : "" };
}

// ---- Keep ----

const ITEM = /^\s*[-*] \[[ xX]] /;
const EMPTY = /^\s*[-*] \[[ xX]]\s*$/;
const EMBED = /^\s*!\[\[[^\]]+]]\s*$/;

/** A Keep note's title and kind, or null when it is put away. */
export function keepNote(rel, text) {
  const { fm, body } = split(text);
  if (fm.archived === "true" || fm.trashed === "true" || /^local/i.test(fm.privacy ?? "")) return null;
  const lines = body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const first = (lines.find((l) => !EMBED.test(l)) ?? "").replace(/^#+\s*/, "");
  return { rel, name: ITEM.test(`${first} `) ? "" : first, list: fm.kind === "list" || lines.some((l) => ITEM.test(l)), rank: fm.rank ?? "", labels: parseList(fm.labels), words: body.slice(0, 4000) };
}

const asWords = (w) => { const l = w.trim().split("\n").map((x) => x.trimEnd()); return l.every((x) => !x) ? [] : l; };
const asItems = (w) => w.split("\n").map((x) => x.trimEnd()).filter((x) => x.trim()).map((x) => (ITEM.test(x) || EMBED.test(x) ? x : `- [ ] ${x.trim().replace(/^[-*] +/, "")}`));
const withBody = (text, lines) => text.slice(0, text.length - split(text).body.length) + lines.join("\n");

/** Words put at the end of a note, touching nothing already there. In a checklist each line becomes an item. */
export function noteWith(text, words) {
  const { fm, body } = split(text);
  const lines = body.split("\n");
  const last = lines.filter((l) => l.trim() && !EMBED.test(l)).at(-1) ?? "";
  const block = fm.kind === "list" || ITEM.test(last) ? asItems(words) : asWords(words);
  if (!block.length) return text;
  const items = ITEM.test(block[0]);
  const item = items ? lines.findLastIndex((l) => ITEM.test(l) && !EMPTY.test(l)) : -1;
  const boxes = items && item < 0 ? lines.findIndex((l) => EMPTY.test(l)) : -1;
  const at = item >= 0 ? item + 1 : boxes >= 0 ? boxes : lines.findLastIndex((l) => l.trim()) + 1;
  lines.splice(at, 0, ...(item < 0 && boxes < 0 && at > 0 ? ["", ...block] : block));
  if (lines.at(-1) !== "") lines.push("");
  return withBody(text, lines);
}

/** Takes back what noteWith put in. Null when it is no longer there as it was. */
export function noteWithout(text, words) {
  const lines = split(text).body.split("\n");
  for (const block of [asItems(words), asWords(words)]) {
    if (!block.length) continue;
    for (let at = lines.length - block.length; at >= 0; at--) {
      if (!block.every((b, i) => lines[at + i].trimEnd() === b)) continue;
      lines.splice(at, block.length);
      if (at > 0 && !lines[at - 1].trim() && (at === lines.length || !lines[at].trim())) lines.splice(at - 1, 1);
      return withBody(text, lines);
    }
  }
  return null;
}

/** The Keep card made from an Inbox card: Kula's fields, the same words. */
export function keepText(card, rank, now = new Date()) {
  const { fm, body } = split(card);
  const kind = ["note", "list", "link", "photo", "file", "voice"].includes(fm.kind) ? fm.kind : "note";
  const skip = /^(tags|privacy|date|status|filed_line|filed_in|type|kind|labels):/;
  const head = card.slice(0, card.length - body.length).split("\n").filter((l) => l.trim() && l !== "---" && !skip.test(l));
  const fields = ["type: keep-card", "keep: true", `kind: ${kind}`, "color: plain", "pinned: false", "archived: false", `labels: [${parseList(fm.labels).map(yamlValue).join(", ")}]`];
  const text = appendRouted(`---\n${[...fields, ...head].join("\n")}\n---\n${body}`, `  - { to: Keep, as: keep, ts: ${yamlValue(isoTime(now))}, by: ondah }`);
  return setFields(text, { rank: yamlValue(rank) });
}

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
/** The rank that puts a new note after all the others. */
export function rankAfter(ranks) {
  const last = ranks.filter(Boolean).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).at(-1) ?? "";
  let out = "";
  for (let i = 0; ; i++) {
    const x = Math.max(DIGITS.indexOf(last[i] ?? "0"), 0);
    if (DIGITS.length - x > 1) return out + DIGITS[Math.floor((x + DIGITS.length) / 2)];
    out += DIGITS[x];
  }
}

// ---- sticky notes: Keep cards marked for the screen ----

/** What a card shows at the top of the screen, or null when it isn't pinned there. */
export function screenNote(rel, text, today) {
  const { fm, body } = split(text);
  if (fm.screen_pin !== "true" || !keepNote(rel, text) || (isDay(fm.screen_pin_until ?? "") && fm.screen_pin_until < today)) return null;
  const lines = body.split(/\r?\n/).filter((l) => l.trim() && !EMBED.test(l) && !EMPTY.test(l));
  const titled = lines.length > 0 && !ITEM.test(lines[0]);
  return {
    rel, color: fm.color ?? "plain", rank: fm.rank ?? "", title: titled ? lines[0].replace(/^#+\s*/, "").trim() : "List",
    lines: lines.slice(titled ? 1 : 0).map((l) => { const m = /^\s*[-*] \[([ xX])] (.*)$/.exec(l); return m ? { text: m[2].trim(), done: m[1] !== " " } : { text: l.trim() }; }),
  };
}
export const withPin = (text, on) => setFields(text, { screen_pin: String(on) });

/** Ticks or unticks the one item that says exactly this. Null when there is none, or more than one. */
export function withTick(text, item, done) {
  const { body } = split(text);
  const lines = body.split("\n");
  const hits = lines.flatMap((l, i) => { const m = /^(\s*[-*] \[)([ xX])(] )(.*?)\s*$/.exec(l); return m && m[4].trim() === item && (m[2] !== " ") !== done ? [i] : []; });
  if (hits.length !== 1) return null;
  lines[hits[0]] = lines[hits[0]].replace(/\[[ xX]]/, done ? "[x]" : "[ ]");
  return withBody(text, lines);
}

/** A new Keep card, pinned to the screen. More than one line makes a checklist under the first. */
export function newScreenCard(words, rank, now) {
  const lines = words.replace(/\r\n/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
  const list = lines.length > 1;
  const fields = ["type: keep-card", "keep: true", `kind: ${list ? "list" : "note"}`, "color: butter", "pinned: false", "archived: false", "labels: []", `rank: ${yamlValue(rank)}`, `created: ${isoTime(now)}`, "source: ondah", "screen_pin: true"];
  return `---\n${fields.join("\n")}\n---\n${lines[0]}\n${list ? `\n${asItems(lines.slice(1).join("\n")).join("\n")}\n` : ""}`;
}

// ---- jobs for Claude ----

export const TASKS = "Read/Claude/Tasks";
export const taskPath = (words, now) => cardPath(words, "ask", now).replace("Inbox/", "Read/Claude/Tasks/");
export const resultPath = (task) => task.replace("Claude/Tasks/", "Claude/Results/");
export const taskText = (words, now) => `---\ntype: claude-task\nstatus: waiting\ncreated: ${isoTime(now)}\ntries: 0\nsource: ondah\n---\n${words.replace(/\r\n/g, "\n").trim()}\n`;
export const resultText = (task, words, now) => `---\ntype: claude-result\ntask: "[[${task.replace(/\.md$/, "")}]]"\ncreated: ${isoTime(now)}\n---\n${words}\n`;
const ASKED = "\n\n**Claude asked:** ", SAID = "\n\n**You answered:** ";
/** A job and where it stands, or null for a note that isn't one or was put away. */
export function readTask(rel, text) {
  const { fm, body } = split(text);
  if (fm.type !== "claude-task" || fm.source !== "ondah" || !["waiting", "working", "needs-you", "finished", "failed"].includes(fm.status)) return null;
  const asked = body.lastIndexOf(ASKED);
  const first = body.indexOf(ASKED);
  return { rel, status: fm.status, tries: Number(fm.tries) || 0, words: (first < 0 ? body : body.slice(0, first)).trim(), whole: body.trim(),
    question: fm.status === "needs-you" && asked >= 0 ? body.slice(asked + ASKED.length).trim() : "", problem: fm.status === "failed" ? fm.problem ?? "" : "", created: fm.created ?? "" };
}
export const taskAsks = (text, words) => `${setFields(text, { status: "needs-you" }).trimEnd()}${ASKED}${words}\n`;
export const taskAnswered = (text, words) => `${text.trimEnd()}${SAID}${words}\n`;

// ---- the day plan ----

export const SLOTS = ["first", "then", "later"];
// Kept inside Todo because Kula syncs only Keep, Inbox, Todo and Read. Its lines aren't check boxes, or Kula would list them as to-dos too.
export const planPath = (day) => `Todo/Plan/${day}.md`;
// The phone (calm ports) reads and writes the same note, with the same rules in its PlanNote.kt. A line may have a name of your own.
const PLAN = /^- \*\*(.+?)( ✓|, skipped)?\*\* (.*\S)\s*$/u;
const slotOf = (name) => (SLOTS.includes(name.trim().toLowerCase()) ? name.trim().toLowerCase() : name.trim());

export const readPlan = (text) => (text ?? "").split(/\r?\n/).map((l) => PLAN.exec(l)).filter(Boolean).map((m) => ({ text: m[3].trim(), slot: slotOf(m[1]), done: m[2] === " ✓", ...(m[2] === ", skipped" ? { skipped: true } : {}) }));

/** Writes the plan's lines. Anything else in the note stays where it is. */
export function writePlan(text, day, items) {
  const lines = items.map((i) => `- **${SLOTS.includes(i.slot) ? i.slot[0].toUpperCase() + i.slot.slice(1) : i.slot}${i.done ? " ✓" : i.skipped ? ", skipped" : ""}** ${oneSpace(i.text)}`);
  if (text === null) return `---\ntype: day-plan\ndate: ${day}\n---\n${lines.join("\n")}\n`;
  const old = text.replace(/\r\n/g, "\n").split("\n");
  const at = old.findIndex((l) => PLAN.test(l));
  const rest = old.filter((l) => !PLAN.test(l));
  if (at < 0) return `${rest.join("\n").trimEnd()}\n${lines.join("\n")}\n`;
  rest.splice(at, 0, ...lines);
  return rest.join("\n");
}
