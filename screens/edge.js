// The bottom edge: your apps by name, and one ink drop in the corner. Both stay out of the way until you point at them.
import { h, kept } from "./tools.js";
import { click, dockApps, waiting as whoWaits } from "./dock-apps.js";
import { peek } from "./peek.js";
import { idleApps } from "./speed.js";
import { speedView } from "./speed-view.js";
import { more } from "./more.js";
import { messages } from "./messages-view.js";

const OPEN_AFTER = 220, CLOSE_AFTER = 320, PEEK_FIRST = 260, PEEK_NEXT = 110, OTHERS = "ondah others";
const minutes = (s) => { const m = Math.round(s / 60); return m >= 90 ? `${Math.round(m / 60)} hours left` : `${m} minutes left`; };

export function edge(root, place) {
  let s = { items: null, windows: [], focused: "", only: null, batteries: [], plugged: true, output: null, brightness: null, wifi: null, cable: false, online: true, radio: null, headset: "", mode: "All", notes: [], players: [], full: false };
  let panelUp = false, dockUp = false, held = false, byKeys = false, bare = kept.get("edge-bare", false), dockShown = "";
  const timers = {};

  /* ---- The corner ---- */
  const drop = h("button", { class: "drop", "aria-label": "Time, battery, Wi-Fi and sound", "aria-expanded": "false", tabindex: "-1", onclick: () => setPanel(!panelUp) });
  const time = h("b"), day = h("p", { class: "day" });
  const go = (id) => () => { setPanel(false); place.popup(id); };
  const row = (label, ...inside) => h("div", { class: "row" }, h("span", {}, label), ...inside);
  const wifi = h("button", { onclick: go("@seelen/network-popup") });
  const blue = h("button", { onclick: go("@seelen/bluetooth-popup") });
  const slider = (label, change) => h("input", { type: "range", min: 0, max: 100, step: 1, "aria-label": label, oninput: (e) => change(Number(e.target.value)) });
  const sound = slider("Sound", (v) => place.volume(v / 100)), light = slider("Brightness", (v) => place.brightness(v));
  const mute = h("button", { onclick: () => place.mute() });
  const lightRow = row("Brightness", light);
  const battery = h("span", { class: "now" });
  const batteryRow = row("Battery", battery);
  const quiet = h("button", { onclick: () => place.quiet(s.mode === "All") });
  const waiting = h("button", { onclick: () => { mail.fresh(); setView("mail"); } });
  const mail = messages({ open: place.openNote, clear: place.clearNotes, back: () => setView(""), all: go("@seelen/notifications") });
  const rest = more(place, { back: () => setView(""), leave: () => setPanel(false), popup: (id) => go(id)(), speed: () => { slow.draw(); setView("speed"); } });
  let speed = { there: false, after: 0, alone: [], slowed: [] }, devices = [];
  /** Which windows are your pages. Asked again when a browser window opens or changes its title. */
  let pages = [], pageWindows = "", pageTimer = 0;
  function lookForPages() {
    const now = JSON.stringify(s.windows.filter((w) => /\\(?:chrome|msedge|brave)\.exe$/i.test(w.process?.path ?? "")).map((w) => [w.id, w.title]).sort());
    if (now === pageWindows) return;
    pageWindows = now; clearTimeout(pageTimer);
    pageTimer = setTimeout(async () => { try { const next = (await place.pages()).pages; if (JSON.stringify(next) !== JSON.stringify(pages)) { pages = next; draw(); } } catch { pageWindows = ""; } }, 900);
  }
  // A page may have got another name or group meanwhile.
  setInterval(() => { if (s.windows.some((w) => /\\(?:chrome|msedge|brave)\.exe$/i.test(w.process?.path ?? ""))) { pageWindows = ""; lookForPages(); } }, 30_000);
  const used = new Map(), allApps = () => (s.items ? dockApps(s.items, s.windows, null, pages) : []);
  const slow = speedView(place, { back: () => setView("more"), state: () => ({ speed, apps: allApps(), players: s.players, ins: devices }), changed: (next) => { speed = next; checkIdle(); } });
  /** Once a minute, and at once when you return to an app that runs quietly. */
  async function checkIdle() {
    if (!speed.there || !s.items) return;
    const idle = idleApps(allApps(), { used, focused: s.focused, after: speed.after, alone: speed.alone, players: s.players, ins: devices });
    if (!speed.after && !speed.slowed.length) return;
    try { speed = await place.speed({ do: "idle", idle }); if (!slow.root.hidden) slow.draw(); } catch { /* the next minute tries again */ }
  }
  const askSpeed = () => place.speed().then((x) => { speed = x; checkIdle(); }, () => {});
  askSpeed(); setInterval(() => (speed.there ? checkIdle() : askSpeed()), 60_000);
  const moreButton = h("button", { onclick: () => { rest.fresh(); setView("more"); } }, "More");
  const setView = (name) => {
    const had = panel.contains(document.activeElement), from = mail.root.hidden ? moreButton : waiting;
    panel.classList.toggle("reading", Boolean(name)); mail.root.hidden = name !== "mail"; rest.root.hidden = name !== "more"; slow.root.hidden = name !== "speed";
    if (had) (name ? ({ mail, more: rest, speed: slow })[name].root.querySelector("button") : from).focus();
  };
  const plugged = h("div", { class: "row", hidden: true });
  function drawPlugged() {
    const { drives, busy, said } = rest.state, one = drives[0];
    plugged.hidden = !one && !said.words;
    plugged.replaceChildren(h("span", {}, "Drive"), said.words && (said.ok || said.id === one?.id) ? h("span", { class: `told${said.ok ? "" : " bad"}`, role: "status", title: said.words }, said.ok ? "Safe to unplug" : "Still in use")
      : h("span", { class: "what", title: one?.about }, drives.length > 1 ? `${drives.length} connected` : one?.name ?? ""),
      drives.length > 1 ? h("button", { onclick: () => moreButton.click() }, "Show") : one && h("button", { disabled: Boolean(busy), onclick: () => rest.eject(one) }, busy ? "Ejecting" : "Eject"));
  }
  rest.changed = drawPlugged;
  async function drives() { const all = await place.drives().catch(() => null); if (all) { rest.set({ drives: all }); drawPlugged(); } }
  const hide = h("button", { onclick: () => { bare = !bare; kept.set("edge-bare", bare); draw(); } });
  const panel = h("section", { class: "panel", "aria-label": "Time, battery, Wi-Fi and sound", inert: true },
    h("button", { class: "time", "aria-label": "Calendar", onclick: go("@seelen/calendar-popup") }, time), day,
    batteryRow, row("Wi-Fi", wifi), row("Bluetooth", blue), h("div", { class: "row" }, mute, sound), lightRow, plugged,
    row("Messages", h("span", { class: "two" }, quiet, waiting)),
    h("div", { class: "ends" }, h("button", { onclick: () => { setPanel(false); place.note(); } }, "Sticky note"), h("button", { onclick: go("@seelen/system-tray") }, "Hidden apps"), moreButton,
      h("button", { onclick: () => { setPanel(false); place.sleep(); } }, "Sleep"), h("button", { onclick: go("@seelen/power-menu") }, "Turn off"), hide), mail.root, rest.root, slow.root);

  /* ---- The dock ---- */
  const line = h("button", { class: "line", "aria-label": "Show your apps", tabindex: "-1", onclick: () => setDock(!dockUp) }, h("i"));
  const dock = h("nav", { class: "dock", "aria-label": "Your apps", inert: true });
  /* What is playing sits at the end of the dock. */
  const sign = (d) => { const i = h("i", { class: "sign", "aria-hidden": "true" }); i.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="${d}"/></svg>`; return i; };
  const SIGNS = { back: "M3 3h2v10H3zM13 3v10L6 8z", play: "M4 2.5v11L13.5 8z", pause: "M4 3h3v10H4zM9 3h3v10H9z", next: "M11 3h2v10h-2zM3 3v10l7-5z" };
  const press = (name, what, id) => h("button", { class: "tune", "aria-label": name, title: name, onclick: () => place.media(what, id) }, sign(SIGNS[what === "toggle" ? (name === "Pause" ? "pause" : "play") : what]));
  const player = () => s.players.find((p) => p.default) ?? s.players.find((p) => p.playing) ?? s.players[0];
  function playing() {
    const p = player();
    if (!p) return [];
    const can = p.availableControls ?? {};
    return [h("hr"), h("button", { class: "song", "aria-label": `Playing: ${p.title || p.owner?.name || "Media"}. Show the player`, onclick: () => { setDock(false); place.popup("@seelen/media-popup"); } },
      h("b", {}, p.title || p.owner?.name || "Media"), p.author && h("small", {}, p.author)),
      can.previous !== false && press("Previous", "back", p.umid), press(p.playing ? "Pause" : "Play", "toggle", p.umid), can.next !== false && press("Next", "next", p.umid)];
  }
  const seen = peek(place, { leave: () => setDock(false) });
  /* The names that don't fit wait in a list above the dock, behind one button that says how many. */
  const others = h("section", { class: "others", "aria-label": "More of your apps", inert: true });
  const othersUp = () => others.classList.contains("on");
  const othersButton = h("button", { class: "rest", "data-app": OTHERS, "aria-expanded": "false", onclick: () => setPeek(OTHERS) });
  const calling = (a) => a.windows.some((w) => w.attention && w.attention !== "None"), inFront = (a) => a.windows.some((w) => w.id === s.focused);
  let apps = [], wanted = "";
  root.replaceChildren(line, dock, others, seen.root, panel, drop);

  function drawDock() {
    apps = s.items ? dockApps(s.items, s.windows, s.only, pages) : [];
    const look = JSON.stringify([apps.map((a) => [a.key, a.name, a.item.pinned, a.windows.map((w) => [w.id, w.title, w.attention])]), s.focused, (({ umid, title, author, playing, availableControls: c } = {}) => [umid, title, author, playing, c?.previous, c?.next])(player())]);
    if (look === dockShown) return;
    dockShown = look;
    if (seen.key) seen.fresh(apps.find((a) => a.key === seen.key));
    dock.replaceChildren(h("button", { onclick: () => { setDock(false); place.home(); } }, "Home"), h("button", { onclick: () => { setDock(false); place.find(); } }, "Find"),
      apps.length > 0 && h("hr"), ...apps.map((a) => {
        return h("button", { "data-app": a.key, class: [a.windows.length && "open", inFront(a) && "front", calling(a) && "calls"].filter(Boolean).join(" "), "aria-label": `${a.name}${a.windows.length ? ", open" : ""}`,
          onclick: () => { const what = click(a, s.focused); if (what.run) place.run(a); else place.toWindow(what.id, what.wasFocused); if (a.windows.length < 2) setDock(false); },
          onauxclick: (e) => { if (e.button === 1 && a.windows[0]) place.close(a.windows[0].id); },
          oncontextmenu: (e) => { e.preventDefault(); setPeek(""); place.menu(a); } }, h("span", {}, a.name));
      }), ...playing().filter(Boolean));
    fit();
  }
  /** Names are never cut to make room. First the song gets shorter, then the apps you don't have open wait in the list. */
  function fit() {
    const names = new Map([...others.children, ...dock.children].filter((b) => b.dataset.app && b !== othersButton).map((b) => [b.dataset.app, b]));
    const all = apps.map((a) => names.get(a.key)).filter(Boolean), had = othersUp();
    othersButton.remove(); dock.classList.remove("short");
    const after = dock.querySelector(".song")?.previousElementSibling ?? null;
    for (const b of all) dock.insertBefore(b, after);
    others.replaceChildren();
    const over = () => { const last = dock.lastElementChild; return last.offsetLeft + last.offsetWidth + 8 - (innerWidth - 120); };
    if (over() > 0) dock.classList.add("short");
    if (over() > 0) {
      othersButton.textContent = `${all.length} more`; dock.insertBefore(othersButton, after);
      const gone = whoWaits(apps, all.map((b) => b.offsetWidth + 2), over(), (a) => inFront(a) || calling(a));
      others.replaceChildren(...all.filter((b) => gone.has(b.dataset.app)));
      othersButton.textContent = `${gone.size} more`;
      if (!gone.size) othersButton.remove();
    }
    if (had) { if (othersButton.isConnected) placeOthers(); else showOthers(false); }
  }
  function placeOthers() {
    const r = othersButton.getBoundingClientRect(), half = others.offsetWidth / 2;
    others.style.left = `${Math.round(Math.min(Math.max(r.left + r.width / 2, half + 12), innerWidth - half - 12) - half)}px`;
  }
  function showOthers(on) { if (on) placeOthers(); others.classList.toggle("on", on); others.inert = !on; othersButton.setAttribute("aria-expanded", String(on)); }
  addEventListener("resize", fit);
  document.fonts?.ready.then(fit);

  function draw() {
    root.classList.toggle("bare", bare);
    root.classList.toggle("full", s.full);
    const b = s.batteries[0], left = b ? Math.round(b.percentage) : 100, low = Boolean(b) && !s.plugged && left <= 20;
    root.classList.toggle("low", low);
    batteryRow.hidden = !b;
    battery.textContent = !b ? "" : low ? `${left}%, plug in soon` : s.plugged ? (left >= 99 ? "Full, plugged in" : `${left}%, charging`) : `${left}%${b.timeToEmpty > 0 && b.timeToEmpty < 172_800 ? `, ${minutes(b.timeToEmpty)}` : ""}`;
    wifi.textContent = s.wifi === false ? "Off" : s.cable ? "Using the cable" : s.online ? "Connected" : "Not connected";
    blue.textContent = s.radio === null ? "Open" : s.radio ? s.headset || "On" : "Off";
    mute.textContent = s.output?.muted ? "Muted" : "Sound";
    mute.setAttribute("aria-label", s.output?.muted ? "Turn sound back on" : "Mute");
    sound.disabled = !s.output;
    if (!held && s.output) sound.value = Math.round(s.output.volume * 100);
    lightRow.hidden = s.brightness === null;
    if (!held && s.brightness !== null) light.value = s.brightness;
    quiet.textContent = s.mode === "All" ? "On" : "Only important";
    waiting.textContent = mail.short(s.only !== null);
    hide.textContent = bare ? "Show the drop" : "Hide the drop";
    drawDock();
  }
  function tick() {
    const now = new Date();
    time.textContent = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/, "");
    day.textContent = now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    if (now.getSeconds() === 0) { mail.again(); waiting.textContent = mail.short(s.only !== null); }
  }

  function setPanel(on) {
    clearTimeout(timers.panel); timers.panel = 0;
    if (on === panelUp) return;
    panelUp = on;
    if (on) { setDock(false); tick(); setView(""); rest.calm(); drawPlugged(); drives(); mail.again(); draw(); timers.tick = setInterval(tick, 1000); } else { clearInterval(timers.tick); if (byKeys) { byKeys = false; place.typing(false); } }
    root.classList.toggle("spread", on);
    panel.inert = !on;
    drop.setAttribute("aria-expanded", String(on));
  }
  function setDock(on) {
    clearTimeout(timers.dock); timers.dock = 0;
    if (on === dockUp) return;
    dockUp = on;
    if (on) setPanel(false); else setPeek("");
    root.classList.toggle("up", on);
    dock.inert = !on;
  }
  function setPeek(key) {
    clearTimeout(timers.peek); timers.peek = 0; wanted = key;
    showOthers(key === OTHERS && othersButton.isConnected);
    const app = key && apps.find((a) => a.key === key && a.windows.length), el = app && [...dock.children].find((b) => b.dataset.app === key);
    if (!el) return seen.hide();
    const r = el.getBoundingClientRect();
    seen.show(app, r.left + r.width / 2);
  }
  /** The first look waits a little, the next ones come quickly. On the way up to a picture, crossing another name changes nothing. */
  function pointAt(key) {
    const shown = othersUp() ? OTHERS : seen.key;
    if (key === shown) { clearTimeout(timers.peek); timers.peek = 0; wanted = key; }
    else if (key !== wanted || !timers.peek) { clearTimeout(timers.peek); wanted = key; timers.peek = setTimeout(() => setPeek(key), !key ? CLOSE_AFTER : shown ? PEEK_NEXT : PEEK_FIRST); }
  }
  // Only what stays put opens or closes it, so passing by does nothing.
  function later(name, want, is, set) {
    if (want === is) { clearTimeout(timers[name]); timers[name] = 0; }
    else if (!timers[name]) timers[name] = setTimeout(() => { timers[name] = 0; set(want); }, want ? OPEN_AFTER : CLOSE_AFTER);
  }
  const inside = (el, x, y, more = 0) => { const r = el.getBoundingClientRect(); return x >= r.left - more && x <= r.right + more && y >= r.top - more && y <= r.bottom + more; };

  /** Where the mouse is, seen from this window. Says whether it is on something of ours. */
  function mouse(x, y) {
    if (held) return true;
    const W = innerWidth, H = innerHeight, near = bare ? 5 : 40;
    const here = x >= 0 && x <= W && y >= 0 && y <= H + 1;
    if (s.full) { setPanel(false); setDock(false); return false; }
    if (!byKeys) later("panel", here && (panelUp ? inside(panel, x, y, 20) : x >= W - near && y >= H - near), panelUp, setPanel);
    const d = dock.getBoundingClientRect();
    later("dock", here && !panelUp && (dockUp ? (seen.key && inside(seen.root, x, y, 18)) || (othersUp() && inside(others, x, y, 18)) || x >= d.left - 24 && x <= d.right + 24 && y >= H - d.height - 40 : (y >= H - 3 && x > W * 0.2 && x < W * 0.8) || (!bare && inside(line, x, y))), dockUp, setDock);
    const at = here && document.elementFromPoint(x, Math.min(y, H - 1));
    if (dockUp) { const name = at && at.closest?.("[data-app]")?.dataset.app; pointAt(name === OTHERS || (othersUp() && inside(others, x, y, 18)) ? OTHERS : name && apps.find((a) => a.key === name)?.windows.length ? name : seen.key && inside(seen.root, x, y, 18) ? seen.key : ""); }
    return Boolean(at && at !== root && root.contains(at));
  }

  root.addEventListener("pointerdown", (e) => { if (e.target.type === "range") held = true; });
  for (const e of ["pointerup", "pointercancel"]) addEventListener(e, () => { held = false; });
  addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { setPeek(""); setPanel(false); setDock(false); } });
  draw(); tick();
  return {
    mouse,
    speed: () => speed, leaveAlone: (app, on) => slow.alone((app.windows[0]?.process?.path ?? app.item.path ?? "").toLowerCase(), app.name, on),
    set(next) { s = { ...s, ...next }; if (next.notes) mail.set(next.notes); if (next.rest) rest.set(next.rest); if (next.rest?.ins) devices = next.rest.ins; if (next.windows) lookForPages();
      if ("focused" in next && speed.after) { const now = s.windows.find((w) => w.id === s.focused)?.process?.path?.toLowerCase(); if (now) { used.set(now, Date.now()); if (speed.slowed.includes(now)) checkIdle(); } }
      if (s.full) { setPanel(false); setDock(false); } draw(); },
    /** From its shortcut, so the keyboard goes along. */
    async keys() { if (panelUp) return setPanel(false); if (s.full) return; byKeys = true; setPanel(true); await place.typing(true); panel.querySelector("button")?.focus(); },
  };
}
