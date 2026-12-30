// How the screens sit inside Seelen.
import { invoke, SeelenCommand, SeelenEvent, subscribe, Widget } from "@seelen-ui/lib";

const primary = (all) => all.find((m) => m.is_primary ?? m.isPrimary) ?? all[0];

/** Home fills the main screen, behind every window. */
export async function onDesktop(start) {
  // First of all, so nothing that goes wrong with the window can keep Home empty.
  start();
  const widget = Widget.self;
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
