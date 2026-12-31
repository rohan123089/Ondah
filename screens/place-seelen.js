// How the screens sit inside Seelen.
import { invoke, SeelenCommand, SeelenEvent, subscribe, Widget } from "@seelen-ui/lib";
import { emit } from "@tauri-apps/api/event";
import { keep } from "./dock-apps.js";
import { pathOf } from "./speed.js";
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
  runWindows: (program) => { const [p, ...args] = program.split(" "); return invoke(SeelenCommand.Run, { program: p, args: args.length ? args.join(" ") : null, workingDir: null, elevated: false }); },
  toSite: (url) => void window.open(url, "_blank", "noopener"),
  toSpace: (id) => invoke(SeelenCommand.SwitchWorkspace, { workspaceId: id }),
  close: (id) => invoke(SeelenCommand.WegCloseApp, { id }),
  showHome: () => invoke(SeelenCommand.ShowDesktop),
  /** Home, with one of its views open. */
  async homeAt(view) { await invoke(SeelenCommand.ShowDesktop); await invoke(SeelenCommand.TriggerWidget, { payload: { id: "@ondah/home", customArgs: { view } } }); },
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
  const screen = start({ poke, apps: async () => (await reach.open()).apps, toApp: reach.toApp });
  const widget = Widget.self;
  widget.onTrigger(({ customArgs } = {}) => { screen.load(); if (customArgs?.view) screen.go(customArgs.view); });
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
  // In the middle of the screen the mouse is on, a little above halfway. Seelen's library puts it away when the key comes again.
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
  /** Notes hang from the top edge. The study clock sits at the bottom, beside the ink drop. */
  async function put() {
    const { rect: r, scaleFactor, scale_factor } = primary(await invoke(SeelenCommand.SystemGetMonitors));
    const scale = scaleFactor ?? scale_factor ?? 1;
    if (at === "corner") await widget.adjustAndSetPosition(Math.round(r.right - 40 * scale), Math.round(r.bottom), "End", "End");
    else await widget.adjustAndSetPosition(Math.round(r.left + 120 * scale), Math.round(r.top), "Start", "Start");
  }
  const place = {
    poke, fit() {}, openMemo: () => poke("memo"), study,
    show() { wanted = true; settle(); }, hide() { wanted = false; settle(); },
    async typing(on) { if (on) { wanted = true; await settle(); } await widget.window.setFocusable(on).catch(console.error); if (on) await widget.focus(); },
  };
  const screen = start(place);
  // It grows to the left, away from the corner.
  let wide = 0;
  new ResizeObserver(() => { if (at === "corner" && root.offsetWidth !== wide) { wide = root.offsetWidth; setTimeout(() => { if (there) put(); }, 20); } }).observe(root);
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
    toPages: () => ask("POST", "/apps", { start: "@pages" }),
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
          return { id: String(w.id), title: w.title || w.appName, app: w.appName, umid: w.umid, process: w.process, shape: Math.min(Math.max(shape || 1.6, 0.6), 2.4).toFixed(3), picture: p ? `data:image/webp;base64,${p.data}` : "" };
        }),
      })));
      return { shelves, studying: await studyingNow(), pages: await ask("GET", "/pages").then((g) => g.pages, () => []) };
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

/**
 * The dock and the ink drop share one see-through window along the bottom of the screen the mouse is on. Clicks go through it
 * everywhere but on the dock and the drop themselves, and it reserves no space.
 */
