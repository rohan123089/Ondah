// Shows an answer written in Markdown: headings, lists, tables, bold and code. Everything stays plain text, never a page's code.
import { h } from "./tools.js";

const marks = /\*\*(.+?)\*\*|`([^`]+)`|\[\[([^\]|]+)(?:\|([^\]]+))?]]|\[([^\]]+)]\((?:[^()\s]|\([^()\s]*\))+\)|(?<![*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?![*\w])/g;
/** A link shows its words only, so an answer can't send you anywhere. */
export function words(text) {
  const out = []; let at = 0;
  for (const m of text.matchAll(marks)) {
    out.push(text.slice(at, m.index));
    out.push(m[1] ? h("b", {}, words(m[1])) : m[2] ? h("code", {}, m[2]) : m[3] ? h("cite", {}, m[4] ?? m[3].split("/").at(-1).replace(/\.md$/, "")) : m[5] ?? h("em", {}, m[6]));
    at = m.index + m[0].length;
  }
  return [...out, text.slice(at)].filter((x) => x !== "");
}
const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function prose(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n"), out = [];
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    const kind = /^\s*(?:([-*+])|\d+[.)])\s+/;
    if (!l.trim() || /^\s*(?:-{3,}|\*{3,})\s*$/.test(l)) i++;
    else if (/^\s*```/.test(l)) { const from = ++i; while (i < lines.length && !/^\s*```/.test(lines[i])) i++; out.push(h("pre", {}, lines.slice(from, i++).join("\n"))); }
    else if (/^#{1,6}\s/.test(l)) { out.push(h("h4", {}, words(l.replace(/^#+\s*/, "")))); i++; }
    else if (l.includes("|") && /^[\s|:-]+$/.test(lines[i + 1] ?? "") && lines[i + 1].includes("-")) {
      const top = cells(l), rows = []; i += 2;
      while (i < lines.length && lines[i].includes("|")) rows.push(cells(lines[i++]));
      out.push(h("div", { class: "wide" }, h("table", {}, h("tr", {}, top.map((c) => h("th", {}, words(c)))), rows.map((r) => h("tr", {}, r.map((c) => h("td", {}, words(c))))))));
    } else if (kind.test(l)) {
      const list = h(kind.exec(l)[1] ? "ul" : "ol", {});
      while (i < lines.length && kind.test(lines[i])) { list.append(h("li", { class: /^\s{2,}/.test(lines[i]) ? "in" : null }, words(lines[i].replace(kind, "").replace(/^\[[ xX]] /, "")))); i++; }
      out.push(list);
    } else {
      const from = i++;
      while (i < lines.length && lines[i].trim() && !kind.test(lines[i]) && !/^\s*(?:#{1,6}\s|```)/.test(lines[i])) i++;
      out.push(h("p", {}, words(lines.slice(from, i).map((x) => x.replace(/^>\s?/, "")).join(" "))));
    }
  }
  return out;
}
