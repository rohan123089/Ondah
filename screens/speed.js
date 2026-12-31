// Which apps have been idle long enough to run quietly. No drawing here, so it can be tested on its own.
const lower = (p) => String(p ?? "").toLowerCase();
export const pathOf = (app) => lower(app.windows[0]?.process?.path ?? app.item?.path);
/** Browsers slow their own tabs, better than anyone else could. */
export const isBrowser = (path) => /\\(?:chrome|msedge|firefox|brave|vivaldi|opera|arc)\.exe$/i.test(path);

/** Something it is doing right now, even if you aren't looking: playing, or listening through the microphone. */
export function working(app, { players = [], ins = [] }) {
  const name = lower(app.windows[0]?.appName ?? app.name), path = pathOf(app), umid = lower(app.windows[0]?.umid ?? app.item?.umid), exe = path.split("\\").at(-1).replace(/\.exe$/, "");
  const is = (x) => x && (x === name || x === umid || x === exe || x === `${exe}.exe`);
  return players.some((p) => p.playing && (is(lower(p.umid)) || is(lower(p.owner?.name)))) || ins.some((d) => (d.sessions ?? []).some((s) => !s.isSystem && (is(lower(s.name)) || app.windows.some((w) => w.process?.id === s.processId) || lower(s.appId).includes(`\\${exe}.exe`))));
}

/** `used` holds when each app was last in front. One never seen counts from now, so nothing is slowed by surprise. */
export function idleApps(apps, { used, focused, after, alone, players, ins }, now = Date.now()) {
  if (!after) return [];
  const keep = new Set(alone.map((a) => a.path)), out = [];
  for (const a of apps) {
    const path = pathOf(a);
    if (!path || !a.windows.length) continue;
    if (a.windows.some((w) => w.id === focused) || !used.has(path) || working(a, { players, ins })) { used.set(path, now); continue; }
    if (!keep.has(path) && !isBrowser(path) && now - used.get(path) >= after * 60_000) out.push(path);
  }
  return out;
}
