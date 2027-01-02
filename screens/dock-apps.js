// Which apps the dock names, and in what order. No drawing here, so it can be tested on its own.

import { ownPage, pageOf } from "./page-windows.js";

const lower = (p) => String(p ?? "").toLowerCase();
const same = { "file explorer": "Files", "windows explorer": "Files" };

/** "Google Chrome" is Chrome to everyone. */
export function shortName(name) {
  const plain = String(name ?? "").replace(/\.(lnk|exe|url)$/i, "").trim();
  return same[plain.toLowerCase()] ?? (plain.replace(/^(Google|Microsoft)\s+(?=\S)/, "") || "App");
}

/** The same rule Seelen's own dock uses, so both always agree on what belongs together. */
export function belongs(item, w) {
  if (w.umid) return item.umid === w.umid;
  const path = lower(w.process?.path);
  return path !== "" && (lower(item.relaunch?.command) === path || lower(item.path) === path);
}

const cut = (t) => (t.length > 26 ? `${t.slice(0, 25).trimEnd()}…` : t);

const rows = (items) => [items?.left, items?.center, items?.right].flatMap((x) => x ?? []).filter((i) => i.type === "AppOrFile");

/** The apps you keep, in your order, then whatever else is open. `only` limits it to some windows, while you study. */
export function dockApps(items, windows, only, pages = []) {
  const every = only ? windows.filter((w) => only.has(w.id)) : windows, mine = new Map(every.map((w) => [w, pageOf(w, pages)]).filter(([, p]) => p));
  const open = every.filter((w) => !mine.has(w));
  const newest = (list) => list.sort((a, b) => b.lastForegroundAt - a.lastForegroundAt);
  const kept = rows(items).filter((i) => i.pinned).map((item) => ({ key: item.id, name: shortName(item.displayName), item, windows: newest(open.filter((w) => belongs(item, w))) }));
  const rest = new Map();
  for (const w of [...open].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    if (kept.some((a) => belongs(a.item, w))) continue;
    const key = w.umid || lower(w.process?.path) || lower(w.appName);
    if (!rest.has(key)) {
      const item = { type: "AppOrFile", displayName: w.appName, umid: w.umid ?? null, path: w.process?.path ?? "", pinned: false, preventPinning: Boolean(w.preventPinning), relaunch: w.relaunch ?? null };
      rest.set(key, { key, name: ownPage(w) && w.title ? cut(w.title) : shortName(w.appName), item, windows: [] });
    }
    rest.get(key).windows.push(w);
  }
  // Your pages come last, in the order you gave them.
  const sorted = new Map();
  for (const [w, p] of [...mine].sort((a, b) => a[1].at - b[1].at)) {
    if (!sorted.has(p.at)) sorted.set(p.at, { key: `page ${p.url}`, name: cut(p.name), group: p.group, item: { type: "AppOrFile", displayName: p.name, umid: w.umid ?? null, path: w.process?.path ?? "", pinned: false, preventPinning: true, relaunch: null }, windows: [] });
    sorted.get(p.at).windows.push(w);
  }
  for (const a of [...rest.values(), ...sorted.values()]) newest(a.windows);
  return [...(only ? kept.filter((a) => a.windows.length) : kept), ...rest.values(), ...sorted.values()];
}

/**
 * Which names wait in the list when the dock is full. `over` is how much too wide it is, `wide` how wide each name is.
 * Apps that aren't open go first, from the end, then open ones. The one in front and one that calls you always stay.
 */
export function waiting(apps, wide, over, stays = () => false) {
  const out = new Set();
  for (const open of [false, true]) for (let i = apps.length - 1; i >= 0 && over > 0; i--) {
    if (Boolean(apps[i].windows.length) !== open || stays(apps[i])) continue;
    out.add(apps[i].key); over -= wide[i];
  }
  return out;
}

/** What a click does: bring it, put it away if it was in front, or go to its next window. */
export function click(app, focused) {
  if (!app.windows.length) return { run: true };
  const front = app.windows.some((w) => w.id === focused);
  if (app.windows.length === 1) return { id: app.windows[0].id, wasFocused: front };
  return { id: (front ? app.windows.at(-1) : app.windows[0]).id, wasFocused: false };
}

/** The dock's saved list with one app kept or taken out. */
export function keep(items, app, on, id) {
  const is = (i) => i.type === "AppOrFile" && (i.id === app.key || belongsTo(i, app.item));
  const next = { ...items, left: [...(items.left ?? [])], center: [...(items.center ?? [])], right: [...(items.right ?? [])] };
  let found = false;
  for (const side of ["left", "center", "right"]) next[side] = next[side].flatMap((i) => {
    if (!is(i)) return [i];
    found = true;
    return on || app.windows.length ? [{ ...i, pinned: on }] : [];
  });
  if (on && !found) next.center.push({ ...app.item, id, pinned: true });
  return next;
}
const belongsTo = (a, b) => (a.umid && b.umid ? a.umid === b.umid : lower(a.path) !== "" && lower(a.path) === lower(b.path));
