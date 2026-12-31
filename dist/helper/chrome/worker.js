// Keeps other sites closed while you study, sorts tabs when you ask, and tells Find which tabs are open.
import { ask } from "./helper.js";
import { groupsFor, hostOf, isClosed } from "./rules.js";

const START = { open: null, task: "", sites: [], ok: 0, later: {}, sorted: null, covers: [], small: [] };
const state = async () => ({ ...START, ...(await chrome.storage.session.get(null)) });
const set = (what) => chrome.storage.session.set(what);
const PAGE = chrome.runtime.getURL("closed.html");
/** A tab may be gone, or being dragged. Then there is nothing to do. */
const calm = (p) => p.catch(() => undefined);

// One thing at a time, so starting and stopping quickly can't cross.
let turn = Promise.resolve();
const next = (work) => { const w = turn.then(work); turn = w.catch((e) => console.warn(e)); return w; };

// ---- closing and opening ----

async function rules(open) {
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [1, 2], addRules: open ? [
    { id: 1, priority: 1, action: { type: "block" }, condition: { regexFilter: "^https?://", resourceTypes: ["main_frame"] } },
    { id: 2, priority: 2, action: { type: "allow" }, condition: { requestDomains: open, resourceTypes: ["main_frame"] } }] : [] });
}

async function follow({ open, task, sites }) {
  const s = await state();
  if (JSON.stringify([s.task, s.sites]) !== JSON.stringify([task, sites])) await set({ task, sites });
  if (JSON.stringify(s.open) === JSON.stringify(open)) return;
  await rules(open);
  await set({ open });
  if (open && !s.open) await putAway(open);
  if (!open && s.open) await bringBack();
}

/** Nothing is closed or reloaded. What isn't for studying goes into one folded group. */
async function putAway(open) {
  const later = {};
  for (const w of await chrome.windows.getAll({ populate: true, windowTypes: ["normal"] })) {
    if (w.incognito) continue;
    const front = w.tabs.find((t) => t.active);
    if (front && isClosed(front.url, open)) await cover(front);
    const ids = w.tabs.filter((t) => t.groupId === -1 && !t.pinned && isClosed(t.url, open)).map((t) => t.id);
    if (!ids.length) continue;
    const id = await calm(chrome.tabs.group({ tabIds: ids, createProperties: { windowId: w.id } }));
    if (id === undefined) continue;
    await calm(chrome.tabGroups.update(id, { title: "Later", color: "grey", collapsed: true }));
    later[w.id] = { id, order: w.tabs.map((t) => t.id), plain: w.tabs.every((t) => t.groupId === -1) };
  }
  // A page in a window of its own can't be folded, so its window waits in the background.
  const small = [];
  for (const w of await chrome.windows.getAll({ populate: true, windowTypes: ["popup"] })) if (!w.incognito && w.state !== "minimized" && w.tabs.some((t) => isClosed(t.url, open))) { await calm(chrome.windows.update(w.id, { state: "minimized" })); small.push(w.id); }
  await set({ later, small });
}
async function bringBack() {
  const { later, covers, small } = await state();
  for (const id of small) await calm(chrome.windows.update(id, { state: "normal", focused: false }));
  for (const [w, had] of Object.entries(later)) {
    const mine = await calm(chrome.tabs.query({ groupId: had.id }));
    if (mine?.length) await calm(chrome.tabs.ungroup(mine.map((t) => t.id)));
    if (had.plain) await inOrder(Number(w), had.order);
  }
  for (const id of covers) await calm(chrome.tabs.remove(id));
  await set({ later: {}, covers: [], small: [] });
}
/** Only for a window without groups of your own, which moving tabs could break up. */
async function inOrder(windowId, order) {
  const now = await calm(chrome.tabs.query({ windowId }));
  if (!now || now.some((t) => t.groupId !== -1)) return;
  let i = 0;
  for (const id of order) if (now.some((t) => t.id === id)) await calm(chrome.tabs.move(id, { index: i++ }));
}

/** Puts a quiet page in front of a tab, which stays as it is. */
async function cover(tab) {
  const { covers } = await state(), url = `${PAGE}#${new URLSearchParams({ url: tab.url, tab: tab.id })}`;
  for (const id of covers) {
    const c = await calm(chrome.tabs.get(id));
    if (c?.windowId === tab.windowId) return calm(chrome.tabs.update(id, { url, active: true }));
  }
  const w = await calm(chrome.windows.get(tab.windowId));
  if (w && w.type !== "normal") {
    await calm(chrome.windows.update(w.id, { state: "minimized" }));
    const { small } = await state(); await set({ small: [...new Set([...small, w.id])] });
    for (const id of covers) {
      const c = await calm(chrome.tabs.get(id)), its = c && await calm(chrome.windows.get(c.windowId));
      if (its?.type === "popup") { await calm(chrome.tabs.update(id, { url })); return calm(chrome.windows.update(its.id, { focused: true })); }
    }
    const own = await calm(chrome.windows.create({ type: "popup", url, width: 720, height: 460, focused: true }));
    if (own) await set({ covers: [...covers.slice(-20), own.tabs[0].id] });
    return;
  }
  const made = await calm(chrome.tabs.create({ windowId: tab.windowId, url, active: true }));
  if (made) await set({ covers: [...covers.slice(-20), made.id] });
}
async function look(tabId) {
  const { open } = await state(), t = open && await calm(chrome.tabs.get(tabId));
  if (t?.active && !t.incognito && isClosed(t.url, open)) await cover(t);
}
chrome.tabs.onActivated.addListener(({ tabId }) => next(() => look(tabId)));
chrome.windows.onFocusChanged.addListener((id) => { if (id > 0) next(async () => { const w = await calm(chrome.windows.get(id, { populate: true })); if (w?.type !== "normal" && w?.tabs?.[0]) await look(w.tabs[0].id); }); });
/** A blocked page would show Chrome's own error. This says what is going on instead. */
chrome.webNavigation.onErrorOccurred.addListener(({ frameId, tabId, url, error }) => {
  if (frameId !== 0 || error !== "net::ERR_BLOCKED_BY_CLIENT") return;
  next(async () => { const { open } = await state(); if (isClosed(url, open)) await calm(chrome.tabs.update(tabId, { url: `${PAGE}#${new URLSearchParams({ url })}` })); });
});

