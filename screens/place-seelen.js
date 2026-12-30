// How the screens sit inside Seelen.
import { invoke, SeelenCommand, SeelenEvent, subscribe, Widget } from "@seelen-ui/lib";
import { ask } from "./tools.js";

const primary = (all) => all.find((m) => m.is_primary ?? m.isPrimary) ?? all[0];

const poke = (name) => invoke(SeelenCommand.TriggerWidget, { payload: { id: `@ondah/${name}` } }).catch(console.error);

const studyingNow = () => ask("GET", "/study").then((s) => s.on, () => false);

/** What Find and All windows may do. Seelen asks you once for each kind. */
const settingsOf = () => invoke(SeelenCommand.StateGetSettings);
const WM = "@seelen/window-manager";
const reach = {
  async open() {
    const [windows, items, settings] = await Promise.all([invoke(SeelenCommand.GetUserAppWindows), invoke(SeelenCommand.GetStartMenuItems), settingsOf()]);
    const apps = new Map();
    for (const i of items) { const name = i.display_name ?? i.displayName; if (name && !apps.has(name) && !/^uninstall\b/i.test(name)) apps.set(name, { name, path: i.umid ? `shell:AppsFolder\\${i.umid}` : i.path }); }
    return { windows: [...windows].sort((a, b) => b.lastForegroundAt - a.lastForegroundAt), apps: [...apps.values()], tidy: Boolean(settings.byWidget?.[WM]?.enabled) };
  },
  toWindow: (id) => invoke(SeelenCommand.WegToggleWindowState, { id, wasFocused: false }),
  toApp: (app) => invoke(SeelenCommand.OpenFile, { path: app.path }),
  toSite: (url) => void window.open(url, "_blank", "noopener"),
  toSpace: (id) => invoke(SeelenCommand.SwitchWorkspace, { workspaceId: id }),
  close: (id) => invoke(SeelenCommand.WegCloseApp, { id }),
  showHome: () => invoke(SeelenCommand.ShowDesktop),
  quit: () => invoke(SeelenCommand.AppExit),
  memo: (text) => invoke(SeelenCommand.TriggerWidget, { payload: { id: "@ondah/memo", customArgs: { text } } }),
  /** Goes to the space called AI, made the first time, and opens T3 Code there. */
  async ai(app, open) {
    const [desk, monitors] = await Promise.all([spaces(), invoke(SeelenCommand.SystemGetMonitors)]);
    const there = desk.flatMap((m) => m.all).find((w) => w.name === "AI");
    if (there) await invoke(SeelenCommand.SwitchWorkspace, { workspaceId: there.id });
    else {
      const made = await invoke(SeelenCommand.CreateWorkspace, { monitorId: primary(monitors).id });
      await invoke(SeelenCommand.RenameWorkspace, { workspaceId: made, name: "AI" });
    }
    if (open) await reach.toWindow(open.id);
    else if (app) await reach.toApp(app);
  },
  /** Turns Seelen's own window manager on, and off again. */
  async tidy() {
    const settings = await settingsOf();
    settings.byWidget[WM] = { ...settings.byWidget[WM], enabled: !settings.byWidget[WM]?.enabled };
    await invoke(SeelenCommand.StateWriteSettings, { settings });
  },
};

/** Home fills the main screen, behind every window. */
export async function onDesktop(start) {
  // First of all, so nothing that goes wrong with the window can keep Home empty.
  const screen = start({ poke });
  const widget = Widget.self;
  widget.onTrigger(() => screen.load());
  await widget.init({ saveAndRestoreLastRect: false });
  const fill = async (all) => { const m = primary(all); if (m) await widget.setPosition(m.rect); };
  await fill(await invoke(SeelenCommand.SystemGetMonitors));
  // Seelen's desktop widgets can't be typed in unless asked for. It stays behind the windows either way.
  await widget.window.setFocusable(true).catch(console.error);
  await widget.ready();
  subscribe(SeelenEvent.SystemMonitorsChanged, ({ payload }) => fill(payload)).catch(console.error);
}

