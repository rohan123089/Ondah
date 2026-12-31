// What makes Find quicker: sums, slips of the finger, first letters, and what you usually pick. As on the phone (QuickCalc.kt,
// UniversalSearch.kt, SearchMemory.kt). What it learns stays on this laptop.

/** "12 * 34", "(5+3)/2", "15% of 84". Null for plain numbers, dates and phone numbers. */
export function sum(raw) {
  const t = raw.trim();
  if (!t || t.length > 80 || /^\d{4}-\d{1,2}(-\d{1,2})?$/.test(t) || /^(19|20)\d\d\s*-\s*(19|20)\d\d$/.test(t) || /^\+?[\d ()-]{7,}$/.test(t) && !/[*/×÷]|\d\s+[-+]\s+\d|\+\d/.test(t) || /^\+\d/.test(t)) return null;
  const pct = /^(-?\d+(?:\.\d+)?)\s*%\s+of\s+(-?\d+(?:\.\d+)?)$/i.exec(t);
  if (pct) return tidy((pct[1] / 100) * pct[2]);
  if (!/^[0-9+\-*/×÷().%\s]+$/.test(t) || !/\d%?\)?\s*[+\-*/×÷]\s*[(0-9.-]/.test(t)) return null;
  const s = t.replaceAll("×", "*").replaceAll("÷", "/").replace(/\s+/g, "");
  let at = 0, deep = 0;
  const add = () => { let l = times(); while (l !== null && (s[at] === "+" || s[at] === "-")) { const op = s[at++], r = times(); if (r === null) return null; l = op === "+" ? l + r : l - r; } return l; };
  const times = () => { let l = one(); while (l !== null && (s[at] === "*" || s[at] === "/")) { const op = s[at++], r = one(); if (r === null || (op === "/" && r === 0)) return null; l = op === "*" ? l * r : l / r; } return l; };
  function one() {
    if (deep > 16) return null;
    if (s[at] === "+") { at++; return one(); }
    if (s[at] === "-") { at++; const v = one(); return v === null ? null : -v; }
    let v;
    if (s[at] === "(") { at++; deep++; v = add(); deep--; if (v === null || s[at++] !== ")") return null; }
    else { const m = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(at)); if (!m) return null; at += m[0].length; v = Number(m[0]); }
    if (s[at] === "%") { at++; v /= 100; }
    return v;
  }
  const v = add();
  return v === null || at < s.length ? null : tidy(v);
}
const tidy = (v) => (Number.isFinite(v) ? Math.abs(v) >= 1e15 ? String(v) : String(Number(v.toFixed(8)) || 0) : null);

/** True if one letter missed, added, changed or swapped turns what was typed into the start of a word. */
export function oneSlip(typed, word) {
  let i = 0;
  while (i < typed.length && i < word.length && typed[i] === word[i]) i++;
  if (i === typed.length) return true;
  if (i === word.length) return typed.length === word.length + 1;
  return word.startsWith(typed.slice(i + 1), i + 1) || word.startsWith(typed.slice(i + 1), i) || word.startsWith(typed.slice(i), i + 1)
    || (typed[i] === word[i + 1] && typed[i + 1] === word[i] && word.startsWith(typed.slice(i + 2), i + 2));
}
const wordsIn = (name) => name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Every word is one slip away from a word in the name. Short words are too easy to mistake. */
export function almost(name, q) {
  const w = wordsIn(name), t = wordsIn(q);
  return t.some((x) => x.length >= 4) && t.every((x) => w.some((y) => y.startsWith(x) || (x.length >= 4 && y[0] === x[0] && oneSlip(x, y))));
}
/** "gc" is Google Calendar. */
export const initials = (name, q) => { const w = wordsIn(name); return /^\p{L}{2,5}$/u.test(q) && w.length > 1 && w.map((x) => x[0]).join("").startsWith(q); };

const DAY = 86_400_000, MOST = 300;
const weight = (m, now) => m.uses * 0.5 ** (Math.max(0, now - m.last) / DAY / 14);
export function learned(memory, key, typed, now = Date.now()) {
  const old = memory[key], next = { ...memory, [key]: { typed: typed.trim().toLowerCase().slice(0, 60), uses: (old?.uses ?? 0) + 1, last: now } };
  return Object.fromEntries(Object.entries(next).sort((a, b) => weight(b[1], now) - weight(a[1], now)).slice(0, MOST));
}
/** 0 to 25: how much sooner this should come up. Old habits fade by half every two weeks. */
export function boost(memory, key, typed, now = Date.now()) {
  const m = memory[key], q = typed.trim().toLowerCase();
  if (!m) return 0;
  return Math.min(25, Math.min(17, 5 * Math.log(1 + weight(m, now))) + (q && m.typed && (m.typed.startsWith(q) || q.startsWith(m.typed)) ? 8 : 0));
}
/** What you nearly always mean by these letters goes on top, whatever kind of thing it is. */
export function usual(rows, memory, typed, now = Date.now()) {
  const q = typed.trim().toLowerCase();
  const best = rows.filter((r) => r.key && memory[r.key]?.uses >= 2 && memory[r.key].typed && (memory[r.key].typed.startsWith(q) || q.startsWith(memory[r.key].typed)) && weight(memory[r.key], now) >= 1)
    .sort((a, b) => boost(memory, b.key, typed, now) - boost(memory, a.key, typed, now))[0];
  return best ? [best, ...rows.filter((r) => r !== best)] : rows;
}
