// Pages: web pages you name and sort yourself, kept as an ordinary note, Pages/Pages.md. A heading is a group, and a line with a
// link is a page. Anything else you write in that note stays where it is.
import { Problem } from "./vault.mjs";
import { site } from "./settings.mjs";

export const PAGES_PATH = "Pages/Pages.md";
const HEAD = "---\ntype: pages\n---\n\n# Pages\n";
const LINE = /^\s*[-*]\s+\[((?:\\.|[^\]\\])*)\]\((https?:\/\/[^\s)]+)\)\s*$/;
const plain = (s) => s.replace(/\\([[\]\\])/g, "$1");
const clean = (s, most) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, most);
const hostOf = (u) => new URL(u).hostname.replace(/^www\./, "");

export function readPages(text) {
  const doc = { head: [], groups: [] };
  for (const line of (text ?? HEAD).replace(/\r\n/g, "\n").replace(/\n+$/, "").split("\n")) {
    const group = /^##\s+(.+?)\s*$/.exec(line), page = LINE.exec(line);
    if (group) doc.groups.push({ name: group[1], lines: [] });
    else if (page && URL.canParse(page[2])) { if (!doc.groups.length) doc.groups.push({ name: "Everyday", lines: [] }); doc.groups.at(-1).lines.push({ name: plain(page[1]) || hostOf(page[2]), url: page[2] }); }
    else (doc.groups.at(-1)?.lines ?? doc.head).push({ raw: line });
  }
  return doc;
}
export function writePages({ head, groups }) {
  const one = (l) => (l.raw !== undefined ? l.raw : `- [${l.name.replace(/[[\]\\]/g, "\\$&")}](${l.url.replace(/\(/g, "%28").replace(/\)/g, "%29")})`);
  const trim = (lines) => { const t = lines.map(one); while (t.length && !t.at(-1).trim()) t.pop(); while (t.length && !t[0].trim()) t.shift(); return t; };
  return `${[trim(head).join("\n"), ...groups.map((g) => [`## ${g.name}`, ...trim(g.lines)].join("\n"))].filter(Boolean).join("\n\n")}\n`;
}
const pagesOf = (g) => g.lines.filter((l) => l.url);
export const shownPages = (text) => readPages(text).groups.map((g) => ({ name: g.name, pages: pagesOf(g).map(({ name, url }) => ({ name, url, host: hostOf(url) })) }));
export const isStudy = (name) => name.trim().toLowerCase() === "study";

const gone = () => { throw new Problem("That changed in your notes meanwhile. Look again."); };
/** One change to the note. Every page and group is named by what it was, so nothing else can be hit by mistake. */
export function changePages(text, want) {
  const doc = readPages(text), group = (name) => doc.groups.find((g) => g.name === name) ?? gone(), named = (name) => clean(name, 60).replace(/^#+\s*/, "");
  const make = (name) => { const n = named(name) || "Everyday"; let g = doc.groups.find((x) => x.name.toLowerCase() === n.toLowerCase()); if (!g) doc.groups.push(g = { name: n, lines: [] }); return g; };
  const take = (g, url) => { const i = g.lines.findIndex((l) => l.url === url); return i < 0 ? gone() : g.lines.splice(i, 1)[0]; };
  switch (want.do) {
    case "add": {
      const { url, name } = site({ url: want.url, name: "" });
      const g = make(want.group);
      if (doc.groups.some((x) => pagesOf(x).some((p) => p.url === url))) throw new Problem("That page is already here.");
      g.lines.push({ name: clean(want.name, 120) || name, url }); break;
    }
    case "rename": { const p = group(want.group).lines.find((l) => l.url === want.url) ?? gone(), next = want.address === undefined ? p.url : site({ url: want.address }).url; p.name = clean(want.name, 120) || p.name; p.url = next; break; }
    case "remove": take(group(want.group), want.url); break;
    case "move": {
      const p = take(group(want.group), want.url), to = make(want.to), all = pagesOf(to), before = all[want.at];
      if (before) to.lines.splice(to.lines.indexOf(before), 0, p); else to.lines.splice(all.length ? to.lines.indexOf(all.at(-1)) + 1 : to.lines.length, 0, p);
      break;
    }
    case "group": if (!named(want.name)) throw new Problem("Give the group a name first.", 400); if (doc.groups.some((g) => g.name.toLowerCase() === named(want.name).toLowerCase())) throw new Problem("There is already a group with that name."); make(want.name); break;
    case "rename-group": { const g = group(want.group), n = named(want.name); if (!n) break; if (doc.groups.some((x) => x !== g && x.name.toLowerCase() === n.toLowerCase())) throw new Problem("There is already a group with that name."); g.name = n; break; }
    case "move-group": { const g = group(want.group), i = doc.groups.indexOf(g); doc.groups.splice(i, 1); doc.groups.splice(Math.max(0, Math.min(doc.groups.length, Number(want.at) || 0)), 0, g); break; }
    case "remove-group": doc.groups.splice(doc.groups.indexOf(group(want.group)), 1); break;
    case "sort": { const g = group(want.group), order = pagesOf(g).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true })); let i = 0; g.lines = g.lines.map((l) => (l.url ? order[i++] : l)); break; }
    default: throw new Problem("Ondah doesn't know that.", 400);
  }
  return writePages(doc);
}

/** Which open tab is this page: the same address, or a window of its own on the same site when no other saved page is from there. */
export function openTab(url, tabs, all) {
  const same = (u) => { const x = new URL(u); return `${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}${x.search}`; };
  const exact = tabs.find((t) => same(t.url) === same(url));
  if (exact || all.filter((u) => hostOf(u) === hostOf(url)).length > 1) return exact ?? null;
  return tabs.find((t) => t.own && hostOf(t.url) === hostOf(url)) ?? null;
}
