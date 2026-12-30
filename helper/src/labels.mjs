// Which labels fit some words. Your own notes come first: words that keep turning up under a label point to it. A few everyday
// labels are offered when the words are plainly about them. It only ever suggests. Ported from calm ports at acac482 (LabelSense.kt).

const SHARE = 0.6;
const COMMON = new Set(("the and for with that this from have has had was were are you your they them their will would could should can not but about into "
  + "out then than when what where who how why all any some one two get got make need want just like also more new note notes list add put today tomorrow").split(" "));
/** The marks that sort links are not labels. */
const MARKS = new Set(["recipe", "place", "places", "article", "study", "idea", "liked", "let-go"]);
const EVERYDAY = [
  ["Shopping", /\b(?:buy|groceries|grocery|shop|shopping|costco|walmart|pick up (?:some|more))\b/i],
  ["Clinic", /\b(?:clinic|patients?|preceptor|attending|rounds)\b/i],
  ["Ideas", /\b(?:ideas?|what if|brainstorm|could build|app (?:for|that|to|where))\b/i],
  ["Travel", /\b(?:flights?|hotel|airbnb|itinerary|packing|passport|layover|boarding)\b/i],
  ["Money", /\b(?:rent|bills?|refund|invoice|budget|reimburse\w*|venmo)\b/i],
];
const stem = (w) => (w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 3 && !w.endsWith("ss") ? w.replace(/s$/, "") : w);
const stems = (s) => new Set((s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !COMMON.has(w) && !/^\p{N}+$/u.test(w)).map(stem));
const key = (label) => label.toLowerCase().split(/[ _-]/).filter(Boolean).map(stem).join(" ");

/** The labels you use, most used first, each as you mostly write it. [notes] are { words, labels }. */
export function known(notes) {
  const all = new Map();
  for (const l of notes.flatMap((n) => n.labels)) if (!MARKS.has(l)) { const k = key(l); all.set(k, [...(all.get(k) ?? []), l]); }
  const most = (list) => { const n = new Map(); for (const l of list) n.set(l, (n.get(l) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0][0]; };
  return [...all.values()].sort((a, b) => b.length - a.length).map(most);
}

export function suggest(words, notes, { have = [], most = 3 } = {}) {
  const said = stems(words);
  if (!said.size) return [];
  const read = notes.map((n) => ({ words: stems(n.words), labels: new Set(n.labels.map(key)) }));
  const names = known(notes), score = new Map();
  const count = new Map([...said].map((w) => [w, read.filter((n) => n.words.has(w))]));
  for (const label of names) {
    const k = key(label), own = stems(label);
    if (own.size && [...own].every((w) => said.has(w))) score.set(label, 10);
    let hits = 0, sum = 0;
    for (const w of said) {
      const all = count.get(w), its = all.filter((n) => n.labels.has(k)).length;
      // A word that is everywhere says nothing.
      if (its > 0 && its >= all.length * SHARE) { hits += its; sum += its / all.length; }
    }
    // One shared word in one note is chance.
    if (hits >= 2) score.set(label, (score.get(label) ?? 0) + sum);
  }
  for (const [name, plain] of EVERYDAY) {
    if (!plain.test(words)) continue;
    const mine = names.find((l) => key(l) === key(name));
    score.set(mine ?? name, (score.get(mine ?? name) ?? 0) + (mine ? 2 : 0.5));
  }
  const on = new Set(have.map(key));
  return [...score].filter(([l]) => !on.has(key(l))).sort((a, b) => b[1] - a[1]).slice(0, most).map(([l]) => l);
}

/** A label as you already write it, or tidied up when it is new. */
export function spelled(label, names) {
  const clean = label.replace(/[,[\]"#]/g, " ").replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return names.find((l) => key(l) === key(clean)) ?? clean.charAt(0).toUpperCase() + clean.slice(1);
}
