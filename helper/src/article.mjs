// A web page with everything but the writing taken away, as Markdown. The same rules as calm ports (Article.kt, Links.kt), so a page
// looks the same on the phone. Pure text work.
import { linkKey, slug, split, yamlValue, isoDay, isoTime, pad } from "./kula.mjs";

const NOISE = ["script", "style", "noscript", "template", "svg", "nav", "footer", "aside", "form", "button", "figure", "iframe", "select", "dialog"];
const JUNK = /^(advertisement|sign up|subscribe|read more|related|share this|follow us|continue reading|skip advertisement|listen to this article|supported by|see also|most popular|newsletter|copyright|©|all rights reserved)(?![\w])/i;
const HIDDEN = /class\s*=\s*["'][^"']*\b(caption|credit|promo|newsletter|related|share|byline|comment|cookie|breadcrumb|toc)/i;
const NAMED = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };
const letters = (s) => s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos|nbsp|rsquo|lsquo|rdquo|ldquo|ndash|mdash|hellip);/gi, (_, e) => {
  const k = e.toLowerCase();
  if (NAMED[k]) return NAMED[k];
  const n = k.startsWith("#x") ? parseInt(k.slice(2), 16) : Number(k.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
});
const plain = (s) => letters(s.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
export const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
const on = (url, sites) => sites.some((s) => host(url) === s || host(url).endsWith(`.${s}`));

/** Only what has words to read. Videos and posts are better on their own page. */
export const isPage = (url) => /^https?:/i.test(url) && !on(url, ["instagram.com", "facebook.com", "fb.watch", "threads.net", "threads.com", "reddit.com", "linkedin.com", "x.com", "twitter.com", "pinterest.com", "tiktok.com", "youtube.com", "youtu.be"])
  && !/^https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|maps\.google\.|(?:www\.)?google\.[a-z.]+\/maps)/i.test(url);