/** Memo opens over everything with its shortcut, and closes on Escape or when you click away. */
export async function asPopup(start, { down = 0.28 } = {}) {
  const widget = Widget.self;
  const root = document.getElementById("ondah");
  await widget.init({ autoSizeByContent: root, closeOnHide: false });
  const box = start({ hide: () => widget.hide(), fit() {}, poke, ...reach });
  widget.onVisibilityChange((visible) => { if (visible) setTimeout(() => box.start(), 30); });
  // In the middle of the screen the mouse is on, a little above halfway.
  widget.onTrigger(async ({ customArgs } = {}) => {
    if (customArgs?.text) box.fill?.(customArgs.text);
    const [x, y] = await invoke(SeelenCommand.GetMousePosition);
    const all = await invoke(SeelenCommand.SystemGetMonitors);
    const { rect: r } = all.find((m) => x >= m.rect.left && x < m.rect.right && y >= m.rect.top && y < m.rect.bottom) ?? primary(all);
    await widget.adjustAndSetPosition(Math.round((r.left + r.right) / 2), Math.round(r.top + (r.bottom - r.top) * down), "Center", "Start");
  });
  await widget.ready({ show: false });
}

/**
 * The study bar and the sticky notes: small, on top, and only as big as what they show, so clicks beside them reach your app.
 * They stay out of shared screens, and step aside for anything that fills the screen.
 */
export async function onTop(start, { at }) {
  const widget = Widget.self;
  const root = document.getElementById("ondah");
  await widget.init({ autoSizeByContent: root, saveAndRestoreLastRect: false });
  await widget.window.setContentProtected(true).catch(console.error);

  let wanted = false, full = false, there = false;
  async function settle() {
    if (wanted && !full && !there) { there = true; await put(); await widget.show(); }
    else if ((!wanted || full) && there) { there = false; await widget.hide(); }
  }
  /** Just under Seelen's bar, on the main screen. */
  async function put() {
    const { rect: r, scaleFactor, scale_factor } = primary(await invoke(SeelenCommand.SystemGetMonitors));
    const scale = scaleFactor ?? scale_factor ?? 1;
    const wide = at === "center" ? [(r.left + r.right) / 2, "Center"] : [r.left + 120 * scale, "Start"];
    await widget.adjustAndSetPosition(Math.round(wide[0]), Math.round(r.top + 30 * scale), wide[1], "Start");
  }
  const place = {
    poke, fit() {}, openMemo: () => poke("memo"), study,
    show() { wanted = true; settle(); }, hide() { wanted = false; settle(); },
    async typing(on) { await widget.window.setFocusable(on).catch(console.error); if (on) await widget.focus(); },
  };
  const screen = start(place);
  // Its own width decides where the middle is.
  let wide = 0;
  new ResizeObserver(() => { if (at === "center" && root.offsetWidth !== wide) { wide = root.offsetWidth; setTimeout(() => { if (there) put(); }, 80); } }).observe(root);
  widget.onTrigger(() => { screen.load(); screen.ask?.(); });
  await widget.ready({ show: false });
  subscribe(SeelenEvent.GlobalFocusChanged, ({ payload }) => { full = Boolean(payload.isFullscreened ?? payload.is_fullscreened); settle(); }).catch(console.error);
  subscribe(SeelenEvent.SystemMonitorsChanged, () => { if (there) put(); }).catch(console.error);
}

/**
 * Studying: only messages from your priority list, and the space called Study on every screen. What was there before is written
 * down first, so it can always be put back, even after Seelen restarted in between.
 */
let turn = Promise.resolve();
const study = (on) => (turn = turn.then(() => (on ? enter() : leave())).catch(console.error));
const before = { get() { try { return JSON.parse(localStorage.getItem("ondah-before")); } catch { return null; } }, set(v) { localStorage.setItem("ondah-before", JSON.stringify(v)); } };
const spaces = async () => Object.entries((await invoke(SeelenCommand.StateGetVirtualDesktops)).monitors).map(([id, m]) => ({ id, active: m.active_workspace ?? m.activeWorkspace, all: m.workspaces.flat() }));
const each = async (jobs) => { for (const job of jobs) await job().catch(console.error); };