export async function alongTheBottom(start) {
  const TALL = 520;
  const widget = Widget.self;
  await widget.init({ saveAndRestoreLastRect: false });
  await widget.window.setFocusable(false).catch(console.error);
  let monitors = await invoke(SeelenCommand.SystemGetMonitors), on = primary(monitors), rect, through = null, windows = [], items = null, menuFor = null, sent = 0;
  const pass = async (yes) => { if (yes !== through) { through = yes; await widget.window.setIgnoreCursorEvents(yes).catch(console.error); } };
  async function put() {
    const r = on.rect, scale = on.scaleFactor ?? on.scale_factor ?? 1;
    rect = { left: r.left, right: r.right, bottom: r.bottom, top: Math.max(r.top, r.bottom - Math.round(TALL * scale)) };
    await widget.setPosition(rect);
  }
  const say = (cmd, args) => invoke(cmd, args).catch((e) => { console.error(e); return null; });
  const done = (cmd, args) => invoke(cmd, args).then(() => true, (e) => { console.warn(e); return false; });
  let output = null;
  const place = {
    toWindow: (id, wasFocused) => say(SeelenCommand.WegToggleWindowState, { id, wasFocused }),
    close: (id) => say(SeelenCommand.WegCloseApp, { id }),
    pictures: () => say(SeelenCommand.GetUserAppWindowsPreviews),
    live: (session, targets) => invoke(SeelenCommand.UpdateWindowPreviews, { session, targets, opacity: 255 }).then((r) => r.live, () => null),
    dark: (session) => invoke(SeelenCommand.ClearWindowPreviews, { session }).catch(() => {}),
    run: ({ item }) => say(SeelenCommand.Run, item.relaunch ? { program: item.relaunch.command, args: item.relaunch.args, workingDir: item.relaunch.workingDir, elevated: false }
      : { program: item.umid ? `shell:AppsFolder\\${item.umid}` : item.path, args: null, workingDir: null, elevated: false }),
    home: () => say(SeelenCommand.ShowDesktop),
    settings: () => { say(SeelenCommand.ShowDesktop); say(SeelenCommand.TriggerWidget, { payload: { id: "@ondah/home", customArgs: { view: "settings" } } }); },
    find: () => poke("find"), note: () => poke("notes"), sleep: () => say(SeelenCommand.Suspend),
    popup(id) { const gap = Math.round(12 * (on.scaleFactor ?? on.scale_factor ?? 1)); return say(SeelenCommand.TriggerWidget, { payload: { id, monitorId: null, desiredPosition: { x: on.rect.right - gap, y: on.rect.bottom - gap }, alignX: "End", alignY: "End" } }); },
    media: (what, id) => say({ back: SeelenCommand.MediaPrev, toggle: SeelenCommand.MediaTogglePlayPause, next: SeelenCommand.MediaNext }[what], { id }),
    quiet: (yes) => say(SeelenCommand.SetNotificationsMode, { mode: yes ? "PriorityOnly" : "All" }),
    start: (program) => say(SeelenCommand.Run, { program, args: null, workingDir: null, elevated: false }),
    /** Windows' own list of what can be taken out, for anything that isn't a drive. */
    hardware: () => say(SeelenCommand.Run, { program: "rundll32.exe", args: "shell32.dll,Control_RunDLL hotplug.dll", workingDir: null, elevated: false }),
    drives: async () => (await ask("GET", "/devices")).drives, eject: async (id) => (await ask("POST", "/devices", { eject: id })).how,
    update: (what) => (what === "look" ? ask("GET", "/update") : ask("POST", "/update", { do: what }, 180_000)),
    unpair: (id) => say(SeelenCommand.DisconnectBluetoothDevice, { id }), radio: (kind, enabled) => say(SeelenCommand.SetRadioState, { kind, enabled }), hotspot: (enabled) => say(SeelenCommand.SetNetworkHotspotState, { enabled }),
    async useDevice(id) { for (const role of ["multimedia", "console"]) await say(SeelenCommand.MediaSetDefaultDevice, { id, role }); }, muteDevice: (deviceId) => say(SeelenCommand.MediaToggleMute, { deviceId, sessionId: null }),
    pages: () => ask("GET", "/pages"),
    speed: (body) => (body ? ask("POST", "/speed", body, 40_000) : ask("GET", "/speed")),
    /** Opens the app at that message. Windows then takes the message away. */
    openNote: (n) => done(SeelenCommand.ActivateNotification, { id: n.id, umid: n.appUmid, args: n.content["@launch"] ?? "", activationType: n.content["@activationType"], inputData: {} }),
    async clearNotes(ids) { const all = await Promise.all(ids.map((id) => done(SeelenCommand.NotificationsClose, { id }))); return all.every(Boolean); },
    mute: () => output && say(SeelenCommand.MediaToggleMute, { deviceId: output.id, sessionId: null }),
    // A slider sends many values. The laptop gets at most ten a second, and always the last one.
    volume: slowly((level) => output && say(SeelenCommand.SetVolumeLevel, { deviceId: output.id, sessionId: null, level })),
    brightness: slowly((value) => say(SeelenCommand.SetMonitorBrightness, { id: on.id, brightness: value })),
    async typing(yes) { await widget.window.setFocusable(yes).catch(console.error); if (yes) await widget.focus(); },
    /** Seelen's own right-click menu, with our choices in it. */
    menu(app) {
      menuFor = app;
      const n = app.windows.length, item = (key, label, icon, danger) => ({ type: "Item", key, label, icon, danger, callbackEvent: "ondah::dock" });
      say(SeelenCommand.TriggerContextMenu, { forwardTo: null, menu: { identifier: crypto.randomUUID(), alignX: "Center", alignY: "End", items: [
        item("run", n ? `Open ${app.name} again` : `Open ${app.name}`, "IoOpenOutline"),
        ...(app.item.preventPinning ? [] : [app.item.pinned ? item("drop", "Take out of the dock", "RiUnpinLine") : item("keep", "Keep in the dock", "RiPushpinLine")]),
        ...(n ? [{ type: "Separator" }, item("close", n > 1 ? `Close all ${n} windows` : "Close", "BiWindowClose"), ...(speed().alone.some((a) => a.path === pathOf(app)) ? [] : [item("quit", "Quit, nothing left running", "MdOutlineDangerous", true)])] : []),
        ...(pathOf(app) ? [speed().alone.some((a) => a.path === pathOf(app)) ? item("touch", "Stop leaving it alone", "RiLockUnlockLine") : item("alone", "Leave alone: never slow or quit it", "RiLockLine")] : []),
      ] } });
    },
  };
  const screen = start(place);
  const speed = () => screen.speed();
  /** Asks its windows to close first, so nothing unsaved is lost. Then what is left of it in the background ends too. */
  async function quit(app) {
    const path = pathOf(app), still = () => windows.filter((w) => app.windows.some((x) => x.id === w.id));
    for (const w of app.windows) place.close(w.id);
    for (let i = 0; i < 40 && still().length; i++) await new Promise((r) => setTimeout(r, 250));
    // It is asking something, such as whether to save. That goes first.
    if (still().length) return place.toWindow(still()[0].id, false);
    await new Promise((r) => setTimeout(r, 1500));
    // Another window of the same program still needs it, such as a web page in a window of its own.
    if (path && !windows.some((w) => w.process?.path?.toLowerCase() === path)) await place.speed({ do: "end", path }).catch((e) => console.warn(e.message));
  }

  await widget.webview.listen("ondah::dock", async ({ payload: { key } }) => {
    const app = menuFor;
    if (!app) return;
    if (key === "run") return place.run(app);
    if (key === "close") return void app.windows.forEach((w) => place.close(w.id));
    if (key === "alone" || key === "touch") return screen.leaveAlone(app, key === "alone");
    if (key === "quit") return void quit(app);
    const next = keep(await invoke(SeelenCommand.StateGetWegItems), app, key === "keep", crypto.randomUUID());
    try { await invoke(SeelenCommand.StateWriteWegItems, { items: next }); } catch (e) { return console.error(e); }
    items = next; screen.set({ items });
    // Seelen's own dock keeps the same list in its head, and would write its old one back.
    const cut = (n) => ({ id: `hardcoded-separator-${n}`, type: "Separator" });
    await emit("hidden::sync-dock-items", { source: "ondah", state: { isReorderDisabled: next.isReorderDisabled, items: [...next.left, cut(1), ...next.center, cut(2), ...next.right] } }).catch(console.error);
  });

  const isFull = () => { const top = windows.filter((w) => w.monitor === on.id && !w.isIconic).sort((a, b) => b.lastForegroundAt - a.lastForegroundAt)[0]; return Boolean(top?.isFullscreen); };
  const own = () => { const m = monitors.find((x) => x.id === on.id); return m?.brightness ?? null; };
  const adapters = (all) => { const it = all.find((a) => a.isDefault); return { cable: Boolean(it) && it.type !== "IEEE80211" && it.status !== "Down" && it.isPhysical !== false }; };
  const radios = (all) => ({ wifi: all.find((r) => r.kind === "WiFi")?.isEnabled ?? null, radio: all.find((r) => r.kind === "Bluetooth")?.isEnabled ?? null, rest: { radios: all } });
  const sound = ([ins, outs]) => { output = outs.find((o) => o.isDefaultMultimedia) ?? null; return { output, rest: { ins, outs } }; };
  const study = (desk) => { const m = desk.monitors[on.id], here = m?.workspaces.flat().find((w) => w.id === (m.active_workspace ?? m.activeWorkspace)); return { only: here?.name === "Study" ? new Set(here.windows) : null }; };
  const opened = (all) => { windows = all; return { windows, full: isFull() }; };
  let desk = null;
  // What it shows: asked for once, then kept fresh by Seelen itself. One part failing leaves the rest working.
  const parts = [
    [SeelenCommand.GetUserAppWindows, SeelenEvent.UserAppWindowsChanged, opened],
    [SeelenCommand.StateGetVirtualDesktops, SeelenEvent.VirtualDesktopsChanged, (d) => { desk = d; return study(d); }],
    [SeelenCommand.StateGetWegItems, SeelenEvent.WegItemsChanged, (i) => { items = i; return { items }; }],
    [SeelenCommand.GetFocusedApp, SeelenEvent.GlobalFocusChanged, (f) => ({ focused: f.id })],
    [SeelenCommand.GetBatteries, SeelenEvent.BatteriesStatus, (batteries) => ({ batteries })],
    [SeelenCommand.GetPowerStatus, SeelenEvent.PowerStatus, (p) => ({ plugged: p.acLineStatus === 1 })],
    [SeelenCommand.GetMediaDevices, SeelenEvent.MediaDevices, sound],
    [SeelenCommand.GetMediaSessions, SeelenEvent.MediaSessions, (players) => ({ players })],
    [SeelenCommand.GetNetworkAdapters, SeelenEvent.NetworkAdapters, adapters],
    [SeelenCommand.GetNetworkInternetConnection, SeelenEvent.NetworkInternetConnection, (online) => ({ online })],
    [SeelenCommand.GetRadios, SeelenEvent.RadiosChanged, radios],
    [SeelenCommand.GetBluetoothDevices, SeelenEvent.BluetoothDevicesChanged, (all) => ({ headset: all.filter((d) => d.connected).map((d) => d.name)[0] ?? "", rest: { blue: all.filter((d) => d.connected) } })],
    [SeelenCommand.GetNetworkHotspot, SeelenEvent.NetworkHotspotChanged, (spot) => ({ rest: { spot } })],
    [SeelenCommand.GetNotificationsMode, SeelenEvent.NotificationsModeChanged, (mode) => ({ mode })],
    [SeelenCommand.GetNotifications, SeelenEvent.Notifications, (notes) => ({ notes })],
  ];
  for (const [ask, changed, read] of parts) {
    // An answer that comes after a newer change is old, so it is dropped.
    let newer = false;
    const take = (value) => { try { screen.set(read(value)); } catch (e) { console.error(changed, e); } };
    subscribe(changed, ({ payload }) => { newer = true; take(payload); }).catch(console.error);
    invoke(ask).then((v) => { if (!newer) take(v); }).catch((e) => console.error(ask, e));
  }
  screen.set({ brightness: own() });
  await put();
  await pass(true);
  await widget.ready();

  subscribe(SeelenEvent.SystemMonitorsChanged, async ({ payload }) => { monitors = payload; on = monitors.find((m) => m.id === on.id) ?? primary(monitors); screen.set({ brightness: own(), full: isFull() }); await put(); }).catch(console.error);
  async function mouse([x, y]) {
    const n = ++sent;
    const { left, right, top, bottom } = on.rect;
    if (x < left || x >= right || y < top || y >= bottom) {
      const next = monitors.find(({ rect: r }) => x >= r.left && x < r.right && y >= r.top && y < r.bottom);
      if (next && next.id !== on.id) { on = next; screen.set({ brightness: own(), full: isFull(), ...(desk ? study(desk) : {}) }); await put(); if (n !== sent) return; }
    }
    const ratio = globalThis.devicePixelRatio || 1;
    await pass(!screen.mouse((x - rect.left) / ratio, (y - rect.top) / ratio));
  }
  subscribe(SeelenEvent.GlobalMouseMove, ({ payload }) => mouse(payload)).catch(console.error);
  widget.onTrigger(() => screen.keys());
}

function slowly(act, gap = 100) {
  let next, timer = 0, last = 0;
  return (value) => {
    next = value;
    if (!timer) timer = setTimeout(() => { timer = 0; last = Date.now(); act(next); }, Math.max(0, gap - (Date.now() - last)));
  };
}