const said = (tag) => { const m = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag ?? ""); return m ? m[1] ?? m[2] : ""; };
export function titleIn(html) {
  const og = said(/<meta\b[^>]*\b(?:property|name)\s*=\s*["']og:title["'][^>]*>/i.exec(html)?.[0]);
  const t = letters(og.trim() ? og : /<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim();
  return /^(just a moment.*|access denied.*|attention required.*|log ?in|sign ?in|error|404.*|403.*|page not found.*|(log ?in|sign ?up|login)\b.*(instagram|facebook|threads).*|instagram|facebook|threads|tiktok.*|youtube|google.*|- youtube)$/i.test(t) ? "" : t.slice(0, 160);
}

/** Cuts each [open]…[close] out. One pass: a page is never read twice, however broken its tags are. */
function without(page, open, close) {
  const low = page.toLowerCase(), out = [];
  let from = 0;
  for (;;) {
    open.lastIndex = from;
    const a = open.exec(page)?.index;
    if (a === undefined) break;
    const b = low.indexOf(close, a);
    if (b < 0) break;
    out.push(page.slice(from, a), " ");
    if (close.endsWith(">")) from = b + close.length; else { const e = page.indexOf(">", b); from = e < 0 ? page.length : e + 1; }
  }
  return out.join("") + page.slice(from);
}
/** From the first opening tag to the last closing one, so an article inside an article is not cut short. */
function inside(page, tag) {
  const m = new RegExp(`<${tag}\\b[^>]*>`, "i").exec(page);
  if (!m) return null;
  const a = m.index + m[0].length, b = page.toLowerCase().lastIndexOf(`</${tag}`);
  return b - a > 400 ? page.slice(a, b) : null;
}
function blocks(part) {
  const low = part.toLowerCase(), seen = new Set(), unclosed = new Set(), out = [], next = /<(p|h2|h3|h4|li|blockquote|pre)(?=[\s>])([^>]*)>/gi;
  for (let m; (m = next.exec(part));) {
    const tag = m[1].toLowerCase();
    if (unclosed.has(tag)) continue;
    const from = next.lastIndex, end = low.indexOf(`</${tag}`, from);
    if (end < 0) { unclosed.add(tag); continue; }
    const inner = part.slice(from, end), text = plain(inner);
    next.lastIndex = end;
    let linked = 0;
    for (const a of inner.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) linked += plain(a[1]).length;
    // Mostly links means a menu or a list of other stories.
    if (!text || (JUNK.test(text) && text.length < 160) || HIDDEN.test(m[2]) || linked * 10 > text.length * 7 || (tag === "p" && text.length < 25 && !".!?”\":".includes(text.at(-1))) || seen.has(text)) continue;
    seen.add(text);
    out.push([tag, text]);
  }
  return out;
}

export function read(html, url) {
  const locked = /"isAccessibleForFree"\s*:\s*"?false/i.test(html);
  const by = said(/<meta\b[^>]*\b(?:name|property)\s*=\s*["'](?:author|byl)["'][^>]*>/i.exec(html)?.[0]);
  let page = without(html, /<!--/g, "-->");
  for (const n of NOISE) page = without(page, new RegExp(`<${n}(?=[\\s>/])`, "gi"), `</${n}`);
  let all = blocks(inside(page, "article") ?? inside(page, "main") ?? page);
  if (!all.length) all = blocks(page);
  // Lists before the first paragraph are menus, headings after the last one are "more from us".
  const first = all.findIndex(([t]) => t === "p"), last = all.findLastIndex(([t]) => t === "p" || t === "li");
  const body = first < 0 ? [] : all.slice(first, last + 1), kept = locked ? body.filter(([t]) => t === "p").slice(0, 3) : body;
  const markdown = kept.map(([t, x]) => (/^h/.test(t) ? `## ${x}` : t === "li" ? `- ${x}` : t === "blockquote" ? `> ${x}` : x)).join("\n\n").replace(/^(- .*)\n\n(?=- )/gm, "$1\n");
  return { title: titleIn(html), site: host(url), byline: /^http/.test(by) ? "" : plain(by).replace(/^By /, "").slice(0, 80), markdown, locked, readable: locked || markdown.split(/\s+/).filter(Boolean).length >= 120 };
}

/** The note a page is kept in, in the place and form calm ports and Kula use. */
export function savedNote(url, page, now) {
  const title = page.title || `Page on ${host(url)}`, y = yamlValue;
  const head = ["type: saved-page", "tags: [type/saved-page]", `date: ${isoDay(now)}`, `created: ${isoTime(now)}`, "source: ondah", "status: new", `url: ${y(url)}`, `title: ${y(title)}`, `site: ${y(page.site)}`,
    ...(page.byline ? [`author: ${y(page.byline)}`] : []), ...(page.locked ? ["locked: true"] : []), "privacy: open"];
  return [`Saved/${isoDay(now)}-${pad(now.getHours())}${pad(now.getMinutes())}-ondah-${slug(title)}.md`, `---\n${head.join("\n")}\n---\n\n${title}\n\n${page.markdown.trim()}\n`];
}
/** A kept page as something to read, whichever app wrote it. */
export function reading(note) {
  const { fm, body: text } = split(note), of = (k) => String(fm[k] ?? "").replace(/^(["'])(.*)\1$/, "$2");
  const title = of("title") || text.trim().split("\n")[0];
  let body = text.trim();
  for (let i = 0; i < 2; i++) { const b = body.replace(/^# /, ""); if (b.startsWith(title)) body = b.slice(title.length).trim(); }
  const minutes = Math.max(1, Math.floor(body.split(/\s+/).length / 230));
  return { title, body, about: [of("author"), of("site").replace(/^www\./, ""), of("locked") === "true" ? "Only the opening: the rest is for subscribers" : `${minutes} min`].filter(Boolean).join(", ") };
}
export const pageKey = (note) => { const u = String(split(note).fm.url ?? "").replace(/^(["'])(.*)\1$/, "$2"); return u ? linkKey(u) : ""; };

/** The lines of the To read note that are still open. [raw] is the line exactly as written. */
export function readList(note) {
  return (note ?? "").split(/\r?\n/).map((raw) => {
    const m = /^\s*[-*]\s\[ ]\s+(.*)$/.exec(raw.trimEnd());
    if (!m) return null;
    const added = /➕\s*(\d{4}-\d{2}-\d{2})/u.exec(m[1])?.[1] ?? "", body = m[1].replace(/\s*➕\s*\d{4}-\d{2}-\d{2}/u, "").trim();
    const link = /\[([^\]]*)]\((https?:\/\/[^\s)]+)\)/.exec(body), wiki = /\[\[([^\]|]+)(?:\|([^\]]*))?]]/.exec(body), bare = /https?:\/\/[^\s<>"]+/i.exec(body)?.[0] ?? "";
    const url = link?.[2] ?? (wiki ? "" : bare), short = url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "").slice(0, 60);
    const title = link ? link[1].trim() || short : wiki ? wiki[2]?.trim() || wiki[1].split("/").at(-1) : body.replace(bare, "").trim() || short;
    return title ? { raw: raw.trimEnd(), title, url, file: wiki ? wiki[1] : "", added, from: url ? host(url) : "", page: Boolean(url) && isPage(url) } : null;
  }).filter(Boolean);
}
/** The same line ticked, or not. Null when it changed meanwhile. */
export function tickRead(note, raw, done) {
  const lines = (note ?? "").split("\n"), now = done ? raw : raw.replace(/\[ ]/, "[x]"), next = done ? raw.replace(/\[ ]/, "[x]") : raw;
  const i = lines.findIndex((l) => l.trimEnd() === now);
  if (i < 0) return null;
  lines[i] = next + (lines[i].endsWith("\r") ? "\r" : "");
  return lines.join("\n");
}
