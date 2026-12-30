// How the screens sit inside Seelen.
import { invoke, SeelenCommand, SeelenEvent, subscribe, Widget } from "@seelen-ui/lib";

const primary = (all) => all.find((m) => m.is_primary ?? m.isPrimary) ?? all[0];

const poke = (name) => invoke(SeelenCommand.TriggerWidget, { payload: { id: `@ondah/${name}` } }).catch(console.error);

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
export async function asPopup(start) {
  const widget = Widget.self;
  const root = document.getElementById("ondah");
  await widget.init({ autoSizeByContent: root, closeOnHide: false });
  const box = start({ hide: () => widget.hide(), fit() {} });
  widget.onVisibilityChange((visible) => { if (visible) setTimeout(() => box.start(), 30); });
  // In the middle of the screen the mouse is on, a little above halfway.
  widget.onTrigger(async () => {
    const [x, y] = await invoke(SeelenCommand.GetMousePosition);
    const all = await invoke(SeelenCommand.SystemGetMonitors);
    const { rect: r } = all.find((m) => x >= m.rect.left && x < m.rect.right && y >= m.rect.top && y < m.rect.bottom) ?? primary(all);
    await widget.adjustAndSetPosition(Math.round((r.left + r.right) / 2), Math.round(r.top + (r.bottom - r.top) * 0.28), "Center", "Start");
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
  widget.onTrigger(() => screen.load());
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