async function enter() {
  if (before.get()) return;
  const now = await spaces();
  before.set({ mode: await invoke(SeelenCommand.GetNotificationsMode), active: now.map((m) => [m.id, m.active]) });
  await each([
    () => invoke(SeelenCommand.SetNotificationsMode, { mode: "PriorityOnly" }),
    ...now.map((m) => async () => {
      const there = m.all.find((w) => w.name === "Study");
      if (there) return invoke(SeelenCommand.SwitchWorkspace, { workspaceId: there.id });
      // Seelen goes to a new space by itself.
      const made = await invoke(SeelenCommand.CreateWorkspace, { monitorId: m.id });
      await invoke(SeelenCommand.RenameWorkspace, { workspaceId: made, name: "Study" });
    }),
  ]);
}
async function leave() {
  const was = before.get();
  if (!was) return;
  const now = await spaces();
  await each([
    () => invoke(SeelenCommand.SetNotificationsMode, { mode: was.mode }),
    ...was.active.filter(([id, space]) => now.find((m) => m.id === id)?.all.some((w) => w.id === space)).map(([, space]) => () => invoke(SeelenCommand.SwitchWorkspace, { workspaceId: space })),
  ]);
  before.set(null);
}

/** All windows fills the screen the mouse is on. The same shortcut closes it. */
export async function asScreen(start) {
  const widget = Widget.self;
  await widget.init({ saveAndRestoreLastRect: false });
  let there = false, soon = 0;
  const hide = () => { there = false; return widget.hide(); };
  const screen = start({
    hide, ...reach,
    async shelves() {
      const [desk, windows, pictures, monitors] = await Promise.all([invoke(SeelenCommand.StateGetVirtualDesktops), invoke(SeelenCommand.GetUserAppWindows), invoke(SeelenCommand.GetUserAppWindowsPreviews), invoke(SeelenCommand.SystemGetMonitors)]);
      const byId = new Map(windows.map((w) => [w.id, w]));
      const order = [...monitors].sort((a, b) => Number(b === primary(monitors)) - Number(a === primary(monitors)));
      const shelves = order.flatMap((m, screenAt) => (desk.monitors[m.id]?.workspaces.flat() ?? []).map((space, i) => ({
        id: space.id, study: space.name === "Study", active: space.id === (desk.monitors[m.id].active_workspace ?? desk.monitors[m.id].activeWorkspace),
        name: `${space.name || `Space ${i + 1}`}${order.length > 1 ? `, ${screenAt ? (order.length > 2 ? `screen ${screenAt + 1}` : "other screen") : "main screen"}` : ""}`,
        windows: space.windows.map((id) => byId.get(id)).filter(Boolean).sort((a, b) => b.lastForegroundAt - a.lastForegroundAt).map((w) => {
          const p = pictures[w.id], r = w.rect;
          const shape = p ? p.width / p.height : r ? (r.right - r.left) / (r.bottom - r.top) : 1.6;
          return { id: String(w.id), title: w.title || w.appName, app: w.appName, shape: Math.min(Math.max(shape || 1.6, 0.6), 2.4).toFixed(3), picture: p ? `data:image/webp;base64,${p.data}` : "" };
        }),
      })));
      return { shelves, studying: await studyingNow() };
    },
  });
  widget.onTrigger(async () => {
    if (there) return hide();
    there = true;
    const [x, y] = await invoke(SeelenCommand.GetMousePosition);
    const all = await invoke(SeelenCommand.SystemGetMonitors);
    const m = all.find(({ rect: r }) => x >= r.left && x < r.right && y >= r.top && y < r.bottom) ?? primary(all);
    await widget.setPosition(m.rect);
    await screen.start();
    await widget.window.setFocusable(true).catch(console.error);
    await widget.show();
    await widget.focus();
    screen.focus?.();
  });
  await widget.ready({ show: false });
  const fresh = () => { if (there) { clearTimeout(soon); soon = setTimeout(() => there && screen.fresh(), 120); } };
  for (const e of [SeelenEvent.UserAppWindowsChanged, SeelenEvent.UserAppWindowsPreviewsChanged, SeelenEvent.VirtualDesktopsChanged]) subscribe(e, fresh).catch(console.error);
}
