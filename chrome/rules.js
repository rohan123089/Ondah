// What belongs where. No Chrome in here, so it can be tested on its own.
export const hostOf = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, "") : ""; } catch { return ""; } };
export const within = (host, sites) => sites.some((s) => host === s || host.endsWith(`.${s}`));
/** `open` is the list of sites that may open now, or null when nothing is closed. Chrome's own pages always open. */
export const isClosed = (url, open) => { const host = hostOf(url); return Boolean(open && host && !within(host, open)); };

function nameOf(host, sites) {
  const own = sites.find((s) => within(host, [s.host]));
  if (own) return own.name;
  const p = host.split("."), short = p.length > 2 && p.at(-2).length < 4 && p.at(-1).length < 3 ? p.at(-3) : p.at(-2) ?? p[0];
  return short.charAt(0).toUpperCase() + short.slice(1);
}
/** Study sites together, then every site with two tabs or more. Pinned tabs and groups you made yourself stay as they are. */
export function groupsFor(tabs, sites) {
  const by = new Map(), study = sites.filter((s) => s.study).map((s) => s.host);
  for (const t of tabs) {
    const host = hostOf(t.url);
    if (!host || t.pinned || t.groupId !== -1) continue;
    const forStudy = within(host, study), name = forStudy ? "Study" : nameOf(host, sites), key = `${forStudy}|${name}`;
    by.set(key, { name, study: forStudy, ids: [...(by.get(key)?.ids ?? []), t.id] });
  }
  return [...by.values()].filter((g) => g.study || g.ids.length > 1).sort((a, b) => b.study - a.study);
}
const DAY = 86_400_000;
/** Tabs nobody looked at for three days. Never one that is pinned, plays, is in front, or belongs to studying. */
export function oldTabs(tabs, sites, ours, now) {
  const study = sites.filter((s) => s.study).map((s) => s.host);
  return tabs.filter((t) => hostOf(t.url) && !t.incognito && !t.pinned && !t.active && !t.audible && (t.groupId === -1 || ours.includes(t.groupId)) && !within(hostOf(t.url), study) && t.lastAccessed && now - t.lastAccessed > 3 * DAY);
}