// ---- sorting ----

async function sort() {
  const { sites } = await state(), done = [];
  for (const w of await chrome.windows.getAll({ populate: true, windowTypes: ["normal"] })) {
    if (w.incognito) continue;
    const ids = [];
    for (const g of groupsFor(w.tabs, sites)) {
      const id = await calm(chrome.tabs.group({ tabIds: g.ids, createProperties: { windowId: w.id } }));
      if (id === undefined) continue;
      await calm(chrome.tabGroups.update(id, { title: g.name, color: g.study ? "green" : "grey", collapsed: !w.tabs.some((t) => t.active && g.ids.includes(t.id)) && !g.study }));
      ids.push(id);
    }
    if (ids.length) done.push({ window: w.id, ids, order: w.tabs.map((t) => t.id), plain: w.tabs.every((t) => t.groupId === -1) });
  }
  // Sorting again adds to what was sorted, and going back undoes all of it.
  const { sorted } = await state();
  await set({ sorted: done.length || sorted ? [...(sorted ?? []), ...done] : null });
  return { groups: done.reduce((n, d) => n + d.ids.length, 0) };
}
async function unsort() {
  for (const d of [...((await state()).sorted ?? [])].reverse()) {
    for (const id of d.ids) { const mine = await calm(chrome.tabs.query({ groupId: id })); if (mine?.length) await calm(chrome.tabs.ungroup(mine.map((t) => t.id))); }
    if (d.plain) await inOrder(d.window, d.order);
  }
  await set({ sorted: null });
  return {};
}

chrome.runtime.onMessage.addListener((m, _from, answer) => {
  const work = { sort, unsort,
    /** Only until this session ends. */
    async allow() { const got = await ask({ do: "allow", host: hostOf(m.url) }); await follow(got); return { ok: true }; },
    async show() { const t = await calm(chrome.tabs.update(m.tab, { active: true })); if (t) { const w = await calm(chrome.windows.get(t.windowId)); await calm(chrome.windows.update(t.windowId, { ...(w?.state === "minimized" ? { state: "normal" } : {}), focused: true })); } return {}; } }[m.do];
  if (!work) return false;
  next(work).then(answer, (e) => answer({ problem: e.message }));
  return true;
});

// ---- listening to Ondah ----

let running = false, stop = null, went = [];
async function listen() {
  if (running) return;
  running = true;
  try {
    let was = 0;
    const { who = crypto.randomUUID() } = await chrome.storage.local.get("who");
    await chrome.storage.local.set({ who });
    for (;;) {
      const own = new Set((await chrome.windows.getAll()).filter((w) => w.type !== "normal").map((w) => w.id));
      const tabs = (await chrome.tabs.query({})).filter((t) => !t.incognito && !t.url.startsWith(PAGE)).map((t) => ({ id: t.id, title: t.title, url: t.url, on: t.active, own: own.has(t.windowId) }));
      stop = new AbortController();
      const sent = went.splice(0);
      let got;
      try { got = await ask({ who, was, tabs, went: sent }, stop.signal); }
      catch (e) { if (!stop.signal.aborted) throw e; went.push(...sent); await set({}); continue; }
      was = got.n;
      // Writing this down also tells Chrome that the extension is still busy.
      await set({ ok: Date.now() });
      await next(() => follow(got));
      for (const id of got.go) {
        const t = await calm(chrome.tabs.update(id, { active: true }));
        if (t) { const w = await calm(chrome.windows.get(t.windowId)); if (w?.state === "minimized") await calm(chrome.windows.update(w.id, { state: "normal" })); await calm(chrome.windows.update(t.windowId, { focused: true })); went.push(id); }
      }
      if (got.version !== chrome.runtime.getManifest().version && !got.open) {
        // Ondah was updated, and the new files are already in the folder.
        const { tried } = await chrome.storage.local.get("tried");
        if (tried !== got.version) { await chrome.storage.local.set({ tried: got.version }); return chrome.runtime.reload(); }
      }
    }
  } catch {
    // Without Ondah there is no Done button, so nothing may stay closed.
    const s = await state();
    if (s.open && Date.now() - s.ok > 60_000) await next(() => follow({ open: null, task: "", sites: s.sites }));
    setTimeout(listen, 5000);
  } finally { running = false; }
}
let soon;
const again = () => { clearTimeout(soon); soon = setTimeout(() => { stop?.abort(); listen(); }, 400); };
chrome.tabs.onUpdated.addListener((_id, c) => { if (c.title || c.url) again(); });
for (const e of [chrome.tabs.onRemoved, chrome.tabs.onActivated, chrome.tabs.onCreated]) e.addListener(again);
chrome.alarms.create("listen", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(listen);
chrome.runtime.onStartup.addListener(listen);
chrome.runtime.onInstalled.addListener(listen);
listen();
