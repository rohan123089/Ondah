// screens/tools.js
function h(tag, props = {}, ...inside) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === void 0 || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...inside.flat().filter((x) => x !== null && x !== void 0 && x !== false));
  return el;
}
var kept = {
  get(name, or) {
    try {
      return JSON.parse(localStorage.getItem(`ondah-${name}`)) ?? or;
    } catch {
      return or;
    }
  },
  set(name, value) {
    try {
      localStorage.setItem(`ondah-${name}`, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
};
var Off = class extends Error {
};
var helper = (() => {
  const port = "__ONDAH_PORT__", key = "__ONDAH_KEY__";
  if (true) return { at: `http://127.0.0.1:${port}`, key };
  const given = location.hash.slice(1);
  try {
    if (given) {
      sessionStorage.setItem("ondah-key", given);
      history.replaceState(null, "", location.pathname);
    }
  } catch {
  }
  let old = "";
  try {
    old = sessionStorage.getItem("ondah-key") ?? "";
  } catch {
  }
  return { at: location.origin, key: given || old };
})();
async function blocked() {
  if (location.hostname === "127.0.0.1") return false;
  try {
    return (await navigator.permissions.query({ name: "loopback-network" })).state !== "granted";
  } catch {
    return false;
  }
}
async function ask(method, path, body, wait = 2e4, stop = null) {
  let r;
  try {
    r = await fetch(helper.at + path, { method, headers: { "x-ondah-key": helper.key, ...body ? { "content-type": "application/json" } : {} }, body: body && JSON.stringify(body), signal: stop ? AbortSignal.any([stop, AbortSignal.timeout(wait)]) : AbortSignal.timeout(wait) });
  } catch (e) {
    if (stop?.aborted) throw e;
    throw new Off(await blocked() ? "Home isn't allowed to reach your notes on this laptop. If it asks at the top, choose Allow." : "Your notes can't be reached right now.");
  }
  const answer = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(answer.problem || "Something went wrong."), { status: r.status });
  return answer;
}

// screens/page-windows.js
var browser = (w) => /\\(?:chrome|msedge|brave)\.exe$/i.test(w.process?.path ?? "");
var ownPage = (w) => browser(w) && Boolean(w.umid) && !/^(?:chrome|msedge|brave)(?:\.(?:userdata\.)?(?!_crx_)[\w ]+)?$/i.test(w.umid);
function pageOf(w, pages) {
  if (!browser(w)) return null;
  const named = pages.find((p) => p.title && p.title === w.title);
  if (named || !ownPage(w)) return named ?? null;
  const here = pages.filter((p) => w.umid.toLowerCase().includes(p.host));
  return here.length === 1 ? here[0] : null;
}

// screens/dock-apps.js
var lower = (p) => String(p ?? "").toLowerCase();
var same = { "file explorer": "Files", "windows explorer": "Files" };
function shortName(name) {
  const plain = String(name ?? "").replace(/\.(lnk|exe|url)$/i, "").trim();
  return same[plain.toLowerCase()] ?? (plain.replace(/^(Google|Microsoft)\s+(?=\S)/, "") || "App");
}
function belongs(item, w) {
  if (w.umid) return item.umid === w.umid;
  const path = lower(w.process?.path);
  return path !== "" && (lower(item.relaunch?.command) === path || lower(item.path) === path);
}
var cut = (t) => t.length > 26 ? `${t.slice(0, 25).trimEnd()}\u2026` : t;
var rows = (items) => [items?.left, items?.center, items?.right].flatMap((x) => x ?? []).filter((i) => i.type === "AppOrFile");
function dockApps(items, windows, only, pages = []) {
  const every = only ? windows.filter((w) => only.has(w.id)) : windows, mine = new Map(every.map((w) => [w, pageOf(w, pages)]).filter(([, p]) => p));
  const open = every.filter((w) => !mine.has(w));
  const newest = (list) => list.sort((a, b) => b.lastForegroundAt - a.lastForegroundAt);
  const kept2 = rows(items).filter((i) => i.pinned).map((item) => ({ key: item.id, name: shortName(item.displayName), item, windows: newest(open.filter((w) => belongs(item, w))) }));
  const rest = /* @__PURE__ */ new Map();
  for (const w of [...open].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    if (kept2.some((a) => belongs(a.item, w))) continue;
    const key = w.umid || lower(w.process?.path) || lower(w.appName);
    if (!rest.has(key)) {
      const item = { type: "AppOrFile", displayName: w.appName, umid: w.umid ?? null, path: w.process?.path ?? "", pinned: false, preventPinning: Boolean(w.preventPinning), relaunch: w.relaunch ?? null };
      rest.set(key, { key, name: ownPage(w) && w.title ? cut(w.title) : shortName(w.appName), item, windows: [] });
    }
    rest.get(key).windows.push(w);
  }
  const sorted = /* @__PURE__ */ new Map();
  for (const [w, p] of [...mine].sort((a, b) => a[1].at - b[1].at)) {
    if (!sorted.has(p.at)) sorted.set(p.at, { key: `page ${p.url}`, name: cut(p.name), group: p.group, item: { type: "AppOrFile", displayName: p.name, umid: w.umid ?? null, path: w.process?.path ?? "", pinned: false, preventPinning: true, relaunch: null }, windows: [] });
    sorted.get(p.at).windows.push(w);
  }
  for (const a of [...rest.values(), ...sorted.values()]) newest(a.windows);
  return [...only ? kept2.filter((a) => a.windows.length) : kept2, ...rest.values(), ...sorted.values()];
}
function waiting(apps, wide, over, stays = () => false) {
  const out = /* @__PURE__ */ new Set();
  for (const open of [false, true]) for (let i = apps.length - 1; i >= 0 && over > 0; i--) {
    if (Boolean(apps[i].windows.length) !== open || stays(apps[i])) continue;
    out.add(apps[i].key);
    over -= wide[i];
  }
  return out;
}
function click(app, focused) {
  if (!app.windows.length) return { run: true };
  const front = app.windows.some((w) => w.id === focused);
  if (app.windows.length === 1) return { id: app.windows[0].id, wasFocused: front };
  return { id: (front ? app.windows.at(-1) : app.windows[0]).id, wasFocused: false };
}
function keep(items, app, on, id) {
  const is = (i) => i.type === "AppOrFile" && (i.id === app.key || belongsTo(i, app.item));
  const next = { ...items, left: [...items.left ?? []], center: [...items.center ?? []], right: [...items.right ?? []] };
  let found = false;
  for (const side of ["left", "center", "right"]) next[side] = next[side].flatMap((i) => {
    if (!is(i)) return [i];
    found = true;
    return on || app.windows.length ? [{ ...i, pinned: on }] : [];
  });
  if (on && !found) next.center.push({ ...app.item, id, pinned: true });
  return next;
}
var belongsTo = (a, b) => a.umid && b.umid ? a.umid === b.umid : lower(a.path) !== "" && lower(a.path) === lower(b.path);

// screens/peek.js
var STILL = 2e3;
var MOST = 16;
function peek(place, { leave }) {
  const root = h("section", { class: "peek", "aria-label": "Open windows", inert: true });
  let app = null, at = 0, stills = {}, session = "", settle = 0, again = 0, drawn = "", scrolling = 0;
  const shape = (w) => {
    const p = stills[w.id], r = w.rect, s = p ? p.width / p.height : r ? (r.right - r.left) / (r.bottom - r.top) : 1.6;
    return Math.min(Math.max(s || 1.6, 0.7), 2.2);
  };
  function draw() {
    const look = JSON.stringify([app.key, app.windows.map((w) => [w.id, w.title, w.isIconic, shape(w), stills[w.id]?.hash])]);
    if (look === drawn) return false;
    drawn = look;
    const wide = app.windows.reduce((n, w) => n + shape(w), 0), room = innerWidth - 48 - 12 * app.windows.length - 20;
    const tall = Math.round(Math.max(76, Math.min(132, room / wide))), left = root.scrollLeft;
    root.style.setProperty("--tall", `${tall}px`);
    root.replaceChildren(...app.windows.map((w) => {
      const p = stills[w.id], title = w.title || app.name, open = () => {
        place.toWindow(w.id, false);
        leave();
      };
      return h(
        "div",
        { class: "seen", style: `width:${Math.round(tall * shape(w))}px`, onauxclick: (e) => {
          if (e.button === 1) place.close(w.id);
        } },
        h("header", {}, h("span", { title }, title), h("button", { "aria-label": `Close ${title}`, title: "Close this window", onclick: () => place.close(w.id) }, "\xD7")),
        h("button", { class: "face", "aria-label": `Go to ${title}`, "data-window": w.id, onclick: open }, p ? h("img", { src: `data:image/webp;base64,${p.data}`, alt: "" }) : h("i", {}, w.isIconic ? "Put away" : app.name))
      );
    }));
    root.scrollLeft = left;
    const half = root.offsetWidth / 2;
    root.style.left = `${Math.round(Math.min(Math.max(at, half + 12), innerWidth - half - 12) - half)}px`;
    return true;
  }
  const still = async () => {
    const mine = app?.key, got = await place.pictures();
    if (got && app?.key === mine && mine) {
      stills = got;
      if (draw()) live();
    }
  };
  async function live() {
    if (!app || !session) return;
    const mine = session, box = root.getBoundingClientRect(), r = devicePixelRatio || 1, px = (v) => Math.round(v * r);
    const edges = { left: Math.ceil((box.left + 1) * r), top: px(box.top), right: Math.floor((box.right - 1) * r), bottom: px(box.bottom) };
    const targets = [...root.querySelectorAll(".face")].map((el) => {
      const b = el.getBoundingClientRect();
      return { id: app.windows.find((w) => String(w.id) === el.dataset.window)?.id, rect: { left: px(b.left), top: px(b.top), right: px(b.right), bottom: px(b.bottom) } };
    }).filter((t) => t.id !== void 0 && t.rect.right > edges.left && t.rect.left < edges.right).slice(0, MOST).map((t) => ({ ...t, clip: { ...t.rect, left: Math.max(t.rect.left, edges.left), right: Math.min(t.rect.right, edges.right) } }));
    const lit = await place.live(mine, targets);
    if (mine !== session) return void place.dark(mine);
    clearTimeout(again);
    if (!lit || lit.length < targets.length) again = setTimeout(async () => {
      await still();
      live();
    }, STILL);
  }
  function off() {
    clearTimeout(settle);
    clearTimeout(again);
    if (session) {
      const old = session;
      session = "";
      place.dark(old);
    }
  }
  root.addEventListener("scroll", () => {
    cancelAnimationFrame(scrolling);
    scrolling = requestAnimationFrame(live);
  });
  root.addEventListener("wheel", (e) => {
    if (!e.deltaX) {
      root.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, { passive: false });
  return {
    root,
    get key() {
      return app?.key ?? "";
    },
    show(next, x) {
      off();
      app = next;
      at = x;
      drawn = "";
      session = `ondah-${crypto.randomUUID()}`;
      draw();
      root.classList.add("on");
      root.inert = false;
      settle = setTimeout(live, 180);
      still();
    },
    /** The same app, after one of its windows opened, closed or changed. */
    fresh(next) {
      if (!app) return;
      if (!next?.windows.length) return this.hide();
      app = next;
      if (draw()) live();
    },
    hide() {
      if (!app) return;
      off();
      app = null;
      stills = {};
      root.classList.remove("on");
      root.inert = true;
    }
  };
}

// screens/speed.js
var lower2 = (p) => String(p ?? "").toLowerCase();
var pathOf = (app) => lower2(app.windows[0]?.process?.path ?? app.item?.path);
var isBrowser = (path) => /\\(?:chrome|msedge|firefox|brave|vivaldi|opera|arc)\.exe$/i.test(path);
function working(app, { players = [], ins = [] }) {
  const name = lower2(app.windows[0]?.appName ?? app.name), path = pathOf(app), umid = lower2(app.windows[0]?.umid ?? app.item?.umid), exe = path.split("\\").at(-1).replace(/\.exe$/, "");
  const is = (x) => x && (x === name || x === umid || x === exe || x === `${exe}.exe`);
  return players.some((p) => p.playing && (is(lower2(p.umid)) || is(lower2(p.owner?.name)))) || ins.some((d) => (d.sessions ?? []).some((s) => !s.isSystem && (is(lower2(s.name)) || app.windows.some((w) => w.process?.id === s.processId) || lower2(s.appId).includes(`\\${exe}.exe`))));
}
function idleApps(apps, { used, focused, after, alone, players, ins }, now = Date.now()) {
  if (!after) return [];
  const keep2 = new Set(alone.map((a) => a.path)), out = [];
  for (const a of apps) {
    const path = pathOf(a);
    if (!path || !a.windows.length) continue;
    if (a.windows.some((w) => w.id === focused) || !used.has(path) || working(a, { players, ins })) {
      used.set(path, now);
      continue;
    }
    if (!keep2.has(path) && !isBrowser(path) && now - used.get(path) >= after * 6e4) out.push(path);
  }
  return out;
}

// screens/speed-view.js
var TIMES = [[0, "Off"], [15, "15 min"], [30, "30 min"], [60, "1 hour"]];
function speedView(place, { back, state, changed }) {
  const root = h("div", { class: "mail more", hidden: true });
  let wrong = "";
  async function put(want) {
    wrong = "";
    try {
      changed(await place.speed({ do: "change", ...want }));
    } catch (e) {
      wrong = e.message;
    }
    draw();
  }
  function alone(path, name, on) {
    const { alone: now } = state().speed;
    return put({ alone: on ? [...now.filter((a) => a.path !== path), { path, name }] : now.filter((a) => a.path !== path) });
  }
  function draw() {
    const { speed: s, apps, players, ins } = state(), top = root.querySelector(".list")?.scrollTop ?? 0, at = root.contains(document.activeElement) ? [...root.querySelectorAll("button")].indexOf(document.activeElement) : -1;
    const open = apps.filter((a) => a.windows.length && pathOf(a)).map((a) => ({ path: pathOf(a), name: a.name, busy: working(a, { players, ins }) }));
    const rest = s.alone.filter((a) => !open.some((o) => o.path === a.path)), kept2 = new Set(s.alone.map((a) => a.path));
    const says = (a) => kept2.has(a.path) ? "Never slowed or quit" : isBrowser(a.path) ? "Slows its own tabs" : a.busy ? "In use now, so left alone" : s.slowed.includes(a.path) ? "Running quietly" : a.gone ? "Not open" : "";
    root.replaceChildren(h("header", {}, h("button", { onclick: back }, "Back")), h(
      "div",
      { class: "list" },
      h("h2", {}, "Apps you aren't using"),
      h("p", { class: "note" }, "They keep running, but quietly, so the app in front stays quick. They speed up again when you return."),
      wrong && h("p", { class: "bad", role: "status" }, wrong),
      h("div", { class: "times", role: "group", "aria-label": "Slow an app down after" }, TIMES.map(([n, label]) => h("button", { "aria-pressed": String(s.after === n), onclick: () => put({ after: n }) }, label))),
      h("h2", {}, "Leave alone"),
      h("p", { class: "note" }, "Choose apps that must never be slowed or quit, such as a recorder or a backup. Apps that play or use the microphone are left alone by themselves."),
      h(
        "ul",
        {},
        [...open, ...rest.map((a) => ({ ...a, gone: true }))].sort((a, b) => a.name.localeCompare(b.name)).map((a) => h(
          "li",
          { class: "thing" },
          h("span", {}, h("b", {}, a.name), says(a) && h("small", {}, says(a))),
          h("button", { "aria-pressed": String(kept2.has(a.path)), "aria-label": `Leave ${a.name} alone`, onclick: () => alone(a.path, a.name, !kept2.has(a.path)) }, "Leave alone")
        )),
        !open.length && !rest.length && h("li", { class: "none" }, "Open an app and it shows here.")
      )
    ));
    root.querySelector(".list").scrollTop = top;
    if (at >= 0) root.querySelectorAll("button")[Math.min(at, root.querySelectorAll("button").length - 1)]?.focus();
  }
  return { root, draw, alone };
}

// screens/more.js
var PAGES = [
  ["Night light", "ms-settings:nightlight"],
  ["Battery saver", "ms-settings:batterysaver"],
  ["Second screen", "DisplaySwitch.exe"],
  ["Cast", "ms-settings-connectabledevices:devicediscovery"],
  ["Screenshot", "ms-screenclip:"],
  ["Live captions", "LiveCaptions.exe"],
  ["Nearby sharing", "ms-settings:crossdevice"],
  ["VPN", "ms-settings:network-vpn"],
  ["Accessibility", "ms-settings:easeofaccess"],
  ["Task Manager", "taskmgr.exe"],
  ["All settings", "ms-settings:"]
];
var FLY = ["WiFi", "Bluetooth", "MobileBroadband"];
function more(place, { back, leave, popup, speed }) {
  let s = { drives: [], blue: [], outs: [], ins: [], radios: [], spot: null, up: null }, busy = "", said2 = {}, shown = "";
  const root = h("div", { class: "mail more", hidden: true });
  const chosen = (all) => all.find((d) => d.isDefaultMultimedia);
  const airplane = () => {
    const all = s.radios.filter((r) => FLY.includes(r.kind));
    return all.length > 0 && all.every((r) => !r.isEnabled);
  };
  async function eject(d) {
    if (busy) return;
    busy = d.id;
    said2 = {};
    draw();
    api.changed();
    const how = await place.eject(d.id).catch(() => "");
    busy = "";
    if (how === "out" || how === "gone") s = { ...s, drives: s.drives.filter((x) => x.id !== d.id) };
    said2 = how === "out" ? { ok: true, words: `You can unplug ${d.name} now.` } : how === "gone" ? { ok: true, words: `${d.name} is already out.` } : { id: d.id, words: how === "used" ? `Something still uses ${d.name}. Close its files and try again.` : `${d.name} couldn't be ejected. Try "Other devices".` };
    draw();
    api.changed();
  }
  function fly() {
    if (airplane()) {
      const was = kept.get("radios", FLY);
      for (const r of s.radios) if (FLY.includes(r.kind) && was.includes(r.kind)) place.radio(r.kind, true);
      return;
    }
    kept.set("radios", s.radios.filter((r) => r.isEnabled).map((r) => r.kind));
    for (const r of s.radios) if (FLY.includes(r.kind) && r.isEnabled) place.radio(r.kind, false);
  }
  let telling = "", working2 = "";
  async function update(what) {
    if (working2) return;
    working2 = what;
    telling = "";
    draw();
    try {
      s = { ...s, up: await place.update(what) };
      if (what === "check" && !s.up.ready) telling = "This is the newest version.";
      if (what === "put") return follow();
    } catch (e) {
      telling = e.message;
    }
    working2 = "";
    draw();
  }
  function follow() {
    const wait = setInterval(async () => {
      const up = await place.update("look").catch(() => null);
      if (up && !up.busy) {
        clearInterval(wait);
        working2 = "";
        s = { ...s, up };
        draw();
      }
    }, 3e3);
  }
  function ondah() {
    const { up } = s;
    if (!up?.here) return [];
    const failed = up.last && !up.last.ok && !telling && up.last.words;
    return [
      h("h2", {}, "Ondah"),
      (telling || failed) && h("p", { class: telling === "This is the newest version." ? "good" : "bad", role: "status" }, telling || `The last update didn't go on. ${failed}`),
      working2 === "put" ? h("p", { class: "good", role: "status" }, "Updating. The screen goes plain for a moment, then the new Ondah comes up by itself.") : h(
        "div",
        { class: "thing" },
        h("span", {}, h("b", {}, up.ready ? `Version ${up.ready.version} is ready` : `Version ${up.here}`), h("small", {}, up.ready ? `You have ${up.here}` : up.last?.ok && up.last.version === up.here ? "Updated" : "")),
        up.ready ? h("button", { class: "go", onclick: () => update("put") }, "Update") : h("button", { disabled: Boolean(working2), onclick: () => update("check") }, working2 ? "Looking" : "Check for updates")
      ),
      up.ready?.words && working2 !== "put" && h("ul", { class: "news" }, up.ready.words.split("\n").map((l) => l.replace(/^[-*]\s*/, "").replace(/\*\*/g, "").trim()).filter(Boolean).slice(0, 8).map((l) => h("li", {}, l))),
      h("button", { class: "other", onclick: () => {
        leave();
        place.start(up.page);
      } }, "What changed, on GitHub")
    ];
  }
  const line = (name, about, ...does) => h("li", { class: "thing" }, h("span", {}, h("b", {}, name), about && h("small", {}, about)), ...does);
  const pick = (all, title) => all.length > 1 && [h("h2", {}, title), h("ul", { class: "picks" }, all.map((d) => h("li", {}, h("button", { "aria-pressed": String(d === chosen(all)), onclick: () => place.useDevice(d.id) }, d.name))))];
  const toggle = (name, on, does) => h("button", { "aria-pressed": String(on), onclick: does }, name);
  function draw(force = true) {
    const look = JSON.stringify([s.drives, s.blue, [...s.outs, ...s.ins].map((d) => [d.id, d.name, d.isDefaultMultimedia, d.muted]), s.radios.map((r) => [r.kind, r.isEnabled]), s.spot?.state, busy, said2, s.up, telling, working2]);
    if (!force && look === shown) return;
    shown = look;
    const list = root.querySelector(".list"), top = list?.scrollTop ?? 0, at = root.contains(document.activeElement) ? [...root.querySelectorAll("button")].indexOf(document.activeElement) : -1, mic = chosen(s.ins);
    root.replaceChildren(h("header", {}, h("button", { onclick: back }, "Back")), h(
      "div",
      { class: "list" },
      h("h2", {}, "Plugged in and connected"),
      said2.words && h("p", { class: said2.ok ? "good" : "bad", role: "status" }, said2.words),
      h(
        "ul",
        {},
        s.drives.map((d) => line(d.name, d.about, h("button", { class: "go", disabled: busy === d.id, onclick: () => eject(d) }, busy === d.id ? "Ejecting" : "Eject"))),
        s.blue.map((d) => line(d.name, "Bluetooth", h("button", { onclick: () => place.unpair(d.id) }, "Disconnect"))),
        !s.drives.length && !s.blue.length && h("li", { class: "none" }, "No drives or Bluetooth devices.")
      ),
      h("button", { class: "other", onclick: () => {
        leave();
        place.hardware();
      } }, "Other devices"),
      pick(s.outs, "Sound comes from"),
      pick(s.ins, "Microphone"),
      h("h2", {}, "Switches"),
      h(
        "div",
        { class: "grid" },
        s.radios.length > 0 && toggle("Airplane mode", airplane(), fly),
        s.spot && toggle("Mobile hotspot", s.spot.state === "On", () => place.hotspot(s.spot.state !== "On")),
        mic && toggle("Microphone off", mic.muted, () => place.muteDevice(mic.id)),
        h("button", { onclick: () => {
          leave();
          place.settings();
        } }, "Ondah settings"),
        h("button", { onclick: speed }, "App speed"),
        h("button", { onclick: () => popup("@seelen/media-popup") }, "App volumes"),
        h("button", { onclick: () => popup("@seelen/keyboard-selector") }, "Keyboard language")
      ),
      h("h2", {}, "Opens in Windows"),
      h("div", { class: "grid" }, PAGES.map(([name, at2]) => h("button", { onclick: () => {
        leave();
        place.start(at2);
      } }, name))),
      ondah()
    ));
    root.querySelector(".list").scrollTop = top;
    if (at >= 0) root.querySelectorAll("button")[Math.min(at, root.querySelectorAll("button").length - 1)]?.focus();
  }
  const api = {
    root,
    changed() {
    },
    eject,
    get state() {
      return { drives: s.drives, busy, said: said2 };
    },
    set(next) {
      s = { ...s, ...next };
      draw(false);
    },
    /** What was said last time is old by now. */
    calm() {
      if (!busy) said2 = {};
      draw();
    },
    fresh() {
      if (!busy) said2 = {};
      if (!working2) telling = "";
      draw();
      place.update("look").then((up) => {
        s = { ...s, up };
        draw(false);
      }, () => {
      });
    }
  };
  draw();
  return api;
}

// screens/messages.js
var SECTIONS = [
  ["needs", "Needs you"],
  ["people", "People"],
  ["groups", "Group chats"],
  ["email", "Email"],
  ["updates", "Updates", true],
  ["apps", "Other apps", true],
  ["quiet", "Quiet", true],
  ["later", "Later", true]
];
var FOLDS = new Set(SECTIONS.filter((s) => s[2]).map((s) => s[0]));
var ORDER = SECTIONS.map((s) => s[0]);
var CHAT = /whatsapp|telegram|signal|messenger|instagram|discord|slack|teams|skype|yourphone|phone ?link|phoneexperiencehost|groupme|beeper|messages\.google|google messages/i;
var MAIL = /outlook|windowscommunicationsapps|thunderbird|gmail|mail\.google|proton ?mail|hey\.com/i;
var REMINDER = /calendar|windowsalarms|\balarms?\b|\breminders?\b/i;
var SITE = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?\/?$/i;
var BROWSER = /chrome|msedge|microsoft edge|firefox|brave|vivaldi|opera/i;
var URL = /https?:\/\/[^\s<>"]+/gi;
var URGENT = /\b(urgent|asap|emergency|call me|right now|immediately)\b/i;
var ASK = /\b(can you|could you|would you|are you|will you|did you|do you|let me know|lmk)\b/i;
var AUTOMATED = /\b(no[-_. ]?reply|do[-_. ]?not[-_. ]?reply|newsletters?|notifications?|digest|alerts?|marketing|promotions?|mailer)\b/i;
var CALLED = /\bmissed (?:(?:voice|video) )?call\b/i;
var SPEAKER = /^[~+\p{Lu}\d][^:\n]{0,28}: \S/u;
var NOT_A_NAME = /^(re|fwd?|note|ps|p\.s\.|fyi|update|reminder|today|tomorrow|time|date|place|room|when|where|who|what|link|address|question|answer|\d{1,2}):/i;
var senderKey = (who) => who.trim().toLowerCase();
var isAutomated = (who) => AUTOMATED.test(who) || /^\d{3,6}$/.test(who.trim());
function signal(text, kind) {
  const t = (text ?? "").replace(URL, " ");
  return URGENT.test(t) ? "urgent" : kind === "chat" && (t.includes("?") || ASK.test(t)) ? "question" : "";
}
function words(children) {
  return children.flatMap((c) => c.text ? [c.text.$value] : c.group ? (c.group.subgroup ?? []).flatMap((s) => words(s.$value ?? [])) : []).map((t) => String(t ?? "").trim()).filter(Boolean);
}
function read(n) {
  const lines = words(n.content?.visual?.binding?.$value ?? []);
  let app = n.appName || "An app", from = `${n.appUmid} ${n.appName}`;
  const site = BROWSER.test(from) && lines.length > 1 && lines.at(-1).match(SITE)?.[1];
  if (site) {
    lines.pop();
    app = site.replace(/^(www|web|app)\./, "");
    from = site;
  }
  const first = lines[0] ?? "", text = lines.slice(1).join("\n");
  let kind = REMINDER.test(from) ? "reminder" : CHAT.test(from) ? "chat" : MAIL.test(from) ? "mail" : "app";
  const itself = !first || senderKey(first) === senderKey(app) || /^\d+ (new )?messages?( from \d+ chats?)?$/i.test(text) || /^checking for new messages/i.test(text);
  if (itself && kind !== "reminder") kind = "app";
  const who = (kind === "chat" ? first.replace(/\s*\(\d+ (new )?messages?\).*$/i, "") : first).trim() || app;
  const group = kind === "chat" && (/\(#[^)]+\)|^#/.test(first) || SPEAKER.test(text) && !NOT_A_NAME.test(text));
  const called = kind === "chat" && CALLED.test(`${first}
${text}`);
  return { id: n.id, n, app, kind, who, group, called, text: text || (who === first ? "" : first), at: Number(n.date) || 0, signal: signal(kind === "mail" ? lines.slice(1).join("\n") : text, kind) };
}
function organize(all, s = {}, now = Date.now()) {
  const important = new Set(s.important), quiet = new Set(s.quiet), rows2 = /* @__PURE__ */ new Map();
  for (const it of all.map(read)) {
    const key = it.kind === "app" ? `app|${it.app}` : it.group ? `group|${it.app}|${senderKey(it.who)}` : senderKey(it.who);
    if (!rows2.has(key)) rows2.set(key, []);
    rows2.get(key).push(it);
  }
  return [...rows2].map(([key, items]) => {
    items.sort((a, b) => a.at - b.at);
    const last = items.at(-1), app = last.kind === "app", who = app ? last.app : last.who, k = senderKey(who);
    const put = (section, reason = "", rank = 0) => ({
      key,
      who,
      items,
      section,
      reason,
      rank,
      at: last.at,
      important: important.has(k),
      quiet: quiet.has(k),
      apps: [...new Set(items.map((i) => i.app))].join(", "),
      last: app && last.who !== who ? [last.who, last.text].filter(Boolean).join("\n") : last.text
    });
    const calls = items.filter((i) => i.called).length;
    const newest = [...new Map(items.map((i) => [i.app, i])).values()];
    if ((s.later?.[k] ?? 0) > now) return put("later");
    if (important.has(k)) return put("needs", "Important", 1);
    if (quiet.has(k)) return put("quiet");
    if (app) return put("apps");
    if (items.some((i) => i.kind === "reminder")) return put("needs", "Reminder", 0);
    if (items.some((i) => i.group)) return put("groups");
    if (isAutomated(who)) return put("updates");
    if (items.some((i) => i.signal === "urgent")) return put("needs", "Sounds urgent", 2);
    if (calls) return put("needs", calls > 1 ? `Called ${calls} times` : "Called you", 3);
    if (newest.some((i) => i.signal === "question")) return put("needs", "Asked you something", 4);
    return put(items.every((i) => i.kind === "mail") ? "email" : "people");
  }).sort((a, b) => ORDER.indexOf(a.section) - ORDER.indexOf(b.section) || a.rank - b.rank || b.at - a.at);
}
function inShort(rows2, studying) {
  if (studying) {
    const vip = rows2.filter((r) => r.section === "needs" && r.important);
    return vip.length === 1 ? `${vip[0].who} wrote` : vip.length ? `${vip.length} important` : "Held";
  }
  const needs = rows2.filter((r) => r.section === "needs").length, open = rows2.filter((r) => !FOLDS.has(r.section)).length;
  return needs ? `${needs} need${needs === 1 ? "s" : ""} you` : open ? `${open} waiting` : rows2.length ? "Nothing urgent" : "None";
}
function snoozes(now = /* @__PURE__ */ new Date()) {
  const at = (days, hour) => +new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
  return [["3 hours", +now + 3 * 36e5], ...now.getHours() < 17 ? [["This evening", at(0, 18)]] : [], ["Tomorrow", at(1, 8)]];
}
function said(s, who, what, until, now = Date.now()) {
  const k = senderKey(who), without = (list = []) => list.filter((x) => x !== k), has = (s[what] ?? []).includes?.(k);
  const later = Object.fromEntries(Object.entries(s.later ?? {}).filter(([x, t]) => x !== k && t > now));
  if (what === "later") return { ...s, later: until ? { ...later, [k]: until } : later };
  return { ...s, later, important: [...without(s.important), ...what === "important" && !has ? [k] : []], quiet: [...without(s.quiet), ...what === "quiet" && !has ? [k] : []] };
}

// screens/messages-view.js
function messages({ open, clear, back, all }) {
  let list = [], rows2 = [], sorting = kept.get("senders", {}), unfolded = /* @__PURE__ */ new Set(), picked = "", later = false, problem = "", shown = "";
  const root = h("div", { class: "mail" });
  const when = (at) => {
    const d = new Date(at), days = ((/* @__PURE__ */ new Date()).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5;
    return !at ? "" : days <= 0 ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : days < 6.5 ? d.toLocaleDateString("en-US", { weekday: "short" }) : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };
  const say = (who, what, until) => {
    sorting = said(sorting, who, what, until);
    kept.set("senders", sorting);
    picked = "";
    later = false;
    draw();
  };
  const doing = async (act) => {
    problem = "";
    const ok = await act();
    if (!ok) {
      problem = "That didn't work. Open the app itself.";
      draw();
    }
  };
  function row(r) {
    const on = picked === r.key;
    return h(
      "li",
      { class: on ? "on" : null },
      h(
        "button",
        { class: "who", "aria-expanded": String(on), onclick: () => {
          picked = on ? "" : r.key;
          later = false;
          draw();
          root.querySelector(".on")?.scrollIntoView({ block: "nearest" });
        } },
        h("b", {}, r.who),
        h("time", {}, when(r.at)),
        r.reason && h("em", {}, r.reason),
        r.last && h("span", {}, r.last)
      ),
      on && h(
        "div",
        { class: "acts" },
        h("small", {}, r.items.length > 1 ? `${r.items.length} from ${r.apps}` : r.apps),
        later ? snoozes().map(([label, until]) => h("button", { onclick: () => say(r.who, "later", until) }, label)) : [
          h("button", { class: "go", onclick: () => doing(() => open(r.items.at(-1).n)) }, "Open"),
          r.section === "later" ? h("button", { onclick: () => say(r.who, "later") }, "Bring back") : h("button", { onclick: () => {
            later = true;
            draw();
            root.querySelector(".on")?.scrollIntoView({ block: "nearest" });
          } }, "Later"),
          h("button", { "aria-pressed": String(r.important), onclick: () => say(r.who, "important") }, "Important"),
          h("button", { "aria-pressed": String(r.quiet), onclick: () => say(r.who, "quiet") }, "Quiet"),
          h("button", { onclick: () => doing(() => clear(r.items.map((i) => i.id))) }, "Clear")
        ]
      )
    );
  }
  function draw(force = true) {
    rows2 = organize(list, sorting);
    const look = JSON.stringify(rows2.map((r) => [r.key, r.section, r.at, r.last, r.items.length, when(r.at)]));
    if (!force && look === shown) return;
    shown = look;
    const top = root.querySelector(".list")?.scrollTop ?? 0, had = document.activeElement?.closest?.(".mail") && [...root.querySelectorAll("button")].indexOf(document.activeElement);
    const body = h(
      "div",
      { class: "list" },
      problem && h("p", { class: "bad", role: "status" }, problem),
      !rows2.length && h("p", { class: "none" }, "Nothing waiting."),
      SECTIONS.map(([id, name, folds]) => {
        const here = rows2.filter((r) => r.section === id), out = !folds || unfolded.has(id);
        return here.length > 0 && h(
          "section",
          {},
          folds ? h(
            "div",
            { class: "fold" },
            h("button", { "aria-expanded": String(out), onclick: () => {
              out ? unfolded.delete(id) : unfolded.add(id);
              draw();
            } }, h("b", {}, name), h("span", {}, here.length)),
            out && id !== "later" && h("button", { onclick: () => doing(() => clear(here.flatMap((r) => r.items.map((i) => i.id)))) }, "Clear all")
          ) : h("h2", {}, name),
          out && h("ul", {}, here.map(row))
        );
      })
    );
    root.replaceChildren(h("header", {}, h("button", { onclick: back }, "Back"), h("button", { onclick: all }, "As Windows shows them")), body);
    body.scrollTop = top;
    if (had >= 0 && had !== false) root.querySelectorAll("button")[Math.min(had, root.querySelectorAll("button").length - 1)]?.focus();
  }
  draw();
  return { root, set(next) {
    list = next;
    draw(false);
  }, fresh() {
    picked = "";
    problem = "";
    later = false;
    unfolded = /* @__PURE__ */ new Set();
    draw();
  }, again: () => draw(false), short: (studying) => inShort(rows2, studying) };
}

// screens/edge.js
var OPEN_AFTER = 220;
var CLOSE_AFTER = 320;
var PEEK_FIRST = 260;
var PEEK_NEXT = 110;
var OTHERS = "ondah others";
var minutes = (s) => {
  const m = Math.round(s / 60);
  return m >= 90 ? `${Math.round(m / 60)} hours left` : `${m} minutes left`;
};
function edge(root, place) {
  let s = { items: null, windows: [], focused: "", only: null, batteries: [], plugged: true, output: null, brightness: null, wifi: null, cable: false, online: true, radio: null, headset: "", mode: "All", notes: [], players: [], full: false };
  let panelUp = false, dockUp = false, held = false, byKeys = false, bare = kept.get("edge-bare", false), dockShown = "";
  const timers = {};
  const drop = h("button", { class: "drop", "aria-label": "Time, battery, Wi-Fi and sound", "aria-expanded": "false", tabindex: "-1", onclick: () => setPanel(!panelUp) });
  const time = h("b"), day = h("p", { class: "day" });
  const go = (id) => () => {
    setPanel(false);
    place.popup(id);
  };
  const row = (label, ...inside2) => h("div", { class: "row" }, h("span", {}, label), ...inside2);
  const wifi = h("button", { onclick: go("@seelen/network-popup") });
  const blue = h("button", { onclick: go("@seelen/bluetooth-popup") });
  const slider = (label, change) => h("input", { type: "range", min: 0, max: 100, step: 1, "aria-label": label, oninput: (e) => change(Number(e.target.value)) });
  const sound = slider("Sound", (v) => place.volume(v / 100)), light = slider("Brightness", (v) => place.brightness(v));
  const mute = h("button", { onclick: () => place.mute() });
  const lightRow = row("Brightness", light);
  const battery = h("span", { class: "now" });
  const batteryRow = row("Battery", battery);
  const quiet = h("button", { onclick: () => place.quiet(s.mode === "All") });
  const waiting2 = h("button", { onclick: () => {
    mail.fresh();
    setView("mail");
  } });
  const mail = messages({ open: place.openNote, clear: place.clearNotes, back: () => setView(""), all: go("@seelen/notifications") });
  const rest = more(place, { back: () => setView(""), leave: () => setPanel(false), popup: (id) => go(id)(), speed: () => {
    slow.draw();
    setView("speed");
  } });
  let speed = { there: false, after: 0, alone: [], slowed: [] }, devices = [];
  let pages = [], pageWindows = "", pageTimer = 0;
  function lookForPages() {
    const now = JSON.stringify(s.windows.filter((w) => /\\(?:chrome|msedge|brave)\.exe$/i.test(w.process?.path ?? "")).map((w) => [w.id, w.title]).sort());
    if (now === pageWindows) return;
    pageWindows = now;
    clearTimeout(pageTimer);
    pageTimer = setTimeout(async () => {
      try {
        const next = (await place.pages()).pages;
        if (JSON.stringify(next) !== JSON.stringify(pages)) {
          pages = next;
          draw();
        }
      } catch {
        pageWindows = "";
      }
    }, 900);
  }
  setInterval(() => {
    if (s.windows.some((w) => /\\(?:chrome|msedge|brave)\.exe$/i.test(w.process?.path ?? ""))) {
      pageWindows = "";
      lookForPages();
    }
  }, 3e4);
  const used = /* @__PURE__ */ new Map(), allApps = () => s.items ? dockApps(s.items, s.windows, null, pages) : [];
  const slow = speedView(place, { back: () => setView("more"), state: () => ({ speed, apps: allApps(), players: s.players, ins: devices }), changed: (next) => {
    speed = next;
    checkIdle();
  } });
  async function checkIdle() {
    if (!speed.there || !s.items) return;
    const idle = idleApps(allApps(), { used, focused: s.focused, after: speed.after, alone: speed.alone, players: s.players, ins: devices });
    if (!speed.after && !speed.slowed.length) return;
    try {
      speed = await place.speed({ do: "idle", idle });
      if (!slow.root.hidden) slow.draw();
    } catch {
    }
  }
  const askSpeed = () => place.speed().then((x) => {
    speed = x;
    checkIdle();
  }, () => {
  });
  askSpeed();
  setInterval(() => speed.there ? checkIdle() : askSpeed(), 6e4);
  const moreButton = h("button", { onclick: () => {
    rest.fresh();
    setView("more");
  } }, "More");
  const setView = (name) => {
    const had = panel.contains(document.activeElement), from = mail.root.hidden ? moreButton : waiting2;
    panel.classList.toggle("reading", Boolean(name));
    mail.root.hidden = name !== "mail";
    rest.root.hidden = name !== "more";
    slow.root.hidden = name !== "speed";
    if (had) (name ? { mail, more: rest, speed: slow }[name].root.querySelector("button") : from).focus();
  };
  const plugged = h("div", { class: "row", hidden: true });
  function drawPlugged() {
    const { drives: drives2, busy, said: said2 } = rest.state, one = drives2[0];
    plugged.hidden = !one && !said2.words;
    plugged.replaceChildren(
      h("span", {}, "Drive"),
      said2.words && (said2.ok || said2.id === one?.id) ? h("span", { class: `told${said2.ok ? "" : " bad"}`, role: "status", title: said2.words }, said2.ok ? "Safe to unplug" : "Still in use") : h("span", { class: "what", title: one?.about }, drives2.length > 1 ? `${drives2.length} connected` : one?.name ?? ""),
      drives2.length > 1 ? h("button", { onclick: () => moreButton.click() }, "Show") : one && h("button", { disabled: Boolean(busy), onclick: () => rest.eject(one) }, busy ? "Ejecting" : "Eject")
    );
  }
  rest.changed = drawPlugged;
  async function drives() {
    const all = await place.drives().catch(() => null);
    if (all) {
      rest.set({ drives: all });
      drawPlugged();
    }
  }
  const hide = h("button", { onclick: () => {
    bare = !bare;
    kept.set("edge-bare", bare);
    draw();
  } });
  const panel = h(
    "section",
    { class: "panel", "aria-label": "Time, battery, Wi-Fi and sound", inert: true },
    h("button", { class: "time", "aria-label": "Calendar", onclick: go("@seelen/calendar-popup") }, time),
    day,
    batteryRow,
    row("Wi-Fi", wifi),
    row("Bluetooth", blue),
    h("div", { class: "row" }, mute, sound),
    lightRow,
    plugged,
    row("Messages", h("span", { class: "two" }, quiet, waiting2)),
    h(
      "div",
      { class: "ends" },
      h("button", { onclick: () => {
        setPanel(false);
        place.note();
      } }, "Sticky note"),
      h("button", { onclick: go("@seelen/system-tray") }, "Hidden apps"),
      moreButton,
      h("button", { onclick: () => {
        setPanel(false);
        place.sleep();
      } }, "Sleep"),
      h("button", { onclick: go("@seelen/power-menu") }, "Turn off"),
      hide
    ),
    mail.root,
    rest.root,
    slow.root
  );
  const line = h("button", { class: "line", "aria-label": "Show your apps", tabindex: "-1", onclick: () => setDock(!dockUp) }, h("i"));
  const dock = h("nav", { class: "dock", "aria-label": "Your apps", inert: true });
  const sign = (d) => {
    const i = h("i", { class: "sign", "aria-hidden": "true" });
    i.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="${d}"/></svg>`;
    return i;
  };
  const SIGNS = { back: "M3 3h2v10H3zM13 3v10L6 8z", play: "M4 2.5v11L13.5 8z", pause: "M4 3h3v10H4zM9 3h3v10H9z", next: "M11 3h2v10h-2zM3 3v10l7-5z" };
  const press = (name, what, id) => h("button", { class: "tune", "aria-label": name, title: name, onclick: () => place.media(what, id) }, sign(SIGNS[what === "toggle" ? name === "Pause" ? "pause" : "play" : what]));
  const player = () => s.players.find((p) => p.default) ?? s.players.find((p) => p.playing) ?? s.players[0];
  function playing() {
    const p = player();
    if (!p) return [];
    const can = p.availableControls ?? {};
    return [
      h("hr"),
      h(
        "button",
        { class: "song", "aria-label": `Playing: ${p.title || p.owner?.name || "Media"}. Show the player`, onclick: () => {
          setDock(false);
          place.popup("@seelen/media-popup");
        } },
        h("b", {}, p.title || p.owner?.name || "Media"),
        p.author && h("small", {}, p.author)
      ),
      can.previous !== false && press("Previous", "back", p.umid),
      press(p.playing ? "Pause" : "Play", "toggle", p.umid),
      can.next !== false && press("Next", "next", p.umid)
    ];
  }
  const seen = peek(place, { leave: () => setDock(false) });
  const others = h("section", { class: "others", "aria-label": "More of your apps", inert: true });
  const othersUp = () => others.classList.contains("on");
  const othersButton = h("button", { class: "rest", "data-app": OTHERS, "aria-expanded": "false", onclick: () => setPeek(OTHERS) });
  const calling = (a) => a.windows.some((w) => w.attention && w.attention !== "None"), inFront = (a) => a.windows.some((w) => w.id === s.focused);
  let apps = [], wanted = "";
  root.replaceChildren(line, dock, others, seen.root, panel, drop);
  function drawDock() {
    apps = s.items ? dockApps(s.items, s.windows, s.only, pages) : [];
    const look = JSON.stringify([apps.map((a) => [a.key, a.name, a.item.pinned, a.windows.map((w) => [w.id, w.title, w.attention])]), s.focused, (({ umid, title, author, playing: playing2, availableControls: c } = {}) => [umid, title, author, playing2, c?.previous, c?.next])(player())]);
    if (look === dockShown) return;
    dockShown = look;
    if (seen.key) seen.fresh(apps.find((a) => a.key === seen.key));
    dock.replaceChildren(
      h("button", { onclick: () => {
        setDock(false);
        place.home();
      } }, "Home"),
      h("button", { onclick: () => {
        setDock(false);
        place.find();
      } }, "Find"),
      apps.length > 0 && h("hr"),
      ...apps.map((a) => {
        return h("button", {
          "data-app": a.key,
          class: [a.windows.length && "open", inFront(a) && "front", calling(a) && "calls"].filter(Boolean).join(" "),
          "aria-label": `${a.name}${a.windows.length ? ", open" : ""}`,
          onclick: () => {
            const what = click(a, s.focused);
            if (what.run) place.run(a);
            else place.toWindow(what.id, what.wasFocused);
            if (a.windows.length < 2) setDock(false);
          },
          onauxclick: (e) => {
            if (e.button === 1 && a.windows[0]) place.close(a.windows[0].id);
          },
          oncontextmenu: (e) => {
            e.preventDefault();
            setPeek("");
            place.menu(a);
          }
        }, h("span", {}, a.name));
      }),
      ...playing().filter(Boolean)
    );
    fit();
  }
  function fit() {
    const names = new Map([...others.children, ...dock.children].filter((b) => b.dataset.app && b !== othersButton).map((b) => [b.dataset.app, b]));
    const all = apps.map((a) => names.get(a.key)).filter(Boolean), had = othersUp();
    othersButton.remove();
    dock.classList.remove("short");
    const after = dock.querySelector(".song")?.previousElementSibling ?? null;
    for (const b of all) dock.insertBefore(b, after);
    others.replaceChildren();
    const over = () => {
      const last = dock.lastElementChild;
      return last.offsetLeft + last.offsetWidth + 8 - (innerWidth - 120);
    };
    if (over() > 0) dock.classList.add("short");
    if (over() > 0) {
      othersButton.textContent = `${all.length} more`;
      dock.insertBefore(othersButton, after);
      const gone = waiting(apps, all.map((b) => b.offsetWidth + 2), over(), (a) => inFront(a) || calling(a));
      others.replaceChildren(...all.filter((b) => gone.has(b.dataset.app)));
      othersButton.textContent = `${gone.size} more`;
      if (!gone.size) othersButton.remove();
    }
    if (had) {
      if (othersButton.isConnected) placeOthers();
      else showOthers(false);
    }
  }
  function placeOthers() {
    const r = othersButton.getBoundingClientRect(), half = others.offsetWidth / 2;
    others.style.left = `${Math.round(Math.min(Math.max(r.left + r.width / 2, half + 12), innerWidth - half - 12) - half)}px`;
  }
  function showOthers(on) {
    if (on) placeOthers();
    others.classList.toggle("on", on);
    others.inert = !on;
    othersButton.setAttribute("aria-expanded", String(on));
  }
  addEventListener("resize", fit);
  document.fonts?.ready.then(fit);
  function draw() {
    root.classList.toggle("bare", bare);
    root.classList.toggle("full", s.full);
    const b = s.batteries[0], left = b ? Math.round(b.percentage) : 100, low = Boolean(b) && !s.plugged && left <= 20;
    root.classList.toggle("low", low);
    batteryRow.hidden = !b;
    battery.textContent = !b ? "" : low ? `${left}%, plug in soon` : s.plugged ? left >= 99 ? "Full, plugged in" : `${left}%, charging` : `${left}%${b.timeToEmpty > 0 && b.timeToEmpty < 172800 ? `, ${minutes(b.timeToEmpty)}` : ""}`;
    wifi.textContent = s.wifi === false ? "Off" : s.cable ? "Using the cable" : s.online ? "Connected" : "Not connected";
    blue.textContent = s.radio === null ? "Open" : s.radio ? s.headset || "On" : "Off";
    mute.textContent = s.output?.muted ? "Muted" : "Sound";
    mute.setAttribute("aria-label", s.output?.muted ? "Turn sound back on" : "Mute");
    sound.disabled = !s.output;
    if (!held && s.output) sound.value = Math.round(s.output.volume * 100);
    lightRow.hidden = s.brightness === null;
    if (!held && s.brightness !== null) light.value = s.brightness;
    quiet.textContent = s.mode === "All" ? "On" : "Only important";
    waiting2.textContent = mail.short(s.only !== null);
    hide.textContent = bare ? "Show the drop" : "Hide the drop";
    drawDock();
  }
  function tick() {
    const now = /* @__PURE__ */ new Date();
    time.textContent = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/, "");
    day.textContent = now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    if (now.getSeconds() === 0) {
      mail.again();
      waiting2.textContent = mail.short(s.only !== null);
    }
  }
  function setPanel(on) {
    clearTimeout(timers.panel);
    timers.panel = 0;
    if (on === panelUp) return;
    panelUp = on;
    if (on) {
      setDock(false);
      tick();
      setView("");
      rest.calm();
      drawPlugged();
      drives();
      mail.again();
      draw();
      timers.tick = setInterval(tick, 1e3);
    } else {
      clearInterval(timers.tick);
      if (byKeys) {
        byKeys = false;
        place.typing(false);
      }
    }
    root.classList.toggle("spread", on);
    panel.inert = !on;
    drop.setAttribute("aria-expanded", String(on));
  }
  function setDock(on) {
    clearTimeout(timers.dock);
    timers.dock = 0;
    if (on === dockUp) return;
    dockUp = on;
    if (on) setPanel(false);
    else setPeek("");
    root.classList.toggle("up", on);
    dock.inert = !on;
  }
  function setPeek(key) {
    clearTimeout(timers.peek);
    timers.peek = 0;
    wanted = key;
    showOthers(key === OTHERS && othersButton.isConnected);
    const app = key && apps.find((a) => a.key === key && a.windows.length), el = app && [...dock.children].find((b) => b.dataset.app === key);
    if (!el) return seen.hide();
    const r = el.getBoundingClientRect();
    seen.show(app, r.left + r.width / 2);
  }
  function pointAt(key) {
    const shown = othersUp() ? OTHERS : seen.key;
    if (key === shown) {
      clearTimeout(timers.peek);
      timers.peek = 0;
      wanted = key;
    } else if (key !== wanted || !timers.peek) {
      clearTimeout(timers.peek);
      wanted = key;
      timers.peek = setTimeout(() => setPeek(key), !key ? CLOSE_AFTER : shown ? PEEK_NEXT : PEEK_FIRST);
    }
  }
  function later(name, want, is, set) {
    if (want === is) {
      clearTimeout(timers[name]);
      timers[name] = 0;
    } else if (!timers[name]) timers[name] = setTimeout(() => {
      timers[name] = 0;
      set(want);
    }, want ? OPEN_AFTER : CLOSE_AFTER);
  }
  const inside = (el, x, y, more2 = 0) => {
    const r = el.getBoundingClientRect();
    return x >= r.left - more2 && x <= r.right + more2 && y >= r.top - more2 && y <= r.bottom + more2;
  };
  function mouse(x, y) {
    if (held) return true;
    const W = innerWidth, H = innerHeight, near = bare ? 5 : 40;
    const here = x >= 0 && x <= W && y >= 0 && y <= H + 1;
    if (s.full) {
      setPanel(false);
      setDock(false);
      return false;
    }
    if (!byKeys) later("panel", here && (panelUp ? inside(panel, x, y, 20) : x >= W - near && y >= H - near), panelUp, setPanel);
    const d = dock.getBoundingClientRect();
    later("dock", here && !panelUp && (dockUp ? seen.key && inside(seen.root, x, y, 18) || othersUp() && inside(others, x, y, 18) || x >= d.left - 24 && x <= d.right + 24 && y >= H - d.height - 40 : y >= H - 3 && x > W * 0.2 && x < W * 0.8 || !bare && inside(line, x, y)), dockUp, setDock);
    const at = here && document.elementFromPoint(x, Math.min(y, H - 1));
    if (dockUp) {
      const name = at && at.closest?.("[data-app]")?.dataset.app;
      pointAt(name === OTHERS || othersUp() && inside(others, x, y, 18) ? OTHERS : name && apps.find((a) => a.key === name)?.windows.length ? name : seen.key && inside(seen.root, x, y, 18) ? seen.key : "");
    }
    return Boolean(at && at !== root && root.contains(at));
  }
  root.addEventListener("pointerdown", (e) => {
    if (e.target.type === "range") held = true;
  });
  for (const e of ["pointerup", "pointercancel"]) addEventListener(e, () => {
    held = false;
  });
  addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setPeek("");
      setPanel(false);
      setDock(false);
    }
  });
  draw();
  tick();
  return {
    mouse,
    speed: () => speed,
    leaveAlone: (app, on) => slow.alone((app.windows[0]?.process?.path ?? app.item.path ?? "").toLowerCase(), app.name, on),
    set(next) {
      s = { ...s, ...next };
      if (next.notes) mail.set(next.notes);
      if (next.rest) rest.set(next.rest);
      if (next.rest?.ins) devices = next.rest.ins;
      if (next.windows) lookForPages();
      if ("focused" in next && speed.after) {
        const now = s.windows.find((w) => w.id === s.focused)?.process?.path?.toLowerCase();
        if (now) {
          used.set(now, Date.now());
          if (speed.slowed.includes(now)) checkIdle();
        }
      }
      if (s.full) {
        setPanel(false);
        setDock(false);
      }
      draw();
    },
    /** From its shortcut, so the keyboard goes along. */
    async keys() {
      if (panelUp) return setPanel(false);
      if (s.full) return;
      byKeys = true;
      setPanel(true);
      await place.typing(true);
      panel.querySelector("button")?.focus();
    }
  };
}

// node_modules/@tauri-apps/api/external/tslib/tslib.es6.js
function __classPrivateFieldGet(receiver, state, kind, f) {
  if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
  if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
  return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
}
function __classPrivateFieldSet(receiver, state, value, kind, f) {
  if (kind === "m") throw new TypeError("Private method is not writable");
  if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
  if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
  return kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value), value;
}

// node_modules/@tauri-apps/api/core.js
var _Channel_instances;
var _Channel_onmessage;
var _Channel_nextMessageIndex;
var _Channel_pendingMessages;
var _Channel_messageEndIndex;
var _Channel_deliver;
var _Resource_rid;
var SERIALIZE_TO_IPC_FN = "__TAURI_TO_IPC_KEY__";
function transformCallback(callback, once2 = false) {
  return window.__TAURI_INTERNALS__.transformCallback(callback, once2);
}
var Channel = class {
  constructor(onmessage) {
    _Channel_instances.add(this);
    _Channel_onmessage.set(this, void 0);
    _Channel_nextMessageIndex.set(this, 0);
    _Channel_pendingMessages.set(this, []);
    _Channel_messageEndIndex.set(this, void 0);
    __classPrivateFieldSet(this, _Channel_onmessage, onmessage || (() => {
    }), "f");
    this.id = transformCallback((rawMessage) => {
      const index = rawMessage.index;
      if ("end" in rawMessage) {
        if (index == __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")) {
          this.cleanupCallback();
        } else {
          __classPrivateFieldSet(this, _Channel_messageEndIndex, index, "f");
        }
        return;
      }
      const message = rawMessage.message;
      if (index == __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")) {
        __classPrivateFieldGet(this, _Channel_instances, "m", _Channel_deliver).call(this, message);
        __classPrivateFieldSet(this, _Channel_nextMessageIndex, __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") + 1, "f");
        while (__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") in __classPrivateFieldGet(this, _Channel_pendingMessages, "f")) {
          const message2 = __classPrivateFieldGet(this, _Channel_pendingMessages, "f")[__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")];
          __classPrivateFieldGet(this, _Channel_instances, "m", _Channel_deliver).call(this, message2);
          delete __classPrivateFieldGet(this, _Channel_pendingMessages, "f")[__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")];
          __classPrivateFieldSet(this, _Channel_nextMessageIndex, __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") + 1, "f");
        }
        if (__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") === __classPrivateFieldGet(this, _Channel_messageEndIndex, "f")) {
          this.cleanupCallback();
        }
      } else {
        __classPrivateFieldGet(this, _Channel_pendingMessages, "f")[index] = message;
      }
    });
  }
  cleanupCallback() {
    window.__TAURI_INTERNALS__.unregisterCallback(this.id);
  }
  /**
   * The handler called for every message sent by the Rust side of this channel.
   *
   * Assigning a new handler replaces the previous one; messages that arrived
   * before a handler was set are not replayed, so set it (or pass it to the
   * constructor) before sending the channel to the backend.
   */
  set onmessage(handler) {
    __classPrivateFieldSet(this, _Channel_onmessage, handler, "f");
  }
  get onmessage() {
    return __classPrivateFieldGet(this, _Channel_onmessage, "f");
  }
  [(_Channel_onmessage = /* @__PURE__ */ new WeakMap(), _Channel_nextMessageIndex = /* @__PURE__ */ new WeakMap(), _Channel_pendingMessages = /* @__PURE__ */ new WeakMap(), _Channel_messageEndIndex = /* @__PURE__ */ new WeakMap(), _Channel_instances = /* @__PURE__ */ new WeakSet(), _Channel_deliver = function _Channel_deliver2(message) {
    try {
      __classPrivateFieldGet(this, _Channel_onmessage, "f").call(this, message);
    } catch (error) {
      queueMicrotask(() => {
        throw error;
      });
    }
  }, SERIALIZE_TO_IPC_FN)]() {
    return `__CHANNEL__:${this.id}`;
  }
  toJSON() {
    return this[SERIALIZE_TO_IPC_FN]();
  }
};
async function invoke(cmd, args = {}, options) {
  return window.__TAURI_INTERNALS__.invoke(cmd, args, options);
}
function convertFileSrc(filePath, protocol = "asset") {
  return window.__TAURI_INTERNALS__.convertFileSrc(filePath, protocol);
}
var Resource = class {
  get rid() {
    return __classPrivateFieldGet(this, _Resource_rid, "f");
  }
  constructor(rid) {
    _Resource_rid.set(this, void 0);
    __classPrivateFieldSet(this, _Resource_rid, rid, "f");
  }
  /**
   * Destroys and cleans up this resource from memory.
   * **You should not call any method on this object anymore and should drop any reference to it.**
   *
   * @remarks Uses the `core:resources:allow-close` permission, which is part of
   * the `core:resources:default` permission set enabled by default.
   */
  async close() {
    return invoke("plugin:resources|close", {
      rid: this.rid
    });
  }
  async [(_Resource_rid = /* @__PURE__ */ new WeakMap(), Symbol.asyncDispose)]() {
    await this.close();
  }
};

// node_modules/@tauri-apps/api/event.js
var TauriEvent;
(function(TauriEvent2) {
  TauriEvent2["WINDOW_RESIZED"] = "tauri://resize";
  TauriEvent2["WINDOW_MOVED"] = "tauri://move";
  TauriEvent2["WINDOW_CLOSE_REQUESTED"] = "tauri://close-requested";
  TauriEvent2["WINDOW_DESTROYED"] = "tauri://destroyed";
  TauriEvent2["WINDOW_FOCUS"] = "tauri://focus";
  TauriEvent2["WINDOW_BLUR"] = "tauri://blur";
  TauriEvent2["WINDOW_SCALE_FACTOR_CHANGED"] = "tauri://scale-change";
  TauriEvent2["WINDOW_THEME_CHANGED"] = "tauri://theme-changed";
  TauriEvent2["WINDOW_CREATED"] = "tauri://window-created";
  TauriEvent2["WINDOW_SUSPENDED"] = "tauri://suspended";
  TauriEvent2["WINDOW_RESUMED"] = "tauri://resumed";
  TauriEvent2["WEBVIEW_CREATED"] = "tauri://webview-created";
  TauriEvent2["DRAG_ENTER"] = "tauri://drag-enter";
  TauriEvent2["DRAG_OVER"] = "tauri://drag-over";
  TauriEvent2["DRAG_DROP"] = "tauri://drag-drop";
  TauriEvent2["DRAG_LEAVE"] = "tauri://drag-leave";
})(TauriEvent || (TauriEvent = {}));
async function _unlisten(event, eventId) {
  window.__TAURI_EVENT_PLUGIN_INTERNALS__.unregisterListener(event, eventId);
  await invoke("plugin:event|unlisten", {
    event,
    eventId
  });
}
async function listen(event, handler, options) {
  var _a;
  const target = typeof (options === null || options === void 0 ? void 0 : options.target) === "string" ? { kind: "AnyLabel", label: options.target } : (_a = options === null || options === void 0 ? void 0 : options.target) !== null && _a !== void 0 ? _a : { kind: "Any" };
  return invoke("plugin:event|listen", {
    event,
    target,
    handler: transformCallback(handler)
  }).then((eventId) => {
    return async () => _unlisten(event, eventId);
  });
}
async function once(event, handler, options) {
  return listen(event, (eventData) => {
    void _unlisten(event, eventData.id);
    handler(eventData);
  }, options);
}
async function emit(event, payload) {
  await invoke("plugin:event|emit", {
    event,
    payload
  });
}
async function emitTo(target, event, payload) {
  const eventTarget = typeof target === "string" ? { kind: "AnyLabel", label: target } : target;
  await invoke("plugin:event|emit_to", {
    target: eventTarget,
    event,
    payload
  });
}

// node_modules/@seelen-ui/lib/dist/esm/gen/handlers/commands.js
var SeelenCommand;
(function(SeelenCommand2) {
  SeelenCommand2["StateGetVirtualDesktops"] = "get_virtual_desktops";
  SeelenCommand2["SwitchWorkspace"] = "switch_workspace";
  SeelenCommand2["CreateWorkspace"] = "create_workspace";
  SeelenCommand2["CreateWorkspaceRow"] = "create_workspace_row";
  SeelenCommand2["DestroyWorkspace"] = "destroy_workspace";
  SeelenCommand2["RenameWorkspace"] = "rename_workspace";
  SeelenCommand2["MoveWindowToWorkspace"] = "move_window_to_workspace";
  SeelenCommand2["WallpaperNext"] = "wallpaper_next";
  SeelenCommand2["WallpaperPrev"] = "wallpaper_prev";
  SeelenCommand2["WallpaperSaveThumbnail"] = "wallpaper_save_thumbnail";
  SeelenCommand2["SetAsWallpaper"] = "set_as_wallpaper";
  SeelenCommand2["LogFromWebview"] = "log_from_webview";
  SeelenCommand2["OpenFile"] = "open_file";
  SeelenCommand2["SelectFileOnExplorer"] = "select_file_on_explorer";
  SeelenCommand2["Run"] = "run";
  SeelenCommand2["AppExit"] = "app_exit";
  SeelenCommand2["AppRestart"] = "app_restart";
  SeelenCommand2["GetInstallationInformation"] = "get_installation_information";
  SeelenCommand2["GetFocusedApp"] = "get_focused_app";
  SeelenCommand2["GetMousePosition"] = "get_mouse_position";
  SeelenCommand2["GetKeyState"] = "get_key_state";
  SeelenCommand2["GetUserEnvs"] = "get_user_envs";
  SeelenCommand2["ShowStartMenu"] = "show_start_menu";
  SeelenCommand2["GetIcon"] = "get_icon";
  SeelenCommand2["ShowDesktop"] = "show_desktop";
  SeelenCommand2["RequestToUserInputShortcut"] = "request_to_user_input_shortcut";
  SeelenCommand2["CheckForUpdates"] = "check_for_updates";
  SeelenCommand2["InstallLastAvailableUpdate"] = "install_last_available_update";
  SeelenCommand2["SystemGetMonitors"] = "get_connected_monitors";
  SeelenCommand2["SetMonitorHdr"] = "set_monitor_hdr";
  SeelenCommand2["SetMonitorBrightness"] = "set_monitor_brightness";
  SeelenCommand2["SystemGetColors"] = "get_system_colors";
  SeelenCommand2["SystemSetAccentColor"] = "set_system_accent_color";
  SeelenCommand2["SystemGetDarkMode"] = "get_system_dark_mode";
  SeelenCommand2["SystemSetDarkMode"] = "set_system_dark_mode";
  SeelenCommand2["SystemEnumSettings"] = "enum_system_settings";
  SeelenCommand2["SystemGetNightLightSettings"] = "get_system_night_light_settings";
  SeelenCommand2["SystemGetNightLightEnabled"] = "get_system_night_light_enabled";
  SeelenCommand2["SystemSetNightLightEnabled"] = "set_system_night_light_enabled";
  SeelenCommand2["SystemSetNightLightColorTemperature"] = "set_system_night_light_color_temperature";
  SeelenCommand2["SystemGetLanguages"] = "get_system_languages";
  SeelenCommand2["SystemSetKeyboardLayout"] = "set_system_keyboard_layout";
  SeelenCommand2["SystemGetImeState"] = "get_ime_state";
  SeelenCommand2["RegisterAppBar"] = "register_app_bar";
  SeelenCommand2["UnregisterAppBar"] = "unregister_app_bar";
  SeelenCommand2["StateGetDefaultSettings"] = "state_get_default_settings";
  SeelenCommand2["StateGetDefaultMonitorSettings"] = "state_get_default_monitor_settings";
  SeelenCommand2["StateGetDefaultWallpaperSettings"] = "state_get_default_wallpaper_settings";
  SeelenCommand2["SetAutoStart"] = "set_auto_start";
  SeelenCommand2["GetAutoStartStatus"] = "get_auto_start_status";
  SeelenCommand2["RemoveResource"] = "remove_resource";
  SeelenCommand2["StateGetWegItems"] = "state_get_weg_items";
  SeelenCommand2["StateWriteWegItems"] = "state_write_weg_items";
  SeelenCommand2["StateGetToolbarItems"] = "state_get_toolbar_items";
  SeelenCommand2["StateWriteToolbarItems"] = "state_write_toolbar_items";
  SeelenCommand2["StateGetSettings"] = "state_get_settings";
  SeelenCommand2["StateWriteSettings"] = "state_write_settings";
  SeelenCommand2["StateGetSettingsByApp"] = "state_get_settings_by_app";
  SeelenCommand2["StateGetThemes"] = "state_get_themes";
  SeelenCommand2["StateGetPlugins"] = "state_get_plugins";
  SeelenCommand2["StateGetWidgets"] = "state_get_widgets";
  SeelenCommand2["StateGetIconPacks"] = "state_get_icon_packs";
  SeelenCommand2["StateGetWallpapers"] = "state_get_wallpapers";
  SeelenCommand2["StateGetSystemShortcuts"] = "state_get_system_shortcuts";
  SeelenCommand2["StateSetCustomIconPack"] = "state_add_icon_to_custom_icon_pack";
  SeelenCommand2["StateDeleteCachedIcons"] = "state_delete_cached_icons";
  SeelenCommand2["RegisterUserCustomAppIcon"] = "register_user_custom_app_icon";
  SeelenCommand2["DeleteUserCustomAppIcon"] = "delete_user_custom_app_icon";
  SeelenCommand2["StateRequestWallpaperAddition"] = "state_request_wallpaper_addition";
  SeelenCommand2["StateGetPerformanceMode"] = "state_get_performance_mode";
  SeelenCommand2["StateGetRunningSeasonEvent"] = "get_running_season_event";
  SeelenCommand2["DebugGetWidgetsStatuses"] = "debug_get_widgets_statuses";
  SeelenCommand2["DebugOpenDevTools"] = "debug_open_dev_tools";
  SeelenCommand2["TriggerWidget"] = "trigger_widget";
  SeelenCommand2["DismissWidget"] = "dismiss_widget";
  SeelenCommand2["TriggerContextMenu"] = "trigger_context_menu";
  SeelenCommand2["TriggerDialog"] = "trigger_dialog";
  SeelenCommand2["SetCurrentWidgetStatus"] = "set_current_widget_status";
  SeelenCommand2["GetSelfWindowId"] = "get_self_window_handle";
  SeelenCommand2["NormalizeSelfDevicePixelRatio"] = "normalize_self_device_pixel_ratio";
  SeelenCommand2["SetSelfPosition"] = "set_self_position";
  SeelenCommand2["SetSelfZOrder"] = "set_self_z_order";
  SeelenCommand2["RequestFocus"] = "request_focus";
  SeelenCommand2["WriteFile"] = "write_data_file";
  SeelenCommand2["ReadFile"] = "read_data_file";
  SeelenCommand2["GetWidgetPermissions"] = "get_widget_permissions";
  SeelenCommand2["SetWidgetPermissions"] = "set_widget_permissions";
  SeelenCommand2["GetUser"] = "get_user";
  SeelenCommand2["GetUserFolderContent"] = "get_user_folder_content";
  SeelenCommand2["GetUserAppWindows"] = "get_user_app_windows";
  SeelenCommand2["GetUserAppWindowsPreviews"] = "get_user_app_windows_previews";
  SeelenCommand2["GetUserAppWindowsColors"] = "get_user_app_windows_colors";
  SeelenCommand2["UpdateWindowPreviews"] = "update_window_previews";
  SeelenCommand2["ClearWindowPreviews"] = "clear_window_previews";
  SeelenCommand2["GetMediaDevices"] = "get_media_devices";
  SeelenCommand2["GetMediaSessions"] = "get_media_sessions";
  SeelenCommand2["MediaPrev"] = "media_prev";
  SeelenCommand2["MediaTogglePlayPause"] = "media_toggle_play_pause";
  SeelenCommand2["MediaNext"] = "media_next";
  SeelenCommand2["MediaSeek"] = "media_seek";
  SeelenCommand2["SetVolumeLevel"] = "set_volume_level";
  SeelenCommand2["MediaToggleMute"] = "media_toggle_mute";
  SeelenCommand2["MediaSetDefaultDevice"] = "media_set_default_device";
  SeelenCommand2["GetMediaWaveform"] = "get_media_waveform";
  SeelenCommand2["GetSelfToken"] = "get_self_token";
  SeelenCommand2["GetPowerStatus"] = "get_power_status";
  SeelenCommand2["GetPowerMode"] = "get_power_mode";
  SeelenCommand2["GetBatteries"] = "get_batteries";
  SeelenCommand2["LogOut"] = "log_out";
  SeelenCommand2["Suspend"] = "suspend";
  SeelenCommand2["Hibernate"] = "hibernate";
  SeelenCommand2["HasPendingOsUpdates"] = "has_pending_os_updates";
  SeelenCommand2["Restart"] = "restart";
  SeelenCommand2["Shutdown"] = "shutdown";
  SeelenCommand2["Lock"] = "lock";
  SeelenCommand2["WegCloseApp"] = "weg_close_app";
  SeelenCommand2["WegKillApp"] = "weg_kill_app";
  SeelenCommand2["WegToggleWindowState"] = "weg_toggle_window_state";
  SeelenCommand2["WegPinItem"] = "weg_pin_item";
  SeelenCommand2["WegImportPinnedTaskbarItems"] = "weg_import_pinned_taskbar_items";
  SeelenCommand2["GetAppJumpList"] = "get_app_jump_list";
  SeelenCommand2["LaunchJumpListEntry"] = "launch_jump_list_entry";
  SeelenCommand2["RemoveJumpListEntry"] = "remove_jump_list_entry";
  SeelenCommand2["SetJumpListEntryPinned"] = "set_jump_list_entry_pinned";
  SeelenCommand2["WmGetRenderTree"] = "wm_get_render_tree";
  SeelenCommand2["SetAppWindowsPositions"] = "set_app_windows_positions";
  SeelenCommand2["WmSetStackActiveWindow"] = "wm_set_stack_active_window";
  SeelenCommand2["WlanScan"] = "wlan_scan";
  SeelenCommand2["WlanConnect"] = "wlan_connect";
  SeelenCommand2["WlanDisconnect"] = "wlan_disconnect";
  SeelenCommand2["WlanForget"] = "wlan_forget";
  SeelenCommand2["GetNetworkAdapters"] = "get_network_adapters";
  SeelenCommand2["GetNetworkInternetConnection"] = "get_network_internet_connection";
  SeelenCommand2["GetNetworkHotspot"] = "get_network_hotspot";
  SeelenCommand2["SetNetworkHotspotState"] = "set_network_hotspot_state";
  SeelenCommand2["GetSystemTrayIcons"] = "get_system_tray_icons";
  SeelenCommand2["SendSystemTrayIconAction"] = "send_system_tray_icon_action";
  SeelenCommand2["SetSystemTrayIconPromoted"] = "set_system_tray_icon_promoted";
  SeelenCommand2["SetSystemTrayIconsOrder"] = "set_system_tray_icons_order";
  SeelenCommand2["GetNotifications"] = "get_notifications";
  SeelenCommand2["NotificationsClose"] = "notifications_close";
  SeelenCommand2["NotificationsCloseAll"] = "notifications_close_all";
  SeelenCommand2["ActivateNotification"] = "activate_notification";
  SeelenCommand2["GetRadios"] = "get_radios";
  SeelenCommand2["SetRadioState"] = "set_radios_state";
  SeelenCommand2["GetSystemDisks"] = "get_system_disks";
  SeelenCommand2["GetSystemNetwork"] = "get_system_network";
  SeelenCommand2["GetSystemMemory"] = "get_system_memory";
  SeelenCommand2["GetSystemCores"] = "get_system_cores";
  SeelenCommand2["GetSystemGpus"] = "get_system_gpus";
  SeelenCommand2["GetBluetoothDevices"] = "get_bluetooth_devices";
  SeelenCommand2["StartBluetoothScanning"] = "start_bluetooth_scanning";
  SeelenCommand2["StopBluetoothScanning"] = "stop_bluetooth_scanning";
  SeelenCommand2["RequestPairBluetoothDevice"] = "request_pair_bluetooth_device";
  SeelenCommand2["ConfirmBluetoothDevicePairing"] = "confirm_bluetooth_device_pairing";
  SeelenCommand2["DisconnectBluetoothDevice"] = "disconnect_bluetooth_device";
  SeelenCommand2["ConnectBluetoothDevice"] = "connect_bluetooth_device";
  SeelenCommand2["ForgetBluetoothDevice"] = "forget_bluetooth_device";
  SeelenCommand2["GetStartMenuItems"] = "get_start_menu_items";
  SeelenCommand2["GetNativeStartMenu"] = "get_native_start_menu";
  SeelenCommand2["GetTrashBinInfo"] = "get_trash_bin_info";
  SeelenCommand2["TrashBinEmpty"] = "trash_bin_empty";
  SeelenCommand2["GetSeelenSession"] = "get_seelen_session";
  SeelenCommand2["SeelenLogin"] = "seelen_login";
  SeelenCommand2["SeelenLogout"] = "seelen_logout";
  SeelenCommand2["GetBackupStatus"] = "get_backup_status";
  SeelenCommand2["ClipboardGetData"] = "clipboard_get_data";
  SeelenCommand2["ClipboardDeleteEntry"] = "clipboard_delete_entry";
  SeelenCommand2["ClipboardClearHistory"] = "clipboard_clear_history";
  SeelenCommand2["ClipboardSetContent"] = "clipboard_set_content";
  SeelenCommand2["ClipboardPaste"] = "clipboard_paste";
  SeelenCommand2["ClipboardPinEntry"] = "clipboard_pin_entry";
  SeelenCommand2["ClipboardUnpinEntry"] = "clipboard_unpin_entry";
  SeelenCommand2["GetFonts"] = "get_fonts";
  SeelenCommand2["GetFocusAssist"] = "get_focus_assist";
  SeelenCommand2["SetFocusAssist"] = "set_focus_assist";
  SeelenCommand2["GetNotificationsMode"] = "get_notifications_mode";
  SeelenCommand2["SetNotificationsMode"] = "set_notifications_mode";
})(SeelenCommand || (SeelenCommand = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/handlers/events.js
var SeelenEvent;
(function(SeelenEvent2) {
  SeelenEvent2["VirtualDesktopsChanged"] = "virtual-desktops::changed";
  SeelenEvent2["GlobalFocusChanged"] = "global-focus-changed";
  SeelenEvent2["GlobalMouseMove"] = "global-mouse-move";
  SeelenEvent2["SystemMonitorsChanged"] = "system::monitors-changed";
  SeelenEvent2["SystemLanguagesChanged"] = "system::languages-changed";
  SeelenEvent2["SystemImeStateChanged"] = "system::ime-state-changed";
  SeelenEvent2["UserChanged"] = "user-changed";
  SeelenEvent2["UserFolderChanged"] = "user::known-folder-changed";
  SeelenEvent2["UserAppWindowsChanged"] = "user::windows-changed";
  SeelenEvent2["UserAppWindowsPreviewsChanged"] = "user::windows-previews-changed";
  SeelenEvent2["UserAppWindowsColorsChanged"] = "user::windows-colors-changed";
  SeelenEvent2["MediaSessions"] = "media-sessions";
  SeelenEvent2["MediaDevices"] = "media::devices";
  SeelenEvent2["MediaInputs"] = "media-inputs";
  SeelenEvent2["MediaOutputs"] = "media-outputs";
  SeelenEvent2["MediaWaveform"] = "media::waveform";
  SeelenEvent2["NetworkAdapters"] = "network-adapters";
  SeelenEvent2["NetworkInternetConnection"] = "network-internet-connection";
  SeelenEvent2["NetworkWlanScanned"] = "wlan-scanned";
  SeelenEvent2["NetworkHotspotChanged"] = "network-hotspot-changed";
  SeelenEvent2["PowerStatus"] = "power-status";
  SeelenEvent2["PowerMode"] = "power-mode";
  SeelenEvent2["BatteriesStatus"] = "batteries-status";
  SeelenEvent2["ColorsChanged"] = "colors-changed";
  SeelenEvent2["DarkModeChanged"] = "dark-mode-changed";
  SeelenEvent2["SystemFontsChanged"] = "system::fonts-changed";
  SeelenEvent2["WMSetReservation"] = "wm::set-reservation";
  SeelenEvent2["WMForceRetiling"] = "wm::force-retiling";
  SeelenEvent2["WMTreeChanged"] = "wm::tree-changed";
  SeelenEvent2["StateSettingsChanged"] = "settings-changed";
  SeelenEvent2["StateThemesChanged"] = "themes";
  SeelenEvent2["StateIconPacksChanged"] = "icon-packs";
  SeelenEvent2["StatePluginsChanged"] = "plugins-changed";
  SeelenEvent2["StateWidgetsChanged"] = "widgets-changed";
  SeelenEvent2["WidgetPermissionsChanged"] = "widget::permissions-changed";
  SeelenEvent2["StateWallpapersChanged"] = "UserResources::wallpapers-changed";
  SeelenEvent2["StateRunningSeasonEventChanged"] = "season-event::running-changed";
  SeelenEvent2["SystemTrayChanged"] = "system-tray::changed";
  SeelenEvent2["StatePerformanceModeChanged"] = "state::performance-mode-changed";
  SeelenEvent2["WidgetTriggered"] = "widget::triggered";
  SeelenEvent2["WidgetDismissed"] = "widget::dismissed";
  SeelenEvent2["RadiosChanged"] = "radio::changed";
  SeelenEvent2["SystemDisksChanged"] = "system::disks-changed";
  SeelenEvent2["SystemNetworkChanged"] = "system::network-changed";
  SeelenEvent2["SystemMemoryChanged"] = "system::memory-changed";
  SeelenEvent2["SystemCoresChanged"] = "system::cores-changed";
  SeelenEvent2["SystemGpusChanged"] = "system::gpus-changed";
  SeelenEvent2["BluetoothDevicesChanged"] = "bluetooth-devices-changed";
  SeelenEvent2["StartMenuItemsChanged"] = "start-menu::items-changed";
  SeelenEvent2["WegAddItem"] = "weg::add-item";
  SeelenEvent2["WegItemsChanged"] = "weg::items-changed";
  SeelenEvent2["JumpListsChanged"] = "jump-lists::changed";
  SeelenEvent2["TrashBinChanged"] = "trash-bin::changed";
  SeelenEvent2["SeelenSessionChanged"] = "session::changed";
  SeelenEvent2["SeelenBackupStatusChanged"] = "backup::status-changed";
  SeelenEvent2["ClipboardDataChanged"] = "clipboard::data-changed";
  SeelenEvent2["FocusAssistChanged"] = "focus-assist::changed";
  SeelenEvent2["NotificationsModeChanged"] = "notifications::mode-changed";
  SeelenEvent2["Notifications"] = "notifications";
  SeelenEvent2["PluginEnabled"] = "plugin::enabled";
  SeelenEvent2["ShortcutsPaused"] = "shortcuts::paused";
  SeelenEvent2["WidgetDebugInfoChanged"] = "widget::debug-info-changed";
})(SeelenEvent || (SeelenEvent = {}));

// node_modules/@seelen-ui/lib/dist/esm/src/handlers/events_channel.js
var RECONNECT_MIN_DELAY_MS = 250;
var RECONNECT_MAX_DELAY_MS = 5e3;
var GLOBAL_KEY = Symbol.for("@seelen-ui/lib/events-channel");
var EventsChannel = class {
  #socket = null;
  #connecting = false;
  #credentials = null;
  #reconnectDelay = RECONNECT_MIN_DELAY_MS;
  #reconnectTimer = null;
  #nextListenerId = 1;
  /** event -> listener id -> callback */
  #listeners = /* @__PURE__ */ new Map();
  /** event -> server side subscription */
  #subscriptions = /* @__PURE__ */ new Map();
  /**
   * event -> resolvers waiting for an ack, in sending order.
   * The server acks in the same order it receives the subscriptions.
   */
  #pendingAcks = /* @__PURE__ */ new Map();
  async subscribe(event, cb) {
    let listeners = this.#listeners.get(event);
    if (!listeners) {
      listeners = /* @__PURE__ */ new Map();
      this.#listeners.set(event, listeners);
    }
    const id = this.#nextListenerId++;
    listeners.set(id, cb);
    let subscription = this.#subscriptions.get(event);
    if (!subscription) {
      subscription = createSubscription();
      this.#subscriptions.set(event, subscription);
      this.#requestSubscription(event, subscription);
      this.#connect();
    }
    await subscription.ready;
    return () => this.#unsubscribe(event, id);
  }
  #unsubscribe(event, id) {
    const listeners = this.#listeners.get(event);
    if (!listeners?.delete(id) || listeners.size > 0) {
      return;
    }
    this.#listeners.delete(event);
    this.#subscriptions.delete(event);
    this.#send({ type: "unsubscribe", event });
  }
  /** Sends the subscription if connected, otherwise it is sent on (re)connection. */
  #requestSubscription(event, subscription) {
    if (this.#send({ type: "subscribe", event })) {
      let queue = this.#pendingAcks.get(event);
      if (!queue) {
        queue = [];
        this.#pendingAcks.set(event, queue);
      }
      queue.push(subscription.resolve);
    }
  }
  #send(message) {
    if (this.#socket?.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.#socket.send(JSON.stringify(message));
    return true;
  }
  async #connect() {
    if (this.#socket || this.#connecting) {
      return;
    }
    this.#connecting = true;
    try {
      this.#credentials ??= invoke(SeelenCommand.GetSelfToken);
      const { token, endpoint } = await this.#credentials;
      const socket = new WebSocket(`${endpoint}?token=${encodeURIComponent(token)}`);
      socket.onopen = () => this.#onOpen();
      socket.onmessage = (e) => this.#onMessage(e.data);
      socket.onclose = () => this.#onClose(socket);
      this.#socket = socket;
    } catch (error) {
      console.error("Failed to connect to the events channel:", error);
      this.#credentials = null;
      this.#onConnectionLost();
    } finally {
      this.#connecting = false;
    }
  }
  #onOpen() {
    this.#reconnectDelay = RECONNECT_MIN_DELAY_MS;
    for (const [event, subscription] of this.#subscriptions) {
      this.#requestSubscription(event, subscription);
    }
  }
  #onMessage(data) {
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    if (message.type === "ack") {
      this.#pendingAcks.get(message.event)?.shift()?.();
      return;
    }
    const listeners = this.#listeners.get(message.event);
    if (!listeners) {
      return;
    }
    for (const [id, cb] of listeners) {
      try {
        cb({ event: message.event, id, payload: message.payload });
      } catch (error) {
        console.error(`Error on listener of ${message.event}:`, error);
      }
    }
  }
  #onClose(socket) {
    if (this.#socket === socket) {
      this.#socket = null;
      this.#onConnectionLost();
    }
  }
  #onConnectionLost() {
    this.#pendingAcks.clear();
    for (const subscription of this.#subscriptions.values()) {
      subscription.resolve();
    }
    if (this.#listeners.size === 0 || this.#reconnectTimer) {
      return;
    }
    this.#reconnectTimer = setTimeout(() => {
      this.#reconnectTimer = null;
      this.#connect();
    }, this.#reconnectDelay);
    this.#reconnectDelay = Math.min(this.#reconnectDelay * 2, RECONNECT_MAX_DELAY_MS);
  }
};
function createSubscription() {
  let resolve;
  const ready = new Promise((r) => resolve = r);
  return { ready, resolve };
}
function getEventsChannel() {
  const global = globalThis;
  return global[GLOBAL_KEY] ??= new EventsChannel();
}

// node_modules/@seelen-ui/lib/dist/esm/src/handlers/mod.js
function invoke2(...args) {
  const [command, commandArgs] = args;
  return invoke(command, commandArgs);
}
function subscribe(event, cb) {
  return getEventsChannel().subscribe(event, cb);
}

// node_modules/@seelen-ui/lib/dist/esm/src/utils/State.js
async function newFromInvoke(Class, command, args) {
  return new Class(await invoke(command, args));
}
function newOnEvent(cb, Class, event, options) {
  return listen(event, (eventData) => {
    cb(new Class(eventData.payload));
  }, options);
}

// node_modules/@seelen-ui/lib/dist/esm/gen/types/AdapterStatus.js
var AdapterStatus;
(function(AdapterStatus2) {
  AdapterStatus2["up"] = "up";
  AdapterStatus2["down"] = "down";
})(AdapterStatus || (AdapterStatus = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/Alignment.js
var Alignment;
(function(Alignment2) {
  Alignment2["Start"] = "Start";
  Alignment2["Center"] = "Center";
  Alignment2["End"] = "End";
})(Alignment || (Alignment = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/AppBarEdge.js
var AppBarEdge;
(function(AppBarEdge2) {
  AppBarEdge2["Top"] = "Top";
  AppBarEdge2["Left"] = "Left";
  AppBarEdge2["Bottom"] = "Bottom";
  AppBarEdge2["Right"] = "Right";
})(AppBarEdge || (AppBarEdge = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/AppExtraFlag.js
var AppExtraFlag;
(function(AppExtraFlag2) {
  AppExtraFlag2["NoInteractive"] = "NoInteractive";
  AppExtraFlag2["WmFloat"] = "WmFloat";
  AppExtraFlag2["WmForce"] = "WmForce";
  AppExtraFlag2["WmUnmanage"] = "WmUnmanage";
  AppExtraFlag2["VdPinned"] = "VdPinned";
  AppExtraFlag2["Unknown"] = "Unknown";
})(AppExtraFlag || (AppExtraFlag = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/AppIdentifierType.js
var AppIdentifierType;
(function(AppIdentifierType2) {
  AppIdentifierType2["Exe"] = "Exe";
  AppIdentifierType2["Class"] = "Class";
  AppIdentifierType2["Title"] = "Title";
  AppIdentifierType2["Path"] = "Path";
})(AppIdentifierType || (AppIdentifierType = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/BadgeGlyph.js
var BadgeGlyph;
(function(BadgeGlyph2) {
  BadgeGlyph2["None"] = "None";
  BadgeGlyph2["Activity"] = "Activity";
  BadgeGlyph2["Alarm"] = "Alarm";
  BadgeGlyph2["Alert"] = "Alert";
  BadgeGlyph2["Attention"] = "Attention";
  BadgeGlyph2["Available"] = "Available";
  BadgeGlyph2["Away"] = "Away";
  BadgeGlyph2["Busy"] = "Busy";
  BadgeGlyph2["Error"] = "Error";
  BadgeGlyph2["NewMessage"] = "NewMessage";
  BadgeGlyph2["Paused"] = "Paused";
  BadgeGlyph2["Playing"] = "Playing";
  BadgeGlyph2["Unavailable"] = "Unavailable";
  BadgeGlyph2["Unknown"] = "Unknown";
})(BadgeGlyph || (BadgeGlyph = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/CanvasSize.js
var CanvasSize;
(function(CanvasSize2) {
  CanvasSize2["Small"] = "Small";
  CanvasSize2["Medium"] = "Medium";
  CanvasSize2["Large"] = "Large";
})(CanvasSize || (CanvasSize = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/Comparator.js
var Comparator;
(function(Comparator2) {
  Comparator2["eq"] = "eq";
  Comparator2["ne"] = "ne";
  Comparator2["lt"] = "lt";
  Comparator2["le"] = "le";
  Comparator2["gt"] = "gt";
  Comparator2["ge"] = "ge";
})(Comparator || (Comparator = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/FancyToolbarSide.js
var FancyToolbarSide;
(function(FancyToolbarSide2) {
  FancyToolbarSide2["Top"] = "Top";
  FancyToolbarSide2["Bottom"] = "Bottom";
})(FancyToolbarSide || (FancyToolbarSide = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/FolderType.js
var FolderType;
(function(FolderType2) {
  FolderType2["Recent"] = "Recent";
  FolderType2["Desktop"] = "Desktop";
  FolderType2["Downloads"] = "Downloads";
  FolderType2["Documents"] = "Documents";
  FolderType2["Music"] = "Music";
  FolderType2["Pictures"] = "Pictures";
  FolderType2["Videos"] = "Videos";
})(FolderType || (FolderType = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/HideMode.js
var HideMode;
(function(HideMode2) {
  HideMode2["Never"] = "Never";
  HideMode2["Always"] = "Always";
  HideMode2["OnOverlap"] = "OnOverlap";
})(HideMode || (HideMode = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/HotspotState.js
var HotspotState;
(function(HotspotState2) {
  HotspotState2["unknown"] = "unknown";
  HotspotState2["on"] = "on";
  HotspotState2["off"] = "off";
  HotspotState2["inTransition"] = "inTransition";
})(HotspotState || (HotspotState = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/JumpListCategoryKind.js
var JumpListCategoryKind;
(function(JumpListCategoryKind2) {
  JumpListCategoryKind2["Pinned"] = "Pinned";
  JumpListCategoryKind2["Recent"] = "Recent";
  JumpListCategoryKind2["Frequent"] = "Frequent";
  JumpListCategoryKind2["Tasks"] = "Tasks";
  JumpListCategoryKind2["Custom"] = "Custom";
})(JumpListCategoryKind || (JumpListCategoryKind = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/MatchingStrategy.js
var MatchingStrategy;
(function(MatchingStrategy2) {
  MatchingStrategy2["Equals"] = "Equals";
  MatchingStrategy2["StartsWith"] = "StartsWith";
  MatchingStrategy2["EndsWith"] = "EndsWith";
  MatchingStrategy2["Contains"] = "Contains";
  MatchingStrategy2["Regex"] = "Regex";
})(MatchingStrategy || (MatchingStrategy = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/MediaDeviceType.js
var MediaDeviceType;
(function(MediaDeviceType2) {
  MediaDeviceType2["input"] = "input";
  MediaDeviceType2["output"] = "output";
})(MediaDeviceType || (MediaDeviceType = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/MixBlendMode.js
var MixBlendMode;
(function(MixBlendMode2) {
  MixBlendMode2["normal"] = "normal";
  MixBlendMode2["multiply"] = "multiply";
  MixBlendMode2["screen"] = "screen";
  MixBlendMode2["overlay"] = "overlay";
  MixBlendMode2["darken"] = "darken";
  MixBlendMode2["lighten"] = "lighten";
  MixBlendMode2["color-dodge"] = "color-dodge";
  MixBlendMode2["color-burn"] = "color-burn";
  MixBlendMode2["hard-light"] = "hard-light";
  MixBlendMode2["soft-light"] = "soft-light";
  MixBlendMode2["difference"] = "difference";
  MixBlendMode2["exclusion"] = "exclusion";
  MixBlendMode2["hue"] = "hue";
  MixBlendMode2["saturation"] = "saturation";
  MixBlendMode2["color"] = "color";
  MixBlendMode2["luminosity"] = "luminosity";
  MixBlendMode2["plus-darker"] = "plus-darker";
  MixBlendMode2["plus-lighter"] = "plus-lighter";
})(MixBlendMode || (MixBlendMode = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/MultimonitorBehaviour.js
var MultimonitorBehaviour;
(function(MultimonitorBehaviour2) {
  MultimonitorBehaviour2["PerMonitor"] = "PerMonitor";
  MultimonitorBehaviour2["Extend"] = "Extend";
})(MultimonitorBehaviour || (MultimonitorBehaviour = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/NotificationsMode.js
var NotificationsMode;
(function(NotificationsMode2) {
  NotificationsMode2["All"] = "All";
  NotificationsMode2["PriorityOnly"] = "PriorityOnly";
  NotificationsMode2["AlarmsOnly"] = "AlarmsOnly";
})(NotificationsMode || (NotificationsMode = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ObjectFit.js
var ObjectFit;
(function(ObjectFit2) {
  ObjectFit2["fill"] = "fill";
  ObjectFit2["contain"] = "contain";
  ObjectFit2["cover"] = "cover";
})(ObjectFit || (ObjectFit = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ObjectPosition.js
var ObjectPosition;
(function(ObjectPosition2) {
  ObjectPosition2["top"] = "top";
  ObjectPosition2["center"] = "center";
  ObjectPosition2["bottom"] = "bottom";
  ObjectPosition2["left"] = "left";
  ObjectPosition2["right"] = "right";
})(ObjectPosition || (ObjectPosition = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/OldWegItemSubtype.js
var OldWegItemSubtype;
(function(OldWegItemSubtype2) {
  OldWegItemSubtype2["File"] = "File";
  OldWegItemSubtype2["Folder"] = "Folder";
  OldWegItemSubtype2["App"] = "App";
  OldWegItemSubtype2["UnknownV2_1_6"] = "UnknownV2_1_6";
})(OldWegItemSubtype || (OldWegItemSubtype = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/Operand.js
var Operand;
(function(Operand2) {
  Operand2["tiling-windows"] = "tiling-windows";
  Operand2["is-reindexing"] = "is-reindexing";
})(Operand || (Operand = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/PerformanceMode.js
var PerformanceMode;
(function(PerformanceMode2) {
  PerformanceMode2["Disabled"] = "Disabled";
  PerformanceMode2["Minimal"] = "Minimal";
  PerformanceMode2["Extreme"] = "Extreme";
})(PerformanceMode || (PerformanceMode = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/PlaybackSpeed.js
var PlaybackSpeed;
(function(PlaybackSpeed2) {
  PlaybackSpeed2["xDot25"] = "xDot25";
  PlaybackSpeed2["xDot5"] = "xDot5";
  PlaybackSpeed2["xDot75"] = "xDot75";
  PlaybackSpeed2["x1"] = "x1";
  PlaybackSpeed2["x1Dot25"] = "x1Dot25";
  PlaybackSpeed2["x1Dot5"] = "x1Dot5";
  PlaybackSpeed2["x1Dot75"] = "x1Dot75";
  PlaybackSpeed2["x2"] = "x2";
})(PlaybackSpeed || (PlaybackSpeed = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/PowerMode.js
var PowerMode;
(function(PowerMode2) {
  PowerMode2["BatterySaver"] = "BatterySaver";
  PowerMode2["BetterBattery"] = "BetterBattery";
  PowerMode2["Balanced"] = "Balanced";
  PowerMode2["HighPerformance"] = "HighPerformance";
  PowerMode2["MaxPerformance"] = "MaxPerformance";
  PowerMode2["GameMode"] = "GameMode";
  PowerMode2["MixedReality"] = "MixedReality";
  PowerMode2["Unknown"] = "Unknown";
})(PowerMode || (PowerMode = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/RadioDeviceKind.js
var RadioDeviceKind;
(function(RadioDeviceKind2) {
  RadioDeviceKind2["Other"] = "Other";
  RadioDeviceKind2["WiFi"] = "WiFi";
  RadioDeviceKind2["MobileBroadband"] = "MobileBroadband";
  RadioDeviceKind2["Bluetooth"] = "Bluetooth";
  RadioDeviceKind2["FM"] = "FM";
})(RadioDeviceKind || (RadioDeviceKind = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ResourceAttribute.js
var ResourceAttribute;
(function(ResourceAttribute2) {
  ResourceAttribute2["NotWorking"] = "NotWorking";
  ResourceAttribute2["StaffLiked"] = "StaffLiked";
  ResourceAttribute2["Promoted"] = "Promoted";
})(ResourceAttribute || (ResourceAttribute = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ResourceKind.js
var ResourceKind;
(function(ResourceKind2) {
  ResourceKind2["Theme"] = "Theme";
  ResourceKind2["IconPack"] = "IconPack";
  ResourceKind2["Widget"] = "Widget";
  ResourceKind2["Plugin"] = "Plugin";
  ResourceKind2["Wallpaper"] = "Wallpaper";
  ResourceKind2["SoundPack"] = "SoundPack";
})(ResourceKind || (ResourceKind = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ResourceStatus.js
var ResourceStatus;
(function(ResourceStatus2) {
  ResourceStatus2["Draft"] = "Draft";
  ResourceStatus2["Reviewing"] = "Reviewing";
  ResourceStatus2["Rejected"] = "Rejected";
  ResourceStatus2["Published"] = "Published";
  ResourceStatus2["Deleted"] = "Deleted";
})(ResourceStatus || (ResourceStatus = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/SeelenWegMode.js
var SeelenWegMode;
(function(SeelenWegMode2) {
  SeelenWegMode2["FullWidth"] = "FullWidth";
  SeelenWegMode2["MinContent"] = "MinContent";
})(SeelenWegMode || (SeelenWegMode = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/SeelenWegSide.js
var SeelenWegSide;
(function(SeelenWegSide2) {
  SeelenWegSide2["Left"] = "Left";
  SeelenWegSide2["Right"] = "Right";
  SeelenWegSide2["Top"] = "Top";
  SeelenWegSide2["Bottom"] = "Bottom";
})(SeelenWegSide || (SeelenWegSide = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/StartOfWeek.js
var StartOfWeek;
(function(StartOfWeek2) {
  StartOfWeek2["Monday"] = "Monday";
  StartOfWeek2["Sunday"] = "Sunday";
  StartOfWeek2["Saturday"] = "Saturday";
})(StartOfWeek || (StartOfWeek = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/SystemSettingKind.js
var SystemSettingKind;
(function(SystemSettingKind2) {
  SystemSettingKind2["Settings"] = "Settings";
  SystemSettingKind2["ControlPanel"] = "ControlPanel";
})(SystemSettingKind || (SystemSettingKind = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/SystrayIconAction.js
var SystrayIconAction;
(function(SystrayIconAction2) {
  SystrayIconAction2["HoverEnter"] = "HoverEnter";
  SystrayIconAction2["HoverLeave"] = "HoverLeave";
  SystrayIconAction2["HoverMove"] = "HoverMove";
  SystrayIconAction2["LeftClick"] = "LeftClick";
  SystrayIconAction2["RightClick"] = "RightClick";
  SystrayIconAction2["MiddleClick"] = "MiddleClick";
  SystrayIconAction2["LeftDoubleClick"] = "LeftDoubleClick";
})(SystrayIconAction || (SystrayIconAction = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastActionActivationType.js
var ToastActionActivationType;
(function(ToastActionActivationType2) {
  ToastActionActivationType2["Foreground"] = "Foreground";
  ToastActionActivationType2["Background"] = "Background";
  ToastActionActivationType2["Protocol"] = "Protocol";
  ToastActionActivationType2["System"] = "System";
  ToastActionActivationType2["Unknown"] = "Unknown";
})(ToastActionActivationType || (ToastActionActivationType = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastActionAfterActivationBehavior.js
var ToastActionAfterActivationBehavior;
(function(ToastActionAfterActivationBehavior2) {
  ToastActionAfterActivationBehavior2["Default"] = "Default";
  ToastActionAfterActivationBehavior2["PendingUpdate"] = "PendingUpdate";
  ToastActionAfterActivationBehavior2["Unknown"] = "Unknown";
})(ToastActionAfterActivationBehavior || (ToastActionAfterActivationBehavior = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastActionButtonStyle.js
var ToastActionButtonStyle;
(function(ToastActionButtonStyle2) {
  ToastActionButtonStyle2["Sucess"] = "Sucess";
  ToastActionButtonStyle2["Critical"] = "Critical";
  ToastActionButtonStyle2["Unknown"] = "Unknown";
})(ToastActionButtonStyle || (ToastActionButtonStyle = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastActionPlacement.js
var ToastActionPlacement;
(function(ToastActionPlacement2) {
  ToastActionPlacement2["ContextMenu"] = "ContextMenu";
  ToastActionPlacement2["Unknown"] = "Unknown";
})(ToastActionPlacement || (ToastActionPlacement = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastDuration.js
var ToastDuration;
(function(ToastDuration2) {
  ToastDuration2["Short"] = "Short";
  ToastDuration2["Long"] = "Long";
  ToastDuration2["Unknown"] = "Unknown";
})(ToastDuration || (ToastDuration = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastImageCropType.js
var ToastImageCropType;
(function(ToastImageCropType2) {
  ToastImageCropType2["Circle"] = "Circle";
  ToastImageCropType2["Unknown"] = "Unknown";
})(ToastImageCropType || (ToastImageCropType = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastInputType.js
var ToastInputType;
(function(ToastInputType2) {
  ToastInputType2["Text"] = "Text";
  ToastInputType2["Selection"] = "Selection";
  ToastInputType2["Unknown"] = "Unknown";
})(ToastInputType || (ToastInputType = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastTemplateType.js
var ToastTemplateType;
(function(ToastTemplateType2) {
  ToastTemplateType2["ToastImageAndText01"] = "ToastImageAndText01";
  ToastTemplateType2["ToastImageAndText02"] = "ToastImageAndText02";
  ToastTemplateType2["ToastImageAndText03"] = "ToastImageAndText03";
  ToastTemplateType2["ToastImageAndText04"] = "ToastImageAndText04";
  ToastTemplateType2["ToastText01"] = "ToastText01";
  ToastTemplateType2["ToastText02"] = "ToastText02";
  ToastTemplateType2["ToastText03"] = "ToastText03";
  ToastTemplateType2["ToastText04"] = "ToastText04";
  ToastTemplateType2["ToastGeneric"] = "ToastGeneric";
  ToastTemplateType2["Unknown"] = "Unknown";
})(ToastTemplateType || (ToastTemplateType = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/TriggerSource.js
var TriggerSource;
(function(TriggerSource2) {
  TriggerSource2["Click"] = "Click";
  TriggerSource2["Hover"] = "Hover";
})(TriggerSource || (TriggerSource = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/TwmNodeKind.js
var TwmNodeKind;
(function(TwmNodeKind2) {
  TwmNodeKind2["Leaf"] = "Leaf";
  TwmNodeKind2["Stack"] = "Stack";
  TwmNodeKind2["Vertical"] = "Vertical";
  TwmNodeKind2["Horizontal"] = "Horizontal";
})(TwmNodeKind || (TwmNodeKind = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/TwmNodeLifetime.js
var TwmNodeLifetime;
(function(TwmNodeLifetime2) {
  TwmNodeLifetime2["Temporal"] = "Temporal";
  TwmNodeLifetime2["Permanent"] = "Permanent";
})(TwmNodeLifetime || (TwmNodeLifetime = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/TwmReservation.js
var TwmReservation;
(function(TwmReservation2) {
  TwmReservation2["Left"] = "Left";
  TwmReservation2["Right"] = "Right";
  TwmReservation2["Top"] = "Top";
  TwmReservation2["Bottom"] = "Bottom";
  TwmReservation2["Stack"] = "Stack";
  TwmReservation2["Float"] = "Float";
})(TwmReservation || (TwmReservation = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/TwmStackPolicy.js
var TwmStackPolicy;
(function(TwmStackPolicy2) {
  TwmStackPolicy2["Manual"] = "Manual";
  TwmStackPolicy2["AutoWhenOverflow"] = "AutoWhenOverflow";
  TwmStackPolicy2["Auto"] = "Auto";
})(TwmStackPolicy || (TwmStackPolicy = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/UpdateChannel.js
var UpdateChannel;
(function(UpdateChannel2) {
  UpdateChannel2["Release"] = "Release";
  UpdateChannel2["Beta"] = "Beta";
  UpdateChannel2["Nightly"] = "Nightly";
})(UpdateChannel || (UpdateChannel = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WallpaperKind.js
var WallpaperKind;
(function(WallpaperKind2) {
  WallpaperKind2["Image"] = "Image";
  WallpaperKind2["Video"] = "Video";
  WallpaperKind2["Layered"] = "Layered";
  WallpaperKind2["MediaPlayer"] = "MediaPlayer";
  WallpaperKind2["Unsupported"] = "Unsupported";
})(WallpaperKind || (WallpaperKind = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WegAttentionReveal.js
var WegAttentionReveal;
(function(WegAttentionReveal2) {
  WegAttentionReveal2["Never"] = "Never";
  WegAttentionReveal2["WhileFlashing"] = "WhileFlashing";
  WegAttentionReveal2["UntilActivated"] = "UntilActivated";
})(WegAttentionReveal || (WegAttentionReveal = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WegMiddleClickAction.js
var WegMiddleClickAction;
(function(WegMiddleClickAction2) {
  WegMiddleClickAction2["CloseApp"] = "CloseApp";
  WegMiddleClickAction2["OpenNewInstance"] = "OpenNewInstance";
})(WegMiddleClickAction || (WegMiddleClickAction = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WegPinnedItemsVisibility.js
var WegPinnedItemsVisibility;
(function(WegPinnedItemsVisibility2) {
  WegPinnedItemsVisibility2["Always"] = "Always";
  WegPinnedItemsVisibility2["WhenPrimary"] = "WhenPrimary";
})(WegPinnedItemsVisibility || (WegPinnedItemsVisibility = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WegTemporalItemsVisibility.js
var WegTemporalItemsVisibility;
(function(WegTemporalItemsVisibility2) {
  WegTemporalItemsVisibility2["All"] = "All";
  WegTemporalItemsVisibility2["OnMonitor"] = "OnMonitor";
  WegTemporalItemsVisibility2["OnWorkspace"] = "OnWorkspace";
})(WegTemporalItemsVisibility || (WegTemporalItemsVisibility = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetInstanceMode.js
var WidgetInstanceMode;
(function(WidgetInstanceMode2) {
  WidgetInstanceMode2["Single"] = "Single";
  WidgetInstanceMode2["Multiple"] = "Multiple";
  WidgetInstanceMode2["ReplicaByMonitor"] = "ReplicaByMonitor";
})(WidgetInstanceMode || (WidgetInstanceMode = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetLoader.js
var WidgetLoader;
(function(WidgetLoader2) {
  WidgetLoader2["Legacy"] = "Legacy";
  WidgetLoader2["InternalReact"] = "InternalReact";
  WidgetLoader2["Internal"] = "Internal";
  WidgetLoader2["ThirdParty"] = "ThirdParty";
})(WidgetLoader || (WidgetLoader = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetPreset.js
var WidgetPreset;
(function(WidgetPreset2) {
  WidgetPreset2["None"] = "None";
  WidgetPreset2["Desktop"] = "Desktop";
  WidgetPreset2["Overlay"] = "Overlay";
  WidgetPreset2["Popup"] = "Popup";
})(WidgetPreset || (WidgetPreset = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetSelectSource.js
var WidgetSelectSource;
(function(WidgetSelectSource2) {
  WidgetSelectSource2["Plugins"] = "Plugins";
  WidgetSelectSource2["Wallpapers"] = "Wallpapers";
})(WidgetSelectSource || (WidgetSelectSource = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetSelectSubtype.js
var WidgetSelectSubtype;
(function(WidgetSelectSubtype2) {
  WidgetSelectSubtype2["List"] = "List";
  WidgetSelectSubtype2["Inline"] = "Inline";
})(WidgetSelectSubtype || (WidgetSelectSubtype = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetStatus.js
var WidgetStatus;
(function(WidgetStatus2) {
  WidgetStatus2["Pending"] = "Pending";
  WidgetStatus2["Creating"] = "Creating";
  WidgetStatus2["Mounting"] = "Mounting";
  WidgetStatus2["Ready"] = "Ready";
  WidgetStatus2["CrashedOnCreation"] = "CrashedOnCreation";
  WidgetStatus2["Restarting"] = "Restarting";
})(WidgetStatus || (WidgetStatus = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WindowAttention.js
var WindowAttention;
(function(WindowAttention2) {
  WindowAttention2["None"] = "None";
  WindowAttention2["Flashing"] = "Flashing";
  WindowAttention2["Highlighted"] = "Highlighted";
})(WindowAttention || (WindowAttention = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WmDragBehavior.js
var WmDragBehavior;
(function(WmDragBehavior2) {
  WmDragBehavior2["Sort"] = "Sort";
  WmDragBehavior2["Swap"] = "Swap";
})(WmDragBehavior || (WmDragBehavior = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/WmStackBarVisibility.js
var WmStackBarVisibility;
(function(WmStackBarVisibility2) {
  WmStackBarVisibility2["Always"] = "Always";
  WmStackBarVisibility2["AsNeeded"] = "AsNeeded";
})(WmStackBarVisibility || (WmStackBarVisibility = {}));

// node_modules/@seelen-ui/lib/dist/esm/gen/types/ZOrder.js
var ZOrder;
(function(ZOrder2) {
  ZOrder2["TopMost"] = "TopMost";
  ZOrder2["NoTopMost"] = "NoTopMost";
  ZOrder2["Top"] = "Top";
  ZOrder2["Bottom"] = "Bottom";
})(ZOrder || (ZOrder = {}));

// node_modules/@seelen-ui/lib/dist/esm/src/utils/async.js
function debounce(fn, delay) {
  let timeout = null;
  let lastArgs = null;
  const debounced = (...args) => {
    lastArgs = args;
    if (timeout) {
      clearTimeout(timeout);
    }
    timeout = setTimeout(() => {
      if (lastArgs) {
        fn(...lastArgs);
        lastArgs = null;
      }
      timeout = null;
    }, delay);
  };
  debounced.cancel = () => {
    if (timeout) {
      clearTimeout(timeout);
      timeout = null;
    }
    lastArgs = null;
  };
  debounced.flush = () => {
    if (timeout) {
      clearTimeout(timeout);
      timeout = null;
    }
    if (lastArgs) {
      fn(...lastArgs);
      lastArgs = null;
    }
  };
  debounced.pending = () => {
    return timeout !== null;
  };
  return debounced;
}
var Mutex = class {
  _rawValue;
  constructor(_rawValue) {
    this._rawValue = _rawValue;
  }
  lock = null;
  async acquire() {
    while (this.lock) {
      await this.lock.__promise;
    }
    let __resolve;
    let __reject;
    const __promise = new Promise((resolve, reject) => {
      __resolve = resolve;
      __reject = reject;
    });
    this.lock = {
      __promise,
      __resolve,
      __reject
    };
    return new Guard(this._rawValue, () => {
      this.lock = null;
      __resolve();
    });
  }
  async runExclusive(fn) {
    const guard = await this.acquire();
    try {
      return await fn(guard.value);
    } finally {
      guard.release();
    }
  }
};
var Guard = class {
  value;
  release;
  constructor(value, release) {
    this.value = value;
    this.release = release;
  }
};

// node_modules/@seelen-ui/lib/dist/esm/src/resource/widget/positioning.js
var monitors = {
  value: []
};
async function initMonitorsState() {
  monitors.value = await invoke2(SeelenCommand.SystemGetMonitors);
  subscribe(SeelenEvent.SystemMonitorsChanged, ({ payload }) => {
    monitors.value = payload;
  });
}
function monitorFromPoint(x, y) {
  return monitors.value.find((m) => m.rect.left <= x && x < m.rect.right && m.rect.top <= y && y < m.rect.bottom);
}
function primaryMonitor() {
  return monitors.value.find((m) => m.isPrimary);
}
function adjustPositionByPlacement({ frame: { x, y, width, height }, originX, originY }) {
  if (originX === Alignment.Center) {
    x -= width / 2;
  } else if (originX === Alignment.End) {
    x -= width;
  }
  if (originY === Alignment.Center) {
    y -= height / 2;
  } else if (originY === Alignment.End) {
    y -= height;
  }
  const newFrame = fitIntoMonitor({ x, y, width, height });
  return {
    x: Math.round(newFrame.x),
    y: Math.round(newFrame.y),
    width: Math.round(newFrame.width),
    height: Math.round(newFrame.height)
  };
}
function fitIntoMonitor({ x, y, width, height }) {
  const monitor = monitorFromPoint(Math.round(x), Math.round(y)) || primaryMonitor();
  if (monitor) {
    width = Math.min(width, monitor.rect.right - monitor.rect.left);
    height = Math.min(height, monitor.rect.bottom - monitor.rect.top);
    const x2 = x + width;
    const y2 = y + height;
    if (x < monitor.rect.left) {
      x = monitor.rect.left;
    }
    if (y < monitor.rect.top) {
      y = monitor.rect.top;
    }
    if (x2 > monitor.rect.right) {
      x = monitor.rect.right - width;
    }
    if (y2 > monitor.rect.bottom) {
      y = monitor.rect.bottom - height;
    }
  }
  return {
    x,
    y,
    width,
    height
  };
}

// node_modules/@seelen-ui/lib/dist/esm/src/utils/DOM.js
var RuntimeStyleSheet = class {
  #element;
  #variables = [];
  #styles = [];
  constructor(styleId) {
    let styleElement = document.getElementById(styleId);
    if (!styleElement) {
      styleElement = document.createElement("style");
      styleElement.id = styleId;
      document.head.appendChild(styleElement);
    }
    this.#element = styleElement;
  }
  addVariable(key, value) {
    this.#variables.push([key, value]);
  }
  addStyle(style) {
    this.#styles.push(style);
  }
  clear() {
    this.#variables = [];
    this.#styles = [];
  }
  applyToDocument() {
    const vars = this.#variables.map(([key, value]) => `${key}: ${value};`).join("\n");
    this.#element.textContent = `:root {
${vars}
}

`;
    this.#element.textContent += this.#styles.join("\n\n/* -=-=-=-=-=-=-=-=- */\n\n");
  }
};

// node_modules/@seelen-ui/lib/dist/esm/src/system_state/ui_colors.js
var UIColors = class {
  inner;
  constructor(inner) {
    this.inner = inner;
  }
  static getAsync() {
    return newFromInvoke(this, SeelenCommand.SystemGetColors);
  }
  static onChange(cb) {
    return newOnEvent(cb, this, SeelenEvent.ColorsChanged);
  }
  setAsCssVariables() {
    const oldStyles = new RuntimeStyleSheet("@deprecated/system-colors");
    const newStyles = new RuntimeStyleSheet("@runtime/system-colors");
    for (const [key, _color] of Object.entries(this.inner)) {
      const color = new Color(_color);
      const { r, g, b } = _color;
      const name = key.replace("_", "-");
      oldStyles.addVariable(`--config-${name}-color`, color.toHexString());
      oldStyles.addVariable(`--config-${name}-color-rgb`, `${r}, ${g}, ${b}`);
      if (name.startsWith("accent")) {
        newStyles.addVariable(`--system-${name}-color`, color.toHexString());
      }
    }
    oldStyles.applyToDocument();
    newStyles.applyToDocument();
  }
};
var Color = class _Color {
  constructor(obj) {
    this.r = obj.r;
    this.g = obj.g;
    this.b = obj.b;
    this.a = obj.a;
  }
  /** generates a random solid color */
  static random() {
    return new _Color({
      r: Math.floor(Math.random() * 255),
      g: Math.floor(Math.random() * 255),
      b: Math.floor(Math.random() * 255),
      a: 255
    });
  }
  static fromHex(hex) {
    if (hex.startsWith("#")) {
      hex = hex.slice(1);
    }
    if (hex.length === 3) {
      hex = hex.split("").map((char) => `${char}${char}`).join("");
    }
    if (hex.length === 6) {
      hex = hex.padStart(8, "f");
    }
    const color = parseInt(hex.replace("#", ""), 16);
    return new _Color({
      r: color >> 24 & 255,
      g: color >> 16 & 255,
      b: color >> 8 & 255,
      a: color & 255
    });
  }
  toHexString() {
    return "#" + this.r.toString(16).padStart(2, "0") + this.g.toString(16).padStart(2, "0") + this.b.toString(16).padStart(2, "0") + (this.a === 255 ? "" : this.a.toString(16).padStart(2, "0"));
  }
  getRuntimeStyleSheet() {
    const styleId = "slu-lib-runtime-color-variables";
    let styleElement = document.getElementById(styleId);
    if (!styleElement) {
      styleElement = document.createElement("style");
      styleElement.id = styleId;
      styleElement.textContent = ":root {\n}";
      document.head.appendChild(styleElement);
    }
    return styleElement;
  }
  insertIntoStyleSheet(obj) {
    const sheet = this.getRuntimeStyleSheet();
    const lines = sheet.textContent.split("\n");
    lines.pop();
    for (const [key, value] of Object.entries(obj)) {
      const old = lines.findIndex((line) => line.startsWith(key));
      if (old !== -1) {
        lines[old] = `${key}: ${value};`;
      } else {
        lines.push(`${key}: ${value};`);
      }
    }
    lines.push("}");
    sheet.textContent = lines.join("\n");
  }
  /**
   * @param name the name of the color
   * the name will be parsed to lower kebab case and remove non-alphanumeric characters
   * this will create some css variables as:\
   * `--color-{name}` -> #RRGGBBAA\
   */
  setAsCssVariable(name) {
    const parsedName = name.replace("_", "-").replace(/[^a-zA-Z0-9\-]/g, "").toLowerCase();
    this.insertIntoStyleSheet({
      [`--color-${parsedName}`]: this.toHexString()
    });
  }
  /**
   * https://stackoverflow.com/questions/596216/formula-to-determine-perceived-brightness-of-rgb-color
   *
   * @param accuracy if true will use an expensive but more accurate algorithm
   * @returns a number between 0 and 255
   */
  calcLuminance(accuracy) {
    if (accuracy) {
      const gR = this.r ** 2.2;
      const gG = this.g ** 2.2;
      const gB = this.b ** 2.2;
      return (0.299 * gR + 0.587 * gG + 0.114 * gB) ** (1 / 2.2);
    }
    return 0.2126 * this.r + 0.7152 * this.g + 0.0722 * this.b;
  }
  complementary() {
    return new _Color({
      r: 255 - this.r,
      g: 255 - this.g,
      b: 255 - this.b,
      a: this.a
    });
  }
};

// node_modules/@seelen-ui/lib/dist/esm/src/utils/List.js
var List = class {
  inner;
  /**
   * Constructor for the List class.
   * @param inner The internal array that stores the elements.
   * @throws Error if the provided array is not
   */
  constructor(inner) {
    this.inner = inner;
    if (!inner) {
      throw new Error("The inner array cannot be null or undefined.");
    }
    if (!Array.isArray(inner)) {
      throw new Error("The inner array must be an array.");
    }
  }
  [Symbol.iterator]() {
    return this.inner[Symbol.iterator]();
  }
  get length() {
    return this.inner.length;
  }
  /**
   * Provides direct access to the internal array of items.
   * @returns A reference to the internal array of items.
   */
  asArray() {
    return this.inner;
  }
  /**
   * Returns a copy of the internal array of items.
   * This ensures the internal array remains immutable when accessed via this method.
   * @returns A new array containing the elements of the internal array.
   */
  all() {
    return [...this.inner];
  }
};

// node_modules/@seelen-ui/lib/dist/esm/src/resource/theme/mod.js
var ThemeList = class extends List {
  static getAsync() {
    return newFromInvoke(this, SeelenCommand.StateGetThemes);
  }
  static onChange(cb) {
    return newOnEvent(cb, this, SeelenEvent.StateThemesChanged);
  }
  applyToDocument(activeIds, variables) {
    const enabledThemes = [];
    for (const theme of this.asArray()) {
      if (activeIds.includes(theme.id)) {
        enabledThemes.push(new Theme(theme));
      }
    }
    enabledThemes.sort((a, b) => activeIds.indexOf(a.id) - activeIds.indexOf(b.id));
    removeAllThemeStyles();
    for (const theme of enabledThemes) {
      theme.applyToDocument(variables[theme.id]);
    }
  }
};
var Theme = class {
  constructor(plain) {
    Object.assign(this, plain);
  }
  forEachVariableDefinition(cb) {
    iterateVariableDefinitions(this.settings, cb);
  }
  /** Will add the styles targeting the current widget id */
  applyToDocument(varValues = {}) {
    const widgetId = Widget.self.id;
    let styles = ``;
    this.forEachVariableDefinition((def) => {
      if (!isValidCssVariableName(def.name)) {
        return;
      }
      const syntax = def.syntax === "<boolean>" ? "<number>" : def.syntax;
      const initialValue = def.syntax === "<boolean>" ? def.initialValue ? "1" : "0" : `${def.initialValue}${"initialValueUnit" in def ? def.initialValueUnit : ""}`;
      styles += `
        @property ${def.name} {
          syntax: "${syntax}";
          inherits: true;
          initial-value: ${initialValue};
        }
      `;
    });
    const layerName = "theme-" + this.id.toLowerCase().replaceAll("@", "").replaceAll(/[^a-zA-Z0-9\-\_]/g, "_");
    styles += `@layer ${layerName}-shared {
${this.sharedStyles}
}
`;
    const variablesContent = Object.entries(varValues).filter(([name, _value]) => isValidCssVariableName(name)).map(([name, value]) => `${name}: ${value || ""};`).join("\n");
    const assetsContent = Object.entries(this.assets ?? {}).map(([key, location2]) => `--theme-asset--${assetKeyToVar(key)}: url("${resolveAssetUrl(location2)}");`).join("\n");
    styles += `@layer ${layerName} {
:root {${variablesContent}
${assetsContent}}
${this.styles[widgetId] ?? ""}
}
`;
    this.removeFromDocument();
    const styleElement = document.createElement("style");
    styleElement.id = this.id;
    styleElement.textContent = styles;
    styleElement.setAttribute("data-source", "theme");
    document.head.appendChild(styleElement);
  }
  removeFromDocument() {
    document.getElementById(this.id)?.remove();
  }
};
function isValidCssVariableName(name) {
  return /^--[\w\d-]*$/.test(name);
}
function assetKeyToVar(key) {
  return key.replace(/\./g, "-").replace(/[^a-zA-Z0-9-]/g, "");
}
function resolveAssetUrl(location2) {
  return location2.includes("://") ? location2 : convertFileSrc(location2);
}
function iterateVariableDefinitions(defs, cb) {
  for (const def of defs) {
    if ("group" in def) {
      iterateVariableDefinitions(def.group.items, cb);
    } else {
      cb(def);
    }
  }
}
function removeAllThemeStyles() {
  const elements = document.querySelectorAll(`style[data-source="theme"]`);
  for (const element of elements) {
    if (element instanceof HTMLStyleElement) {
      element.remove();
    }
  }
}

// node_modules/@seelen-ui/lib/dist/esm/src/resource/widget/performance.js
async function disableAnimationsOnPerformanceMode() {
  const initial = await invoke2(SeelenCommand.StateGetPerformanceMode);
  setDisableAnimations(initial);
  subscribe(SeelenEvent.StatePerformanceModeChanged, (e) => {
    setDisableAnimations(e.payload);
  });
}
function setDisableAnimations(mode) {
  document.documentElement.dataset.performanceMode = mode;
}
var withDescendants = (root) => `${root}, ${root} *, ${root} *::before, ${root} *::after`;
var DISABLED_ANIMATIONS_CSS = `
  animation-duration: 0.001ms !important;
  animation-iteration-count: 1 !important;
  animation-delay: 0s !important;

  transition-duration: 0.001ms !important;
  transition-delay: 0s !important;

  scroll-behavior: auto !important;
`;
var PERF_CSS = `
${withDescendants("html:not([data-widget-ready])")} {
  ${DISABLED_ANIMATIONS_CSS}
}

${withDescendants(`html[data-performance-mode="Extreme"]`)} {
  ${DISABLED_ANIMATIONS_CSS}
}

@media (prefers-reduced-motion: reduce) {
  ${DISABLED_ANIMATIONS_CSS}
}
`;
function registerPerformanceStyles() {
  const styleSheet = new RuntimeStyleSheet("@static/performance");
  styleSheet.addStyle(PERF_CSS);
  styleSheet.applyToDocument();
}

// node_modules/@seelen-ui/lib/dist/esm/src/resource/theme/theming.js
async function startThemingTool() {
  let settings = await Settings.getAsync();
  let themes = await ThemeList.getAsync();
  await ThemeList.onChange((newThemes) => {
    themes = newThemes;
    themes.applyToDocument(settings.activeThemes, settings.byTheme);
  });
  await Settings.onChange((newSettings) => {
    settings = newSettings;
    themes.applyToDocument(settings.activeThemes, settings.byTheme);
  });
  registerPerformanceStyles();
  startDateCssVariables();
  (await UIColors.getAsync()).setAsCssVariables();
  await UIColors.onChange((colors) => colors.setAsCssVariables());
  themes.applyToDocument(settings.activeThemes, settings.byTheme);
}
function startDateCssVariables() {
  updateDateCssVariables();
  setInterval(updateDateCssVariables, 6e4);
}
function updateDateCssVariables() {
  const now = /* @__PURE__ */ new Date();
  const locale = navigator.language;
  const hour = now.getHours();
  const minute = now.getMinutes();
  const dayName = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(now);
  const monthName = new Intl.DateTimeFormat(locale, { month: "long" }).format(now);
  const dayOfMonth = now.getDate();
  const monthNumber = now.getMonth() + 1;
  const year = now.getFullYear();
  const styleSheet = new RuntimeStyleSheet("@runtime/date-variables");
  styleSheet.addVariable("--date-hour", String(hour));
  styleSheet.addVariable("--date-minute", String(minute));
  styleSheet.addVariable("--date-day-name", dayName);
  styleSheet.addVariable("--date-month-name", monthName);
  styleSheet.addVariable("--date-day", String(dayOfMonth));
  styleSheet.addVariable("--date-month", String(monthNumber));
  styleSheet.addVariable("--date-year", String(year));
  styleSheet.applyToDocument();
}

// node_modules/@tauri-apps/api/dpi.js
function roundToPixel(value) {
  return value < 0 ? -Math.round(-value) : Math.round(value);
}
var LogicalSize = class _LogicalSize {
  constructor(...args) {
    this.type = "Logical";
    if (args.length === 1) {
      if ("Logical" in args[0]) {
        this.width = args[0].Logical.width;
        this.height = args[0].Logical.height;
      } else {
        this.width = args[0].width;
        this.height = args[0].height;
      }
    } else {
      this.width = args[0];
      this.height = args[1];
    }
  }
  /**
   * Converts the logical size to a physical one.
   *
   * The result can have fractional pixels, see {@linkcode PhysicalSize.round}.
   * @example
   * ```typescript
   * import { LogicalSize } from '@tauri-apps/api/dpi';
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   *
   * const appWindow = getCurrentWindow();
   * const factor = await appWindow.scaleFactor();
   * const size = new LogicalSize(400, 500);
   * const physical = size.toPhysical(factor);
   * ```
   *
   * @since 2.0.0
   */
  toPhysical(scaleFactor) {
    return new PhysicalSize(this.width * scaleFactor, this.height * scaleFactor);
  }
  /**
   * Rounds the width and height to whole pixels, rounding halves away from zero
   * like Rust's `LogicalSize::cast::<u32>()`.
   *
   * Returns a new {@linkcode LogicalSize} and leaves this one unchanged.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   *
   * const appWindow = getCurrentWindow();
   * const factor = await appWindow.scaleFactor();
   * const size = await appWindow.innerSize(); // PhysicalSize
   * const logical = size.toLogical(factor).round();
   * ```
   *
   * @since 2.13.0
   */
  round() {
    return new _LogicalSize(roundToPixel(this.width), roundToPixel(this.height));
  }
  [SERIALIZE_TO_IPC_FN]() {
    return {
      width: this.width,
      height: this.height
    };
  }
  toJSON() {
    return this[SERIALIZE_TO_IPC_FN]();
  }
};
var PhysicalSize = class _PhysicalSize {
  constructor(...args) {
    this.type = "Physical";
    if (args.length === 1) {
      if ("Physical" in args[0]) {
        this.width = args[0].Physical.width;
        this.height = args[0].Physical.height;
      } else {
        this.width = args[0].width;
        this.height = args[0].height;
      }
    } else {
      this.width = args[0];
      this.height = args[1];
    }
  }
  /**
   * Converts the physical size to a logical one.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const appWindow = getCurrentWindow();
   * const factor = await appWindow.scaleFactor();
   * const size = await appWindow.innerSize(); // PhysicalSize
   * const logical = size.toLogical(factor);
   * ```
   *
   * @since 2.0.0
   */
  toLogical(scaleFactor) {
    return new LogicalSize(this.width / scaleFactor, this.height / scaleFactor);
  }
  /**
   * Rounds the width and height to whole pixels, rounding halves away from zero
   * like Rust's `PhysicalSize::cast::<u32>()`.
   *
   * Returns a new {@linkcode PhysicalSize} and leaves this one unchanged.
   *
   * APIs that take a physical size, such as `Window.setSize`, only accept whole pixels.
   * @example
   * ```typescript
   * import { LogicalSize } from '@tauri-apps/api/dpi';
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   *
   * const appWindow = getCurrentWindow();
   * const factor = await appWindow.scaleFactor();
   * const physical = new LogicalSize(301, 201).toPhysical(factor).round();
   * await appWindow.setSize(physical);
   * ```
   *
   * @since 2.13.0
   */
  round() {
    return new _PhysicalSize(roundToPixel(this.width), roundToPixel(this.height));
  }
  [SERIALIZE_TO_IPC_FN]() {
    return {
      width: this.width,
      height: this.height
    };
  }
  toJSON() {
    return this[SERIALIZE_TO_IPC_FN]();
  }
};
var Size = class {
  constructor(size) {
    this.size = size;
  }
  /**
   * Converts the wrapped size to a logical one.
   *
   * Returns the inner value untouched when it already is a {@linkcode LogicalSize}.
   *
   * @param scaleFactor The monitor scale factor, e.g. `await appWindow.scaleFactor()`.
   *
   * @since 2.1.0
   */
  toLogical(scaleFactor) {
    return this.size instanceof LogicalSize ? this.size : this.size.toLogical(scaleFactor);
  }
  /**
   * Converts the wrapped size to a physical one.
   *
   * Returns the inner value untouched when it already is a {@linkcode PhysicalSize}.
   *
   * @param scaleFactor The monitor scale factor, e.g. `await appWindow.scaleFactor()`.
   *
   * @since 2.1.0
   */
  toPhysical(scaleFactor) {
    return this.size instanceof PhysicalSize ? this.size : this.size.toPhysical(scaleFactor);
  }
  [SERIALIZE_TO_IPC_FN]() {
    return {
      [`${this.size.type}`]: {
        width: this.size.width,
        height: this.size.height
      }
    };
  }
  toJSON() {
    return this[SERIALIZE_TO_IPC_FN]();
  }
};
var LogicalPosition = class _LogicalPosition {
  constructor(...args) {
    this.type = "Logical";
    if (args.length === 1) {
      if ("Logical" in args[0]) {
        this.x = args[0].Logical.x;
        this.y = args[0].Logical.y;
      } else {
        this.x = args[0].x;
        this.y = args[0].y;
      }
    } else {
      this.x = args[0];
      this.y = args[1];
    }
  }
  /**
   * Converts the logical position to a physical one.
   *
   * The result can have fractional pixels, see {@linkcode PhysicalPosition.round}.
   * @example
   * ```typescript
   * import { LogicalPosition } from '@tauri-apps/api/dpi';
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   *
   * const appWindow = getCurrentWindow();
   * const factor = await appWindow.scaleFactor();
   * const position = new LogicalPosition(400, 500);
   * const physical = position.toPhysical(factor);
   * ```
   *
   * @since 2.0.0
   */
  toPhysical(scaleFactor) {
    return new PhysicalPosition(this.x * scaleFactor, this.y * scaleFactor);
  }
  /**
   * Rounds the coordinates to whole pixels, rounding halves away from zero
   * like Rust's `LogicalPosition::cast::<i32>()`.
   *
   * Returns a new {@linkcode LogicalPosition} and leaves this one unchanged.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   *
   * const appWindow = getCurrentWindow();
   * const factor = await appWindow.scaleFactor();
   * const position = await appWindow.innerPosition(); // PhysicalPosition
   * const logical = position.toLogical(factor).round();
   * ```
   *
   * @since 2.13.0
   */
  round() {
    return new _LogicalPosition(roundToPixel(this.x), roundToPixel(this.y));
  }
  [SERIALIZE_TO_IPC_FN]() {
    return {
      x: this.x,
      y: this.y
    };
  }
  toJSON() {
    return this[SERIALIZE_TO_IPC_FN]();
  }
};
var PhysicalPosition = class _PhysicalPosition {
  constructor(...args) {
    this.type = "Physical";
    if (args.length === 1) {
      if ("Physical" in args[0]) {
        this.x = args[0].Physical.x;
        this.y = args[0].Physical.y;
      } else {
        this.x = args[0].x;
        this.y = args[0].y;
      }
    } else {
      this.x = args[0];
      this.y = args[1];
    }
  }
  /**
   * Converts the physical position to a logical one.
   * @example
   * ```typescript
   * import { PhysicalPosition } from '@tauri-apps/api/dpi';
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   *
   * const appWindow = getCurrentWindow();
   * const factor = await appWindow.scaleFactor();
   * const position = new PhysicalPosition(400, 500);
   * const logical = position.toLogical(factor);
   * ```
   *
   * @since 2.0.0
   */
  toLogical(scaleFactor) {
    return new LogicalPosition(this.x / scaleFactor, this.y / scaleFactor);
  }
  /**
   * Rounds the coordinates to whole pixels, rounding halves away from zero
   * like Rust's `PhysicalPosition::cast::<i32>()`.
   *
   * Returns a new {@linkcode PhysicalPosition} and leaves this one unchanged.
   *
   * APIs that take a physical position, such as `Window.setPosition`, only accept whole pixels.
   * @example
   * ```typescript
   * import { LogicalPosition } from '@tauri-apps/api/dpi';
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   *
   * const appWindow = getCurrentWindow();
   * const factor = await appWindow.scaleFactor();
   * const physical = new LogicalPosition(-101, 84.17).toPhysical(factor).round();
   * await appWindow.setPosition(physical);
   * ```
   *
   * @since 2.13.0
   */
  round() {
    return new _PhysicalPosition(roundToPixel(this.x), roundToPixel(this.y));
  }
  [SERIALIZE_TO_IPC_FN]() {
    return {
      x: this.x,
      y: this.y
    };
  }
  toJSON() {
    return this[SERIALIZE_TO_IPC_FN]();
  }
};
var Position = class {
  constructor(position) {
    this.position = position;
  }
  /**
   * Converts the wrapped position to a logical one.
   *
   * Returns the inner value untouched when it already is a {@linkcode LogicalPosition}.
   *
   * @param scaleFactor The monitor scale factor, e.g. `await appWindow.scaleFactor()`.
   *
   * @since 2.1.0
   */
  toLogical(scaleFactor) {
    return this.position instanceof LogicalPosition ? this.position : this.position.toLogical(scaleFactor);
  }
  /**
   * Converts the wrapped position to a physical one.
   *
   * Returns the inner value untouched when it already is a {@linkcode PhysicalPosition}.
   *
   * @param scaleFactor The monitor scale factor, e.g. `await appWindow.scaleFactor()`.
   *
   * @since 2.1.0
   */
  toPhysical(scaleFactor) {
    return this.position instanceof PhysicalPosition ? this.position : this.position.toPhysical(scaleFactor);
  }
  [SERIALIZE_TO_IPC_FN]() {
    return {
      [`${this.position.type}`]: {
        x: this.position.x,
        y: this.position.y
      }
    };
  }
  toJSON() {
    return this[SERIALIZE_TO_IPC_FN]();
  }
};

// node_modules/@tauri-apps/api/image.js
var Image = class _Image extends Resource {
  /**
   * Creates an Image from a resource ID. For internal use only.
   *
   * @ignore
   */
  constructor(rid) {
    super(rid);
  }
  /**
   * Creates a new Image using RGBA data, in row-major order from top to bottom, and with specified width and height.
   *
   * The buffer must contain exactly `width * height * 4` bytes.
   * Unlike {@linkcode Image.fromBytes} and {@linkcode Image.fromPath} this does not
   * decode an image format, so it requires no extra Cargo feature.
   *
   * @example
   * ```typescript
   * import { Image } from '@tauri-apps/api/image';
   *
   * // a 1x1 opaque red image
   * const image = await Image.new(new Uint8Array([255, 0, 0, 255]), 1, 1);
   * ```
   *
   * @since 2.0.0
   */
  static async new(rgba, width, height) {
    return invoke("plugin:image|new", {
      rgba,
      width,
      height
    }).then((rid) => new _Image(rid));
  }
  /**
   * Creates a new image using the provided bytes by inferring the file format.
   *
   * Only `ico` and `png` are supported (based on activated feature flag).
   *
   * Note that you need the `image-ico` or `image-png` Cargo features to use this API.
   * To enable it, change your Cargo.toml file:
   * ```toml
   * [dependencies]
   * tauri = { version = "...", features = ["...", "image-png"] }
   * ```
   *
   * @example
   * ```typescript
   * import { Image } from '@tauri-apps/api/image';
   *
   * const bytes = await fetch('/icon.png').then((r) => r.arrayBuffer());
   * const image = await Image.fromBytes(bytes);
   * ```
   *
   * @since 2.0.0
   */
  static async fromBytes(bytes) {
    return invoke("plugin:image|from_bytes", {
      bytes
    }).then((rid) => new _Image(rid));
  }
  /**
   * Creates a new image using the provided path.
   *
   * Only `ico` and `png` are supported (based on activated feature flag).
   *
   * Note that you need the `image-ico` or `image-png` Cargo features to use this API.
   * To enable it, change your Cargo.toml file:
   * ```toml
   * [dependencies]
   * tauri = { version = "...", features = ["...", "image-png"] }
   * ```
   *
   * The path is resolved on the Rust side, so it must be a path on the user's
   * machine (for example one returned by the path APIs or a bundled resource
   * resolved with `resolveResource`), not a frontend asset URL.
   *
   * @example
   * ```typescript
   * import { Image } from '@tauri-apps/api/image';
   * import { resolveResource } from '@tauri-apps/api/path';
   *
   * const image = await Image.fromPath(await resolveResource('icons/icon.png'));
   * ```
   *
   * @since 2.0.0
   */
  static async fromPath(path) {
    return invoke("plugin:image|from_path", { path }).then((rid) => new _Image(rid));
  }
  /**
   * Returns the RGBA data for this image, in row-major order from top to bottom.
   *
   * The returned buffer has `width * height * 4` bytes, see {@linkcode Image.size}.
   *
   * @example
   * ```typescript
   * import { Image } from '@tauri-apps/api/image';
   *
   * const image = await Image.fromPath('icons/icon.png');
   * const rgba = await image.rgba();
   * ```
   *
   * @since 2.0.0
   */
  async rgba() {
    return invoke("plugin:image|rgba", {
      rid: this.rid
    }).then((buffer) => new Uint8Array(buffer));
  }
  /**
   * Returns the size of this image, in pixels.
   *
   * @example
   * ```typescript
   * import { Image } from '@tauri-apps/api/image';
   *
   * const image = await Image.fromPath('icons/icon.png');
   * const { width, height } = await image.size();
   * ```
   *
   * @since 2.0.0
   */
  async size() {
    return invoke("plugin:image|size", { rid: this.rid });
  }
};
function transformImage(image) {
  const ret = image == null ? null : typeof image === "string" ? image : image instanceof Image ? image.rid : image;
  return ret;
}

// node_modules/@tauri-apps/api/window.js
var UserAttentionType;
(function(UserAttentionType2) {
  UserAttentionType2[UserAttentionType2["Critical"] = 1] = "Critical";
  UserAttentionType2[UserAttentionType2["Informational"] = 2] = "Informational";
})(UserAttentionType || (UserAttentionType = {}));
var CloseRequestedEvent = class {
  constructor(event) {
    this._preventDefault = false;
    this.event = event.event;
    this.id = event.id;
  }
  /**
   * Prevents the window from being closed.
   *
   * Must be called before the handler returns (await anything you need first),
   * otherwise the window is destroyed as usual.
   */
  preventDefault() {
    this._preventDefault = true;
  }
  /** Whether {@link CloseRequestedEvent.preventDefault} was called on this event. */
  isPreventDefault() {
    return this._preventDefault;
  }
};
var ProgressBarStatus;
(function(ProgressBarStatus2) {
  ProgressBarStatus2["None"] = "none";
  ProgressBarStatus2["Normal"] = "normal";
  ProgressBarStatus2["Indeterminate"] = "indeterminate";
  ProgressBarStatus2["Paused"] = "paused";
  ProgressBarStatus2["Error"] = "error";
})(ProgressBarStatus || (ProgressBarStatus = {}));
function getCurrentWindow() {
  return new Window(window.__TAURI_INTERNALS__.metadata.currentWindow.label, {
    // @ts-expect-error `skip` is not defined in the public API but it is handled by the constructor
    skip: true
  });
}
async function getAllWindows() {
  return invoke("plugin:window|get_all_windows").then((windows) => windows.map((w) => new Window(w, {
    // @ts-expect-error `skip` is not defined in the public API but it is handled by the constructor
    skip: true
  })));
}
var localTauriEvents = ["tauri://created", "tauri://error"];
var Window = class {
  /**
   * Creates a new Window.
   * @example
   * ```typescript
   * import { Window } from '@tauri-apps/api/window';
   * const appWindow = new Window('my-label');
   * appWindow.once('tauri://created', function () {
   *  // window successfully created
   * });
   * appWindow.once('tauri://error', function (e) {
   *  // an error happened creating the window
   * });
   * ```
   *
   * @param label The unique window label. Must be alphanumeric: `a-zA-Z-/:_`.
   * @param options The window configuration, see {@link WindowOptions}.
   * @returns The {@link Window} instance to communicate with the window.
   *
   * @remarks Requires the `core:window:allow-create` permission (not included in
   * `core:window:default`).
   */
  constructor(label, options = {}) {
    var _a;
    this.label = label;
    this.listeners = /* @__PURE__ */ Object.create(null);
    if (!(options === null || options === void 0 ? void 0 : options.skip)) {
      invoke("plugin:window|create", {
        options: {
          ...options,
          parent: typeof options.parent === "string" ? options.parent : (_a = options.parent) === null || _a === void 0 ? void 0 : _a.label,
          label
        }
      }).then(async () => this.emit("tauri://created")).catch(async (e) => this.emit("tauri://error", e));
    }
  }
  /**
   * Gets the Window associated with the given label.
   * @example
   * ```typescript
   * import { Window } from '@tauri-apps/api/window';
   * const mainWindow = Window.getByLabel('main');
   * ```
   *
   * @param label The window label.
   * @returns The Window instance to communicate with the window or null if the window doesn't exist.
   */
  static async getByLabel(label) {
    var _a;
    return (_a = (await getAllWindows()).find((w) => w.label === label)) !== null && _a !== void 0 ? _a : null;
  }
  /**
   * Get an instance of `Window` for the current window.
   */
  static getCurrent() {
    return getCurrentWindow();
  }
  /**
   * Gets a list of instances of `Window` for all available windows.
   */
  static async getAll() {
    return getAllWindows();
  }
  /**
   *  Gets the focused window.
   * @example
   * ```typescript
   * import { Window } from '@tauri-apps/api/window';
   * const focusedWindow = Window.getFocusedWindow();
   * ```
   *
   * @returns The Window instance or `undefined` if there is not any focused window.
   */
  static async getFocusedWindow() {
    for (const w of await getAllWindows()) {
      if (await w.isFocused()) {
        return w;
      }
    }
    return null;
  }
  /**
   * Listen to an emitted event on this window.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const unlisten = await getCurrentWindow().listen<string>('state-changed', (event) => {
   *   console.log(`Got error: ${payload}`);
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @param event Event name. Must include only alphanumeric characters, `-`, `/`, `:` and `_`.
   * @param handler Event handler.
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listener is removed automatically when this window is destroyed,
   * so you do not need to unlisten just because the window is closing. Do call the
   * returned function when the listener's own scope ends, e.g. on page navigation
   * or when a component unmounts.
   */
  async listen(event, handler) {
    if (this._handleTauriEvent(event, handler)) {
      return () => {
        const listeners = this.listeners[event];
        listeners.splice(listeners.indexOf(handler), 1);
      };
    }
    return listen(event, handler, {
      target: { kind: "Window", label: this.label }
    });
  }
  /**
   * Listen to an emitted event on this window only once.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const unlisten = await getCurrentWindow().once<null>('initialized', (event) => {
   *   console.log(`Window initialized!`);
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @param event Event name. Must include only alphanumeric characters, `-`, `/`, `:` and `_`.
   * @param handler Event handler.
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listener removes itself after the first event and is also removed
   * automatically when this window is destroyed. Do call the returned function if
   * the listener's own scope ends before the event arrives.
   */
  async once(event, handler) {
    if (this._handleTauriEvent(event, handler)) {
      return () => {
        const listeners = this.listeners[event];
        listeners.splice(listeners.indexOf(handler), 1);
      };
    }
    return once(event, handler, {
      target: { kind: "Window", label: this.label }
    });
  }
  /**
   * Emits an event to all {@link EventTarget|targets}.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().emit('window-loaded', { loggedIn: true, token: 'authToken' });
   * ```
   *
   * @param event Event name. Must include only alphanumeric characters, `-`, `/`, `:` and `_`.
   * @param payload Event payload.
   */
  async emit(event, payload) {
    if (localTauriEvents.includes(event)) {
      for (const handler of this.listeners[event] || []) {
        handler({
          event,
          id: -1,
          payload
        });
      }
      return;
    }
    return emit(event, payload);
  }
  /**
   * Emits an event to all {@link EventTarget|targets} matching the given target.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().emitTo('main', 'window-loaded', { loggedIn: true, token: 'authToken' });
   * ```
   * @param target Label of the target Window/Webview/WebviewWindow or raw {@link EventTarget} object.
   * @param event Event name. Must include only alphanumeric characters, `-`, `/`, `:` and `_`.
   * @param payload Event payload.
   */
  async emitTo(target, event, payload) {
    if (localTauriEvents.includes(event)) {
      for (const handler of this.listeners[event] || []) {
        handler({
          event,
          id: -1,
          payload
        });
      }
      return;
    }
    return emitTo(target, event, payload);
  }
  /** @ignore */
  _handleTauriEvent(event, handler) {
    if (localTauriEvents.includes(event)) {
      if (!(event in this.listeners)) {
        this.listeners[event] = [handler];
      } else {
        this.listeners[event].push(handler);
      }
      return true;
    }
    return false;
  }
  // Getters
  /**
   * The scale factor that can be used to map physical pixels to logical pixels.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const factor = await getCurrentWindow().scaleFactor();
   * ```
   *
   * @returns The window's monitor scale factor.
   */
  async scaleFactor() {
    return invoke("plugin:window|scale_factor", {
      label: this.label
    });
  }
  /**
   * The position of the top-left hand corner of the window's client area relative to the top-left hand corner of the desktop.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const position = await getCurrentWindow().innerPosition();
   * ```
   *
   * @returns The window's inner position.
   */
  async innerPosition() {
    return invoke("plugin:window|inner_position", {
      label: this.label
    }).then((p) => new PhysicalPosition(p));
  }
  /**
   * The position of the top-left hand corner of the window relative to the top-left hand corner of the desktop.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const position = await getCurrentWindow().outerPosition();
   * ```
   *
   * @returns The window's outer position.
   */
  async outerPosition() {
    return invoke("plugin:window|outer_position", {
      label: this.label
    }).then((p) => new PhysicalPosition(p));
  }
  /**
   * The physical size of the window's client area.
   * The client area is the content of the window, excluding the title bar and borders.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const size = await getCurrentWindow().innerSize();
   * ```
   *
   * @returns The window's inner size.
   */
  async innerSize() {
    return invoke("plugin:window|inner_size", {
      label: this.label
    }).then((s) => new PhysicalSize(s));
  }
  /**
   * The physical size of the entire window.
   * These dimensions include the title bar and borders. If you don't want that (and you usually don't), use inner_size instead.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const size = await getCurrentWindow().outerSize();
   * ```
   *
   * @returns The window's outer size.
   */
  async outerSize() {
    return invoke("plugin:window|outer_size", {
      label: this.label
    }).then((s) => new PhysicalSize(s));
  }
  /**
   * Gets the window's current fullscreen state.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const fullscreen = await getCurrentWindow().isFullscreen();
   * ```
   *
   * @returns Whether the window is in fullscreen mode or not.
   */
  async isFullscreen() {
    return invoke("plugin:window|is_fullscreen", {
      label: this.label
    });
  }
  /**
   * Gets the window's current minimized state.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const minimized = await getCurrentWindow().isMinimized();
   * ```
   */
  async isMinimized() {
    return invoke("plugin:window|is_minimized", {
      label: this.label
    });
  }
  /**
   * Gets the window's current maximized state.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const maximized = await getCurrentWindow().isMaximized();
   * ```
   *
   * @returns Whether the window is maximized or not.
   */
  async isMaximized() {
    return invoke("plugin:window|is_maximized", {
      label: this.label
    });
  }
  /**
   * Gets the window's current focus state.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const focused = await getCurrentWindow().isFocused();
   * ```
   *
   * @returns Whether the window is focused or not.
   */
  async isFocused() {
    return invoke("plugin:window|is_focused", {
      label: this.label
    });
  }
  /**
   * Gets the window's current decorated state.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const decorated = await getCurrentWindow().isDecorated();
   * ```
   *
   * @returns Whether the window is decorated or not.
   */
  async isDecorated() {
    return invoke("plugin:window|is_decorated", {
      label: this.label
    });
  }
  /**
   * Gets the window's current resizable state.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const resizable = await getCurrentWindow().isResizable();
   * ```
   *
   * @returns Whether the window is resizable or not.
   */
  async isResizable() {
    return invoke("plugin:window|is_resizable", {
      label: this.label
    });
  }
  /**
   * Gets the window's native maximize button state.
   *
   * #### Platform-specific
   *
   * - **Linux / iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const maximizable = await getCurrentWindow().isMaximizable();
   * ```
   *
   * @returns Whether the window's native maximize button is enabled or not.
   */
  async isMaximizable() {
    return invoke("plugin:window|is_maximizable", {
      label: this.label
    });
  }
  /**
   * Gets the window's native minimize button state.
   *
   * #### Platform-specific
   *
   * - **Linux / iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const minimizable = await getCurrentWindow().isMinimizable();
   * ```
   *
   * @returns Whether the window's native minimize button is enabled or not.
   */
  async isMinimizable() {
    return invoke("plugin:window|is_minimizable", {
      label: this.label
    });
  }
  /**
   * Gets the window's native close button state.
   *
   * #### Platform-specific
   *
   * - **iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const closable = await getCurrentWindow().isClosable();
   * ```
   *
   * @returns Whether the window's native close button is enabled or not.
   */
  async isClosable() {
    return invoke("plugin:window|is_closable", {
      label: this.label
    });
  }
  /**
   * Gets the window's current visible state.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const visible = await getCurrentWindow().isVisible();
   * ```
   *
   * @returns Whether the window is visible or not.
   */
  async isVisible() {
    return invoke("plugin:window|is_visible", {
      label: this.label
    });
  }
  /**
   * Gets the window's current title.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const title = await getCurrentWindow().title();
   * ```
   */
  async title() {
    return invoke("plugin:window|title", {
      label: this.label
    });
  }
  /**
   * Gets the window's current theme.
   *
   * #### Platform-specific
   *
   * - **macOS:** Theme was introduced on macOS 10.14. Returns `light` on macOS 10.13 and below.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const theme = await getCurrentWindow().theme();
   * ```
   *
   * @returns The window theme.
   */
  async theme() {
    return invoke("plugin:window|theme", {
      label: this.label
    });
  }
  /**
   * Whether the window is configured to be always on top of other windows or not.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const alwaysOnTop = await getCurrentWindow().isAlwaysOnTop();
   * ```
   *
   * @returns Whether the window is visible or not.
   */
  async isAlwaysOnTop() {
    return invoke("plugin:window|is_always_on_top", {
      label: this.label
    });
  }
  /**
   * The name of the Android activity hosting this window.
   *
   * On Android each window is backed by its own activity. Use this to tell windows
   * apart from native code, or to match a window with the activity declared in your
   * `AndroidManifest.xml`.
   *
   * #### Platform-specific
   *
   * - **Android:** Supported.
   * - **Windows / Linux / macOS / iOS:** Unsupported, the call rejects because the
   *   command is not registered.
   *
   * See the [mobile multiwindow guide](https://tauri.app/learn/mobile-multiwindow/).
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const activity = await getCurrentWindow().activityName();
   * ```
   *
   * @returns The activity name.
   *
   * @remarks Uses the `core:window:allow-activity-name` permission, which is part
   * of `core:window:default`.
   *
   * @since 2.11.0
   */
  async activityName() {
    return invoke("plugin:window|activity_name", {
      label: this.label
    });
  }
  /**
   * The identifier of the iOS scene hosting this window.
   *
   * On iOS each window is backed by a `UIScene`. Use this to tell windows apart
   * from native code, or to match a window with a scene configuration declared in
   * your `Info.plist`.
   *
   * #### Platform-specific
   *
   * - **iOS:** Supported.
   * - **Windows / Linux / macOS / Android:** Unsupported, the call rejects because
   *   the command is not registered.
   *
   * See the [mobile multiwindow guide](https://tauri.app/learn/mobile-multiwindow/).
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const scene = await getCurrentWindow().sceneIdentifier();
   * ```
   *
   * @returns The scene identifier.
   *
   * @remarks Uses the `core:window:allow-scene-identifier` permission, which is part
   * of `core:window:default`.
   *
   * @since 2.11.0
   */
  async sceneIdentifier() {
    return invoke("plugin:window|scene_identifier", {
      label: this.label
    });
  }
  // Setters
  /**
   * Centers the window.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().center();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-center` permission (not included
   * in `core:window:default`).
   */
  async center() {
    return invoke("plugin:window|center", {
      label: this.label
    });
  }
  /**
   *  Requests user attention to the window, this has no effect if the application
   * is already focused. How requesting for user attention manifests is platform dependent,
   * see `UserAttentionType` for details.
   *
   * Providing `null` will unset the request for user attention. Unsetting the request for
   * user attention might not be done automatically by the WM when the window receives input.
   *
   * #### Platform-specific
   *
   * - **macOS:** `null` has no effect.
   * - **Linux:** Urgency levels have the same effect.
   * @example
   * ```typescript
   * import { getCurrentWindow, UserAttentionType } from '@tauri-apps/api/window';
   * await getCurrentWindow().requestUserAttention(UserAttentionType.Critical);
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-request-user-attention` permission (not included
   * in `core:window:default`).
   */
  async requestUserAttention(requestType) {
    let requestType_ = null;
    if (requestType) {
      if (requestType === UserAttentionType.Critical) {
        requestType_ = { type: "Critical" };
      } else {
        requestType_ = { type: "Informational" };
      }
    }
    return invoke("plugin:window|request_user_attention", {
      label: this.label,
      value: requestType_
    });
  }
  /**
   * Updates the window resizable flag.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setResizable(false);
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-resizable` permission (not included
   * in `core:window:default`).
   */
  async setResizable(resizable) {
    return invoke("plugin:window|set_resizable", {
      label: this.label,
      value: resizable
    });
  }
  /**
   * Enable or disable the window.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setEnabled(false);
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-enabled` permission (not included
   * in `core:window:default`).
   *
   * @since 2.0.0
   */
  async setEnabled(enabled) {
    return invoke("plugin:window|set_enabled", {
      label: this.label,
      value: enabled
    });
  }
  /**
   * Whether the window is enabled or disabled.
   *
   * A disabled window ignores all user input; see {@link Window.setEnabled}.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * const enabled = await getCurrentWindow().isEnabled();
   * ```
   *
   * @returns `true` when the window accepts user input, `false` when it is disabled.
   *
   * @since 2.0.0
   */
  async isEnabled() {
    return invoke("plugin:window|is_enabled", {
      label: this.label
    });
  }
  /**
   * Sets whether the window's native maximize button is enabled or not.
   * If resizable is set to false, this setting is ignored.
   *
   * #### Platform-specific
   *
   * - **macOS:** Disables the "zoom" button in the window titlebar, which is also used to enter fullscreen mode.
   * - **Linux / iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setMaximizable(false);
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-maximizable` permission (not included
   * in `core:window:default`).
   */
  async setMaximizable(maximizable) {
    return invoke("plugin:window|set_maximizable", {
      label: this.label,
      value: maximizable
    });
  }
  /**
   * Sets whether the window's native minimize button is enabled or not.
   *
   * #### Platform-specific
   *
   * - **Linux / iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setMinimizable(false);
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-minimizable` permission (not included
   * in `core:window:default`).
   */
  async setMinimizable(minimizable) {
    return invoke("plugin:window|set_minimizable", {
      label: this.label,
      value: minimizable
    });
  }
  /**
   * Sets whether the window's native close button is enabled or not.
   *
   * #### Platform-specific
   *
   * - **Linux:** GTK+ will do its best to convince the window manager not to show a close button. Depending on the system, this function may not have any effect when called on a window that is already visible
   * - **iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setClosable(false);
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-closable` permission (not included
   * in `core:window:default`).
   */
  async setClosable(closable) {
    return invoke("plugin:window|set_closable", {
      label: this.label,
      value: closable
    });
  }
  /**
   * Sets the window title.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setTitle('Tauri');
   * ```
   *
   * @param title The new title
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-title` permission (not included
   * in `core:window:default`).
   */
  async setTitle(title) {
    return invoke("plugin:window|set_title", {
      label: this.label,
      value: title
    });
  }
  /**
   * Maximizes the window.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().maximize();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-maximize` permission (not included
   * in `core:window:default`).
   */
  async maximize() {
    return invoke("plugin:window|maximize", {
      label: this.label
    });
  }
  /**
   * Unmaximizes the window.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().unmaximize();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-unmaximize` permission (not included
   * in `core:window:default`).
   */
  async unmaximize() {
    return invoke("plugin:window|unmaximize", {
      label: this.label
    });
  }
  /**
   * Toggles the window maximized state.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().toggleMaximize();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-toggle-maximize` permission (not included
   * in `core:window:default`).
   */
  async toggleMaximize() {
    return invoke("plugin:window|toggle_maximize", {
      label: this.label
    });
  }
  /**
   * Minimizes the window.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().minimize();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-minimize` permission (not included
   * in `core:window:default`).
   */
  async minimize() {
    return invoke("plugin:window|minimize", {
      label: this.label
    });
  }
  /**
   * Unminimizes the window.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().unminimize();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-unminimize` permission (not included
   * in `core:window:default`).
   */
  async unminimize() {
    return invoke("plugin:window|unminimize", {
      label: this.label
    });
  }
  /**
   * Sets the window visibility to true.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().show();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-show` permission (not included
   * in `core:window:default`).
   */
  async show() {
    return invoke("plugin:window|show", {
      label: this.label
    });
  }
  /**
   * Sets the window visibility to false.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().hide();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-hide` permission (not included
   * in `core:window:default`).
   */
  async hide() {
    return invoke("plugin:window|hide", {
      label: this.label
    });
  }
  /**
   * Closes the window.
   *
   * Note this emits a closeRequested event so you can intercept it. To force window close, use {@link Window.destroy}.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().close();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-close` permission (not included
   * in `core:window:default`).
   */
  async close() {
    return invoke("plugin:window|close", {
      label: this.label
    });
  }
  /**
   * Destroys the window. Behaves like {@link Window.close} but forces the window close instead of emitting a closeRequested event.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().destroy();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-destroy` permission (not included
   * in `core:window:default`).
   */
  async destroy() {
    return invoke("plugin:window|destroy", {
      label: this.label
    });
  }
  /**
   * Whether the window should have borders and bars.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setDecorations(false);
   * ```
   *
   * @param decorations Whether the window should have borders and bars.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-decorations` permission (not included
   * in `core:window:default`).
   */
  async setDecorations(decorations) {
    return invoke("plugin:window|set_decorations", {
      label: this.label,
      value: decorations
    });
  }
  /**
   * Whether or not the window should have shadow.
   *
   * #### Platform-specific
   *
   * - **Windows:**
   *   - `false` has no effect on decorated window, shadows are always ON.
   *   - `true` will make undecorated window have a 1px white border,
   * and on Windows 11, it will have a rounded corners.
   * - **Linux:** Unsupported.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setShadow(false);
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-shadow` permission (not included
   * in `core:window:default`).
   */
  async setShadow(enable) {
    return invoke("plugin:window|set_shadow", {
      label: this.label,
      value: enable
    });
  }
  /**
   * Applies platform-specific window effects such as Mica, Acrylic, Blur or the
   * macOS vibrancy materials.
   *
   * Requires the window to be transparent, so create it with `transparent: true`
   * (or set `transparent` in `tauri.conf.json`). Give the page a transparent or
   * translucent background as well, otherwise the effect is hidden behind your own
   * background color.
   *
   * Conflicting effects are resolved by applying the first supported one and
   * ignoring the rest, so you can list a Windows and a macOS effect together.
   *
   * #### Platform-specific
   *
   * - **Windows:** If the window uses decorations or shadows, you may need
   *   [this workaround](https://github.com/tauri-apps/tao/issues/72#issuecomment-975607891).
   * - **Linux:** Unsupported.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow, Effect, EffectState } from '@tauri-apps/api/window';
   *
   * await getCurrentWindow().setEffects({
   *   effects: [Effect.Mica, Effect.Acrylic, Effect.UnderWindowBackground],
   *   state: EffectState.Active,
   *   radius: 8
   * });
   * ```
   *
   * @param effects The effects to apply, see {@link Effects}.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-effects` permission (not included
   * in `core:window:default`).
   *
   * @since 2.0.0
   */
  async setEffects(effects) {
    return invoke("plugin:window|set_effects", {
      label: this.label,
      value: effects
    });
  }
  /**
   * Clear any applied effects if possible.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().clearEffects();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-effects` permission (not included
   * in `core:window:default`), the same one used by {@link Window.setEffects}.
   *
   * @since 2.0.0
   */
  async clearEffects() {
    return invoke("plugin:window|set_effects", {
      label: this.label,
      value: null
    });
  }
  /**
   * Whether the window should always be on top of other windows.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setAlwaysOnTop(true);
   * ```
   *
   * @param alwaysOnTop Whether the window should always be on top of other windows or not.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-always-on-top` permission (not included
   * in `core:window:default`).
   */
  async setAlwaysOnTop(alwaysOnTop) {
    return invoke("plugin:window|set_always_on_top", {
      label: this.label,
      value: alwaysOnTop
    });
  }
  /**
   * Whether the window should always be below other windows.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setAlwaysOnBottom(true);
   * ```
   *
   * @param alwaysOnBottom Whether the window should always be below other windows or not.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-always-on-bottom` permission (not included
   * in `core:window:default`).
   */
  async setAlwaysOnBottom(alwaysOnBottom) {
    return invoke("plugin:window|set_always_on_bottom", {
      label: this.label,
      value: alwaysOnBottom
    });
  }
  /**
   * Prevents the window contents from being captured by other apps.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setContentProtected(true);
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-content-protected` permission (not included
   * in `core:window:default`).
   */
  async setContentProtected(protected_) {
    return invoke("plugin:window|set_content_protected", {
      label: this.label,
      value: protected_
    });
  }
  /**
   * Resizes the window with a new inner size.
   * @example
   * ```typescript
   * import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
   * await getCurrentWindow().setSize(new LogicalSize(600, 500));
   * ```
   *
   * @param size The logical or physical inner size.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-size` permission (not included
   * in `core:window:default`).
   */
  async setSize(size) {
    return invoke("plugin:window|set_size", {
      label: this.label,
      value: size instanceof Size ? size : new Size(size)
    });
  }
  /**
   * Sets the window minimum inner size. If the `size` argument is not provided, the constraint is unset.
   * @example
   * ```typescript
   * import { getCurrentWindow, PhysicalSize } from '@tauri-apps/api/window';
   * await getCurrentWindow().setMinSize(new PhysicalSize(600, 500));
   * ```
   *
   * @param size The logical or physical inner size, or `null` to unset the constraint.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-min-size` permission (not included
   * in `core:window:default`).
   */
  async setMinSize(size) {
    return invoke("plugin:window|set_min_size", {
      label: this.label,
      value: size instanceof Size ? size : size ? new Size(size) : null
    });
  }
  /**
   * Sets the window maximum inner size. If the `size` argument is undefined, the constraint is unset.
   * @example
   * ```typescript
   * import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
   * await getCurrentWindow().setMaxSize(new LogicalSize(600, 500));
   * ```
   *
   * @param size The logical or physical inner size, or `null` to unset the constraint.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-max-size` permission (not included
   * in `core:window:default`).
   */
  async setMaxSize(size) {
    return invoke("plugin:window|set_max_size", {
      label: this.label,
      value: size instanceof Size ? size : size ? new Size(size) : null
    });
  }
  /**
   * Sets the window inner size constraints.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setSizeConstraints({ minWidth: 300 });
   * ```
   *
   * @param constraints The inner size constraints in **logical pixels**, or `null`
   * to unset every constraint. Each field is optional and independent, so
   * `{ minWidth: 300 }` constrains only the width.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-size-constraints` permission (not included
   * in `core:window:default`).
   */
  async setSizeConstraints(constraints) {
    function logical(pixel) {
      return pixel ? { Logical: pixel } : null;
    }
    return invoke("plugin:window|set_size_constraints", {
      label: this.label,
      value: {
        minWidth: logical(constraints === null || constraints === void 0 ? void 0 : constraints.minWidth),
        minHeight: logical(constraints === null || constraints === void 0 ? void 0 : constraints.minHeight),
        maxWidth: logical(constraints === null || constraints === void 0 ? void 0 : constraints.maxWidth),
        maxHeight: logical(constraints === null || constraints === void 0 ? void 0 : constraints.maxHeight)
      }
    });
  }
  /**
   * Sets the window outer position.
   * @example
   * ```typescript
   * import { getCurrentWindow, LogicalPosition } from '@tauri-apps/api/window';
   * await getCurrentWindow().setPosition(new LogicalPosition(600, 500));
   * ```
   *
   * @param position The new position, in logical or physical pixels.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-position` permission (not included
   * in `core:window:default`).
   */
  async setPosition(position) {
    return invoke("plugin:window|set_position", {
      label: this.label,
      value: position instanceof Position ? position : new Position(position)
    });
  }
  /**
   * Sets the window fullscreen state.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setFullscreen(true);
   * ```
   *
   * @param fullscreen Whether the window should go to fullscreen or not.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-fullscreen` permission (not included
   * in `core:window:default`).
   */
  async setFullscreen(fullscreen) {
    return invoke("plugin:window|set_fullscreen", {
      label: this.label,
      value: fullscreen
    });
  }
  /**
   * Sets the window as fullscreen on the monitor that contains the given physical position.
   *
   * Does nothing if no monitor contains the position.
   * @example
   * ```typescript
   * import { getCurrentWindow, availableMonitors } from '@tauri-apps/api/window';
   * const monitors = await availableMonitors();
   * if (monitors.length > 1) {
   *   await getCurrentWindow().setFullscreenOnMonitor(monitors[1].position);
   * }
   * ```
   *
   * @param position A physical position inside the target monitor, such as {@linkcode Monitor.position}.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-fullscreen-on-monitor` permission (not included
   * in `core:window:default`).
   *
   * @since 2.12.0
   */
  async setFullscreenOnMonitor(position) {
    return invoke("plugin:window|set_fullscreen_on_monitor", {
      label: this.label,
      value: position
    });
  }
  /**
   * On macOS, Toggles a fullscreen mode that doesn’t require a new macOS space. Returns a boolean indicating whether the transition was successful (this won't work if the window was already in the native fullscreen).
   * This is how fullscreen used to work on macOS in versions before Lion. And allows the user to have a fullscreen window without using another space or taking control over the entire monitor.
   *
   * On other platforms, this is the same as {@link Window.setFullscreen}.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setSimpleFullscreen(true);
   * ```
   *
   * @param fullscreen Whether the window should go to simple fullscreen or not.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-simple-fullscreen` permission (not included
   * in `core:window:default`).
   *
   * @since 2.8.0
   */
  async setSimpleFullscreen(fullscreen) {
    return invoke("plugin:window|set_simple_fullscreen", {
      label: this.label,
      value: fullscreen
    });
  }
  /**
   * Bring the window to front and focus.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setFocus();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-focus` permission (not included
   * in `core:window:default`).
   */
  async setFocus() {
    return invoke("plugin:window|set_focus", {
      label: this.label
    });
  }
  /**
   * Sets whether the window can be focused.
   *
   * #### Platform-specific
   *
   * - **macOS**: If the window is already focused, it is not possible to unfocus it after calling `set_focusable(false)`.
   *   In this case, you might consider calling {@link Window.setFocus} but it will move the window to the back i.e. at the bottom in terms of z-order.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setFocusable(true);
   * ```
   *
   * @param focusable Whether the window can be focused.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-focusable` permission (not included
   * in `core:window:default`).
   */
  async setFocusable(focusable) {
    return invoke("plugin:window|set_focusable", {
      label: this.label,
      value: focusable
    });
  }
  /**
   * Sets the window icon.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setIcon('/tauri/awesome.png');
   * ```
   *
   * Note that you may need the `image-ico` or `image-png` Cargo features to use this API.
   * To enable it, change your Cargo.toml file:
   * ```toml
   * [dependencies]
   * tauri = { version = "...", features = ["...", "image-png"] }
   * ```
   *
   * @param icon Icon bytes or path to the icon file.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-icon` permission (not included
   * in `core:window:default`).
   */
  async setIcon(icon) {
    return invoke("plugin:window|set_icon", {
      label: this.label,
      value: transformImage(icon)
    });
  }
  /**
   * Whether the window icon should be hidden from the taskbar or not.
   *
   * #### Platform-specific
   *
   * - **macOS:** Unsupported.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setSkipTaskbar(true);
   * ```
   *
   * @param skip true to hide window icon, false to show it.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-skip-taskbar` permission (not included
   * in `core:window:default`).
   */
  async setSkipTaskbar(skip) {
    return invoke("plugin:window|set_skip_taskbar", {
      label: this.label,
      value: skip
    });
  }
  /**
   * Grabs the cursor, preventing it from leaving the window.
   *
   * There's no guarantee that the cursor will be hidden. You should
   * hide it by yourself if you want so.
   *
   * #### Platform-specific
   *
   * - **Linux:** Unsupported.
   * - **macOS:** This locks the cursor in a fixed location, which looks visually awkward.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setCursorGrab(true);
   * ```
   *
   * @param grab `true` to grab the cursor icon, `false` to release it.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-cursor-grab` permission (not included
   * in `core:window:default`).
   */
  async setCursorGrab(grab) {
    return invoke("plugin:window|set_cursor_grab", {
      label: this.label,
      value: grab
    });
  }
  /**
   * Modifies the cursor's visibility.
   *
   * #### Platform-specific
   *
   * - **Windows:** The cursor is only hidden within the confines of the window.
   * - **macOS:** The cursor is hidden as long as the window has input focus, even if the cursor is
   *   outside of the window.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setCursorVisible(false);
   * ```
   *
   * @param visible If `false`, this will hide the cursor. If `true`, this will show the cursor.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-cursor-visible` permission (not included
   * in `core:window:default`).
   */
  async setCursorVisible(visible) {
    return invoke("plugin:window|set_cursor_visible", {
      label: this.label,
      value: visible
    });
  }
  /**
   * Modifies the cursor icon of the window.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setCursorIcon('help');
   * ```
   *
   * @param icon The new cursor icon.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-cursor-icon` permission (not included
   * in `core:window:default`).
   */
  async setCursorIcon(icon) {
    return invoke("plugin:window|set_cursor_icon", {
      label: this.label,
      value: icon
    });
  }
  /**
   * Sets the window background color.
   *
   * #### Platform-specific:
   *
   * - **Windows:** alpha channel is ignored.
   * - **iOS / Android:** Unsupported.
   *
   * This sets the color of the window itself, which is what you see while the
   * webview is still loading or behind a transparent page. To also change the
   * webview background use {@link WebviewWindow.setBackgroundColor}.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setBackgroundColor('#2f2f2f');
   * // also accepts an RGB/RGBA tuple or an object
   * await getCurrentWindow().setBackgroundColor([47, 47, 47, 255]);
   * ```
   *
   * @param color The new background color, see {@link Color}.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-background-color` permission (not included
   * in `core:window:default`).
   *
   * @since 2.1.0
   */
  async setBackgroundColor(color) {
    return invoke("plugin:window|set_background_color", {
      label: this.label,
      value: color
    });
  }
  /**
   * Changes the position of the cursor in window coordinates.
   * @example
   * ```typescript
   * import { getCurrentWindow, LogicalPosition } from '@tauri-apps/api/window';
   * await getCurrentWindow().setCursorPosition(new LogicalPosition(600, 300));
   * ```
   *
   * @param position The new cursor position.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-cursor-position` permission (not included
   * in `core:window:default`).
   */
  async setCursorPosition(position) {
    return invoke("plugin:window|set_cursor_position", {
      label: this.label,
      value: position instanceof Position ? position : new Position(position)
    });
  }
  /**
   * Changes the cursor events behavior.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setIgnoreCursorEvents(true);
   * ```
   *
   * @param ignore `true` to ignore the cursor events; `false` to process them as usual.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-ignore-cursor-events` permission (not included
   * in `core:window:default`).
   */
  async setIgnoreCursorEvents(ignore) {
    return invoke("plugin:window|set_ignore_cursor_events", {
      label: this.label,
      value: ignore
    });
  }
  /**
   * Starts dragging the window.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().startDragging();
   * ```
   *
   * @return A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-start-dragging` permission (not included
   * in `core:window:default`).
   */
  async startDragging() {
    return invoke("plugin:window|start_dragging", {
      label: this.label
    });
  }
  /**
   * Starts resize-dragging the window.
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().startResizeDragging('SouthEast');
   * ```
   *
   * @return A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-start-resize-dragging` permission (not included
   * in `core:window:default`).
   */
  async startResizeDragging(direction) {
    return invoke("plugin:window|start_resize_dragging", {
      label: this.label,
      value: direction
    });
  }
  /**
   * Sets the badge count. It is app wide and not specific to this window.
   *
   * #### Platform-specific
   *
   * - **Windows**: Unsupported. Use {@linkcode Window.setOverlayIcon} instead.
   * - **iOS**: Sets the app icon badge; `0` or `undefined` clears it.
   * - **Android**: Unsupported.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setBadgeCount(5);
   * ```
   *
   * @param count The badge count. Use `undefined` to remove the badge.
   * @return A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-badge-count` permission (not included
   * in `core:window:default`).
   */
  async setBadgeCount(count) {
    return invoke("plugin:window|set_badge_count", {
      label: this.label,
      value: count
    });
  }
  /**
   * Sets the badge label shown on the app's dock icon. **macOS only**
   *
   * Unlike {@linkcode Window.setBadgeCount}, which takes a number, this shows
   * arbitrary short text. It is app-wide and not specific to this window.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setBadgeLabel("Hello");
   * ```
   *
   * @param label The badge label. Use `undefined` to remove the badge.
   * @return A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-badge-label` permission (not included
   * in `core:window:default`).
   */
  async setBadgeLabel(label) {
    return invoke("plugin:window|set_badge_label", {
      label: this.label,
      value: label
    });
  }
  /**
   * Sets the overlay icon. **Windows only**
   * The overlay icon can be set for every window.
   *
   *
   * Note that you may need the `image-ico` or `image-png` Cargo features to use this API.
   * To enable it, change your Cargo.toml file:
   *
   * ```toml
   * [dependencies]
   * tauri = { version = "...", features = ["...", "image-png"] }
   * ```
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setOverlayIcon("/tauri/awesome.png");
   * ```
   *
   * @param icon Icon bytes or path to the icon file. Use `undefined` to remove the overlay icon.
   * @return A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-overlay-icon` permission (not included
   * in `core:window:default`).
   */
  async setOverlayIcon(icon) {
    return invoke("plugin:window|set_overlay_icon", {
      label: this.label,
      value: icon ? transformImage(icon) : void 0
    });
  }
  /**
   * Sets the taskbar progress state.
   *
   * #### Platform-specific
   *
   * - **Linux / macOS**: Progress bar is app-wide and not specific to this window.
   * - **Linux**: Only supported desktop environments with `libunity` (e.g. GNOME).
   *
   * @example
   * ```typescript
   * import { getCurrentWindow, ProgressBarStatus } from '@tauri-apps/api/window';
   * await getCurrentWindow().setProgressBar({
   *   status: ProgressBarStatus.Normal,
   *   progress: 50,
   * });
   * ```
   *
   * @return A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-progress-bar` permission (not included
   * in `core:window:default`).
   */
  async setProgressBar(state) {
    return invoke("plugin:window|set_progress_bar", {
      label: this.label,
      value: state
    });
  }
  /**
   * Sets whether the window should be visible on all workspaces or virtual desktops.
   *
   * #### Platform-specific
   *
   * - **Windows / iOS / Android:** Unsupported.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setVisibleOnAllWorkspaces(true);
   * ```
   *
   * @param visible Whether the window should follow the user across workspaces.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-visible-on-all-workspaces` permission (not included
   * in `core:window:default`).
   *
   * @since 2.0.0
   */
  async setVisibleOnAllWorkspaces(visible) {
    return invoke("plugin:window|set_visible_on_all_workspaces", {
      label: this.label,
      value: visible
    });
  }
  /**
   * Sets the title bar style. **macOS only**.
   *
   * Use `transparent` or `overlay` to build a custom title bar: with `overlay` the
   * page extends under the title bar and only the traffic lights remain, so leave
   * room for them in your layout and pair it with {@link Window.startDragging} on a
   * draggable region.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setTitleBarStyle('overlay');
   * ```
   *
   * @param style The new title bar style, see {@link TitleBarStyle}.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-title-bar-style` permission (not included
   * in `core:window:default`).
   *
   * @since 2.0.0
   */
  async setTitleBarStyle(style) {
    return invoke("plugin:window|set_title_bar_style", {
      label: this.label,
      value: style
    });
  }
  /**
   * Set window theme, pass in `null` or `undefined` to follow system theme
   *
   * #### Platform-specific
   *
   * - **Linux / macOS**: Theme is app-wide and not specific to this window.
   * - **iOS / Android:** Unsupported.
   *
   * Use {@link Window.theme} to read the effective theme and
   * {@link Window.onThemeChanged} to react to changes.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from '@tauri-apps/api/window';
   * await getCurrentWindow().setTheme('dark');
   * // follow the system theme again
   * await getCurrentWindow().setTheme(null);
   * ```
   *
   * @param theme The theme to apply, or `null`/`undefined` to follow the system theme.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:window:allow-set-theme` permission (not included
   * in `core:window:default`).
   *
   * @since 2.0.0
   */
  async setTheme(theme) {
    return invoke("plugin:window|set_theme", {
      label: this.label,
      value: theme
    });
  }
  // Listeners
  /**
   * Listen to window resize.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from "@tauri-apps/api/window";
   * const unlisten = await getCurrentWindow().onResized(({ payload: size }) => {
   *  console.log('Window resized', size);
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listener is removed automatically when this window is destroyed,
   * so you do not need to unlisten just because the window is closing. Do call the
   * returned function when the listener's own scope ends, e.g. on page navigation
   * or when a component unmounts.
   */
  async onResized(handler) {
    return this.listen(TauriEvent.WINDOW_RESIZED, (e) => {
      e.payload = new PhysicalSize(e.payload);
      handler(e);
    });
  }
  /**
   * Listen to window move.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from "@tauri-apps/api/window";
   * const unlisten = await getCurrentWindow().onMoved(({ payload: position }) => {
   *  console.log('Window moved', position);
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listener is removed automatically when this window is destroyed,
   * so you do not need to unlisten just because the window is closing. Do call the
   * returned function when the listener's own scope ends, e.g. on page navigation
   * or when a component unmounts.
   */
  async onMoved(handler) {
    return this.listen(TauriEvent.WINDOW_MOVED, (e) => {
      e.payload = new PhysicalPosition(e.payload);
      handler(e);
    });
  }
  /**
   * Listen to window close requested. Emitted when the user requests to closes the window.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from "@tauri-apps/api/window";
   * // `confirm` comes from the dialog plugin, which you have to add separately:
   * // `pnpm tauri add dialog`
   * import { confirm } from '@tauri-apps/plugin-dialog';
   * const unlisten = await getCurrentWindow().onCloseRequested(async (event) => {
   *   const confirmed = await confirm('Are you sure?');
   *   if (!confirmed) {
   *     // user did not confirm closing the window; let's prevent it
   *     event.preventDefault();
   *   }
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listener is removed automatically when this window is destroyed,
   * so you do not need to unlisten just because the window is closing. Do call the
   * returned function when the listener's own scope ends, e.g. on page navigation
   * or when a component unmounts.
   */
  async onCloseRequested(handler) {
    return this.listen(TauriEvent.WINDOW_CLOSE_REQUESTED, async (event) => {
      const evt = new CloseRequestedEvent(event);
      await handler(evt);
      if (!evt.isPreventDefault()) {
        await this.destroy();
      }
    });
  }
  /**
   * Listen to a file drop event.
   * The listener is triggered when the user hovers the selected files on the webview,
   * drops the files or cancels the operation.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from "@tauri-apps/api/window";
   * const unlisten = await getCurrentWindow().onDragDropEvent((event) => {
   *  if (event.payload.type === 'over') {
   *    console.log('User hovering', event.payload.position);
   *  } else if (event.payload.type === 'drop') {
   *    console.log('User dropped', event.payload.paths);
   *  } else {
   *    console.log('File drop cancelled');
   *  }
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listener is removed automatically when this window is destroyed,
   * so you do not need to unlisten just because the window is closing. Do call the
   * returned function when the listener's own scope ends, e.g. on page navigation
   * or when a component unmounts.
   */
  async onDragDropEvent(handler) {
    const unlistenDrag = await this.listen(TauriEvent.DRAG_ENTER, (event) => {
      handler({
        ...event,
        payload: {
          type: "enter",
          paths: event.payload.paths,
          position: new PhysicalPosition(event.payload.position)
        }
      });
    });
    const unlistenDragOver = await this.listen(TauriEvent.DRAG_OVER, (event) => {
      handler({
        ...event,
        payload: {
          type: "over",
          position: new PhysicalPosition(event.payload.position)
        }
      });
    });
    const unlistenDrop = await this.listen(TauriEvent.DRAG_DROP, (event) => {
      handler({
        ...event,
        payload: {
          type: "drop",
          paths: event.payload.paths,
          position: new PhysicalPosition(event.payload.position)
        }
      });
    });
    const unlistenCancel = await this.listen(TauriEvent.DRAG_LEAVE, (event) => {
      handler({ ...event, payload: { type: "leave" } });
    });
    return async () => {
      await Promise.all([
        unlistenDrag(),
        unlistenDrop(),
        unlistenDragOver(),
        unlistenCancel()
      ]);
    };
  }
  /**
   * Listen to window focus change.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from "@tauri-apps/api/window";
   * const unlisten = await getCurrentWindow().onFocusChanged(({ payload: focused }) => {
   *  console.log('Focus changed, window is focused? ' + focused);
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listener is removed automatically when this window is destroyed,
   * so you do not need to unlisten just because the window is closing. Do call the
   * returned function when the listener's own scope ends, e.g. on page navigation
   * or when a component unmounts.
   */
  async onFocusChanged(handler) {
    const unlistenFocus = await this.listen(TauriEvent.WINDOW_FOCUS, (event) => {
      handler({ ...event, payload: true });
    });
    const unlistenBlur = await this.listen(TauriEvent.WINDOW_BLUR, (event) => {
      handler({ ...event, payload: false });
    });
    return async () => {
      await Promise.all([unlistenFocus(), unlistenBlur()]);
    };
  }
  /**
   * Listen to window scale change. Emitted when the window's scale factor has changed.
   * The following user actions can cause DPI changes:
   * - Changing the display's resolution.
   * - Changing the display's scale factor (e.g. in Control Panel on Windows).
   * - Moving the window to a display with a different scale factor.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from "@tauri-apps/api/window";
   * const unlisten = await getCurrentWindow().onScaleChanged(({ payload }) => {
   *  console.log('Scale changed', payload.scaleFactor, payload.size);
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listener is removed automatically when this window is destroyed,
   * so you do not need to unlisten just because the window is closing. Do call the
   * returned function when the listener's own scope ends, e.g. on page navigation
   * or when a component unmounts.
   */
  async onScaleChanged(handler) {
    return this.listen(TauriEvent.WINDOW_SCALE_FACTOR_CHANGED, (e) => {
      e.payload.size = new PhysicalSize(e.payload.size);
      handler(e);
    });
  }
  /**
   * Listen to the system theme change.
   *
   * @example
   * ```typescript
   * import { getCurrentWindow } from "@tauri-apps/api/window";
   * const unlisten = await getCurrentWindow().onThemeChanged(({ payload: theme }) => {
   *  console.log('New theme: ' + theme);
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listener is removed automatically when this window is destroyed,
   * so you do not need to unlisten just because the window is closing. Do call the
   * returned function when the listener's own scope ends, e.g. on page navigation
   * or when a component unmounts.
   */
  async onThemeChanged(handler) {
    return this.listen(TauriEvent.WINDOW_THEME_CHANGED, handler);
  }
};
var BackgroundThrottlingPolicy;
(function(BackgroundThrottlingPolicy2) {
  BackgroundThrottlingPolicy2["Disabled"] = "disabled";
  BackgroundThrottlingPolicy2["Throttle"] = "throttle";
  BackgroundThrottlingPolicy2["Suspend"] = "suspend";
})(BackgroundThrottlingPolicy || (BackgroundThrottlingPolicy = {}));
var ScrollBarStyle;
(function(ScrollBarStyle2) {
  ScrollBarStyle2["Default"] = "default";
  ScrollBarStyle2["FluentOverlay"] = "fluentOverlay";
})(ScrollBarStyle || (ScrollBarStyle = {}));
var Effect;
(function(Effect2) {
  Effect2["AppearanceBased"] = "appearanceBased";
  Effect2["Light"] = "light";
  Effect2["Dark"] = "dark";
  Effect2["MediumLight"] = "mediumLight";
  Effect2["UltraDark"] = "ultraDark";
  Effect2["Titlebar"] = "titlebar";
  Effect2["Selection"] = "selection";
  Effect2["Menu"] = "menu";
  Effect2["Popover"] = "popover";
  Effect2["Sidebar"] = "sidebar";
  Effect2["HeaderView"] = "headerView";
  Effect2["Sheet"] = "sheet";
  Effect2["WindowBackground"] = "windowBackground";
  Effect2["HudWindow"] = "hudWindow";
  Effect2["FullScreenUI"] = "fullScreenUI";
  Effect2["Tooltip"] = "tooltip";
  Effect2["ContentBackground"] = "contentBackground";
  Effect2["UnderWindowBackground"] = "underWindowBackground";
  Effect2["UnderPageBackground"] = "underPageBackground";
  Effect2["LiquidGlassRegular"] = "liquidGlassRegular";
  Effect2["LiquidGlassClear"] = "liquidGlassClear";
  Effect2["Mica"] = "mica";
  Effect2["Blur"] = "blur";
  Effect2["Acrylic"] = "acrylic";
  Effect2["Tabbed"] = "tabbed";
  Effect2["TabbedDark"] = "tabbedDark";
  Effect2["TabbedLight"] = "tabbedLight";
})(Effect || (Effect = {}));
var EffectState;
(function(EffectState2) {
  EffectState2["FollowsWindowActiveState"] = "followsWindowActiveState";
  EffectState2["Active"] = "active";
  EffectState2["Inactive"] = "inactive";
})(EffectState || (EffectState = {}));
async function cursorPosition() {
  return invoke("plugin:window|cursor_position").then((v) => new PhysicalPosition(v));
}

// node_modules/@tauri-apps/api/webview.js
function getCurrentWebview() {
  return new Webview(getCurrentWindow(), window.__TAURI_INTERNALS__.metadata.currentWebview.label, {
    // @ts-expect-error `skip` is not defined in the public API but it is handled by the constructor
    skip: true
  });
}
async function getAllWebviews() {
  return invoke("plugin:webview|get_all_webviews").then((webviews) => webviews.map((w) => new Webview(new Window(w.windowLabel, {
    // @ts-expect-error `skip` is not defined in the public API but it is handled by the constructor
    skip: true
  }), w.label, {
    // @ts-expect-error `skip` is not defined in the public API but it is handled by the constructor
    skip: true
  })));
}
var localTauriEvents2 = ["tauri://created", "tauri://error"];
var Webview = class {
  /**
   * Creates a new Webview.
   * @example
   * ```typescript
   * import { Window } from '@tauri-apps/api/window'
   * import { Webview } from '@tauri-apps/api/webview'
   * const appWindow = new Window('my-label')
   *
   * appWindow.once('tauri://created', async function() {
   *   const webview = new Webview(appWindow, 'my-label', {
   *     url: 'https://github.com/tauri-apps/tauri',
   *
   *     // create a webview with specific logical position and size
   *     x: 0,
   *     y: 0,
   *     width: 800,
   *     height: 600,
   *   });
   *
   *   webview.once('tauri://created', function () {
   *     // webview successfully created
   *   });
   *   webview.once('tauri://error', function (e) {
   *     // an error happened creating the webview
   *   });
   * });
   * ```
   *
   * @param window the window to add this webview to.
   * @param label The unique webview label. Must be alphanumeric: `a-zA-Z-/:_`.
   * @param options The webview configuration, see {@link WebviewOptions}.
   * @returns The {@link Webview} instance to communicate with the webview.
   *
   * @remarks Requires the `unstable` Cargo feature on the `tauri` crate
   * (`tauri = { version = "2", features = ["unstable"] }`), otherwise the call
   * rejects with an "unstable feature not supported" error. It also requires the
   * `core:webview:allow-create-webview` permission, which is not included in
   * `core:webview:default`.
   */
  constructor(window2, label, options) {
    this.window = window2;
    this.label = label;
    this.listeners = /* @__PURE__ */ Object.create(null);
    if (!(options === null || options === void 0 ? void 0 : options.skip)) {
      invoke("plugin:webview|create_webview", {
        windowLabel: window2.label,
        options: {
          ...options,
          label,
          onNewWindow: typeof (options === null || options === void 0 ? void 0 : options.onNewWindow) === "string" ? { action: options.onNewWindow } : options === null || options === void 0 ? void 0 : options.onNewWindow
        }
      }).then(async () => this.emit("tauri://created")).catch(async (e) => this.emit("tauri://error", e));
    }
  }
  /**
   * Gets the Webview for the webview associated with the given label.
   * @example
   * ```typescript
   * import { Webview } from '@tauri-apps/api/webview';
   * const mainWebview = Webview.getByLabel('main');
   * ```
   *
   * @param label The webview label.
   * @returns The Webview instance to communicate with the webview or null if the webview doesn't exist.
   */
  static async getByLabel(label) {
    var _a;
    return (_a = (await getAllWebviews()).find((w) => w.label === label)) !== null && _a !== void 0 ? _a : null;
  }
  /**
   * Get an instance of `Webview` for the current webview.
   */
  static getCurrent() {
    return getCurrentWebview();
  }
  /**
   * Gets a list of instances of `Webview` for all available webviews.
   */
  static async getAll() {
    return getAllWebviews();
  }
  /**
   * Listen to an emitted event on this webview.
   *
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * const unlisten = await getCurrentWebview().listen<string>('state-changed', (event) => {
   *   console.log(`Got error: ${payload}`);
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @param event Event name. Must include only alphanumeric characters, `-`, `/`, `:` and `_`.
   * @param handler Event handler.
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listener is removed automatically when this webview is destroyed,
   * so you do not need to unlisten just because the webview is closing. Do call the
   * returned function when the listener's own scope ends, e.g. on page navigation
   * or when a component unmounts.
   */
  async listen(event, handler) {
    if (this._handleTauriEvent(event, handler)) {
      return () => {
        const listeners = this.listeners[event];
        listeners.splice(listeners.indexOf(handler), 1);
      };
    }
    return listen(event, handler, {
      target: { kind: "Webview", label: this.label }
    });
  }
  /**
   * Listen to an emitted event on this webview only once.
   *
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * const unlisten = await getCurrentWebview().once<null>('initialized', (event) => {
   *   console.log(`Webview initialized!`);
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * @param event Event name. Must include only alphanumeric characters, `-`, `/`, `:` and `_`.
   * @param handler Event handler.
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listener removes itself after the first event and is also removed
   * automatically when this webview is destroyed. Do call the returned function if
   * the listener's own scope ends before the event arrives.
   */
  async once(event, handler) {
    if (this._handleTauriEvent(event, handler)) {
      return () => {
        const listeners = this.listeners[event];
        listeners.splice(listeners.indexOf(handler), 1);
      };
    }
    return once(event, handler, {
      target: { kind: "Webview", label: this.label }
    });
  }
  /**
   * Emits an event to all {@link EventTarget|targets}.
   *
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * await getCurrentWebview().emit('webview-loaded', { loggedIn: true, token: 'authToken' });
   * ```
   *
   * @param event Event name. Must include only alphanumeric characters, `-`, `/`, `:` and `_`.
   * @param payload Event payload.
   */
  async emit(event, payload) {
    if (localTauriEvents2.includes(event)) {
      for (const handler of this.listeners[event] || []) {
        handler({
          event,
          id: -1,
          payload
        });
      }
      return;
    }
    return emit(event, payload);
  }
  /**
   * Emits an event to all {@link EventTarget|targets} matching the given target.
   *
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * await getCurrentWebview().emitTo('main', 'webview-loaded', { loggedIn: true, token: 'authToken' });
   * ```
   *
   * @param target Label of the target Window/Webview/WebviewWindow or raw {@link EventTarget} object.
   * @param event Event name. Must include only alphanumeric characters, `-`, `/`, `:` and `_`.
   * @param payload Event payload.
   */
  async emitTo(target, event, payload) {
    if (localTauriEvents2.includes(event)) {
      for (const handler of this.listeners[event] || []) {
        handler({
          event,
          id: -1,
          payload
        });
      }
      return;
    }
    return emitTo(target, event, payload);
  }
  /** @ignore */
  _handleTauriEvent(event, handler) {
    if (localTauriEvents2.includes(event)) {
      if (!(event in this.listeners)) {
        this.listeners[event] = [handler];
      } else {
        this.listeners[event].push(handler);
      }
      return true;
    }
    return false;
  }
  // Getters
  /**
   * The position of the top-left hand corner of the webview's client area relative to the top-left hand corner of the desktop.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * const position = await getCurrentWebview().position();
   * ```
   *
   * @returns The webview's position, in physical pixels.
   *
   * @remarks Uses the `core:webview:allow-webview-position` permission, which is
   * part of `core:webview:default`.
   */
  async position() {
    return invoke("plugin:webview|webview_position", {
      label: this.label
    }).then((p) => new PhysicalPosition(p));
  }
  /**
   * The physical size of the webview's client area.
   * The client area is the content of the webview, excluding the title bar and borders.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * const size = await getCurrentWebview().size();
   * ```
   *
   * @returns The webview's size, in physical pixels.
   *
   * @remarks Uses the `core:webview:allow-webview-size` permission, which is part
   * of `core:webview:default`.
   */
  async size() {
    return invoke("plugin:webview|webview_size", {
      label: this.label
    }).then((s) => new PhysicalSize(s));
  }
  // Setters
  /**
   * Closes the webview.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * await getCurrentWebview().close();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:webview:allow-webview-close` permission (not
   * included in `core:webview:default`).
   */
  async close() {
    return invoke("plugin:webview|webview_close", {
      label: this.label
    });
  }
  /**
   * Resizes the webview.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * import { LogicalSize } from '@tauri-apps/api/dpi';
   * await getCurrentWebview().setSize(new LogicalSize(600, 500));
   * ```
   *
   * @param size The logical or physical size.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:webview:allow-set-webview-size` permission (not
   * included in `core:webview:default`).
   */
  async setSize(size) {
    return invoke("plugin:webview|set_webview_size", {
      label: this.label,
      value: size instanceof Size ? size : new Size(size)
    });
  }
  /**
   * Sets the webview position.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * import { LogicalPosition } from '@tauri-apps/api/dpi';
   * await getCurrentWebview().setPosition(new LogicalPosition(600, 500));
   * ```
   *
   * @param position The new position, in logical or physical pixels, relative to
   * the top-left corner of the hosting window.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:webview:allow-set-webview-position` permission (not
   * included in `core:webview:default`).
   */
  async setPosition(position) {
    return invoke("plugin:webview|set_webview_position", {
      label: this.label,
      value: position instanceof Position ? position : new Position(position)
    });
  }
  /**
   * Bring the webview to front and focus.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * await getCurrentWebview().setFocus();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:webview:allow-set-webview-focus` permission (not
   * included in `core:webview:default`).
   */
  async setFocus() {
    return invoke("plugin:webview|set_webview_focus", {
      label: this.label
    });
  }
  /**
   * Sets whether the webview should automatically grow and shrink its size and position when the parent window resizes.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * await getCurrentWebview().setAutoResize(true);
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:webview:allow-set-webview-auto-resize` permission
   * (not included in `core:webview:default`).
   */
  async setAutoResize(autoResize) {
    return invoke("plugin:webview|set_webview_auto_resize", {
      label: this.label,
      value: autoResize
    });
  }
  /**
   * Hide the webview.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * await getCurrentWebview().hide();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:webview:allow-webview-hide` permission (not
   * included in `core:webview:default`).
   */
  async hide() {
    return invoke("plugin:webview|webview_hide", {
      label: this.label
    });
  }
  /**
   * Show the webview.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * await getCurrentWebview().show();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:webview:allow-webview-show` permission (not
   * included in `core:webview:default`).
   */
  async show() {
    return invoke("plugin:webview|webview_show", {
      label: this.label
    });
  }
  /**
   * Set webview zoom level.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * await getCurrentWebview().setZoom(1.5);
   * ```
   *
   * @param scaleFactor The zoom level, where `1` is 100%.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:webview:allow-set-webview-zoom` permission (not
   * included in `core:webview:default`).
   */
  async setZoom(scaleFactor) {
    return invoke("plugin:webview|set_webview_zoom", {
      label: this.label,
      value: scaleFactor
    });
  }
  /**
   * Moves this webview to the window with the given label.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * await getCurrentWebview().reparent('other-window');
   * ```
   *
   * @param window The target window, or its label.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:webview:allow-reparent` permission (not included in
   * `core:webview:default`).
   */
  async reparent(window2) {
    return invoke("plugin:webview|reparent", {
      label: this.label,
      window: typeof window2 === "string" ? window2 : window2.label
    });
  }
  /**
   * Clears all browsing data for this webview: cookies, localStorage, IndexedDB,
   * caches and any other data the webview stores for the loaded origins.
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * await getCurrentWebview().clearAllBrowsingData();
   * ```
   *
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:webview:allow-clear-all-browsing-data` permission
   * (not included in `core:webview:default`).
   */
  async clearAllBrowsingData() {
    return invoke("plugin:webview|clear_all_browsing_data");
  }
  /**
   * Specify the webview background color.
   *
   * #### Platform-specific:
   *
   * - **macOS / iOS**: Not implemented.
   * - **Windows**:
   *   - On Windows 7, transparency is not supported and the alpha value will be ignored.
   *   - On Windows higher than 7: translucent colors are not supported so any alpha value other than `0` will be replaced by `255`
   *
   * @example
   * ```typescript
   * import { getCurrentWebview } from '@tauri-apps/api/webview';
   * await getCurrentWebview().setBackgroundColor('#2f2f2f');
   * // or with an RGBA tuple, or `null` to restore the default background
   * await getCurrentWebview().setBackgroundColor([47, 47, 47, 255]);
   * ```
   *
   * @param color The new background color, or `null` to reset it.
   * @returns A promise indicating the success or failure of the operation.
   *
   * @remarks Requires the `core:webview:allow-set-webview-background-color`
   * permission (not included in `core:webview:default`).
   *
   * @since 2.1.0
   */
  async setBackgroundColor(color) {
    return invoke("plugin:webview|set_webview_background_color", {
      label: this.label,
      value: color
    });
  }
  // Listeners
  /**
   * Listen to a file drop event.
   * The listener is triggered when the user hovers the selected files on the webview,
   * drops the files or cancels the operation.
   *
   * @example
   * ```typescript
   * import { getCurrentWebview } from "@tauri-apps/api/webview";
   * const unlisten = await getCurrentWebview().onDragDropEvent((event) => {
   *  if (event.payload.type === 'over') {
   *    console.log('User hovering', event.payload.position);
   *  } else if (event.payload.type === 'drop') {
   *    console.log('User dropped', event.payload.paths);
   *  } else {
   *    console.log('File drop cancelled');
   *  }
   * });
   *
   * // call unlisten when your handler goes out of scope e.g. the component is unmounted
   * unlisten();
   * ```
   *
   * When the debugger panel is open, the drop position of this event may be inaccurate due to a known limitation.
   * To retrieve the correct drop position, please detach the debugger.
   *
   * @returns A promise resolving to a function to unlisten to the event.
   *
   * @remarks The listeners are removed automatically when this webview is
   * destroyed. Do call the returned function when the listener's own scope ends,
   * e.g. on page navigation or when a component unmounts.
   */
  async onDragDropEvent(handler) {
    const unlistenDragEnter = await this.listen(TauriEvent.DRAG_ENTER, (event) => {
      handler({
        ...event,
        payload: {
          type: "enter",
          paths: event.payload.paths,
          position: new PhysicalPosition(event.payload.position)
        }
      });
    });
    const unlistenDragOver = await this.listen(TauriEvent.DRAG_OVER, (event) => {
      handler({
        ...event,
        payload: {
          type: "over",
          position: new PhysicalPosition(event.payload.position)
        }
      });
    });
    const unlistenDragDrop = await this.listen(TauriEvent.DRAG_DROP, (event) => {
      handler({
        ...event,
        payload: {
          type: "drop",
          paths: event.payload.paths,
          position: new PhysicalPosition(event.payload.position)
        }
      });
    });
    const unlistenDragLeave = await this.listen(TauriEvent.DRAG_LEAVE, (event) => {
      handler({ ...event, payload: { type: "leave" } });
    });
    return async () => {
      await Promise.all([
        unlistenDragEnter(),
        unlistenDragDrop(),
        unlistenDragOver(),
        unlistenDragLeave()
      ]);
    };
  }
};

// node_modules/@seelen-ui/lib/dist/esm/src/resource/widget/abstractions/0_core.js
var Widget_0 = class {
  _windowId = "";
  /** current webview where the widget is running */
  webview = getCurrentWebview();
  /** current window where the widget is running */
  window = getCurrentWindow();
  /** Returns the current window id of the widget */
  get windowId() {
    return this._windowId;
  }
  async prepare() {
    this._windowId = await invoke2(SeelenCommand.GetSelfWindowId);
  }
};

// node_modules/@seelen-ui/lib/dist/esm/src/resource/widget/abstractions/1_rect.js
var _sizeSubs;
function registerSizeChange(cb) {
  if (!_sizeSubs) {
    _sizeSubs = /* @__PURE__ */ new Set();
    getCurrentWindow().onResized(({ payload }) => {
      _sizeSubs.forEach((cb2) => cb2(payload));
    });
  }
  _sizeSubs.add(cb);
  return () => {
    _sizeSubs.delete(cb);
  };
}
var _posSubs;
function registerPosChange(cb) {
  if (!_posSubs) {
    _posSubs = /* @__PURE__ */ new Set();
    getCurrentWindow().onMoved(({ payload }) => {
      _posSubs.forEach((cb2) => cb2(payload));
    });
  }
  _posSubs.add(cb);
  return () => {
    _posSubs.delete(cb);
  };
}
var Widget_1 = class extends Widget_0 {
  _size = { width: 0, height: 0 };
  _position = { x: 0, y: 0 };
  async prepare() {
    await super.prepare();
    const win = getCurrentWindow();
    registerSizeChange((v) => this._size = v);
    registerPosChange((v) => this._position = v);
    this._size = await win.outerSize();
    this._position = await win.outerPosition();
  }
  get size() {
    return { ...this._size };
  }
  get position() {
    return { ...this._position };
  }
  get frame() {
    return { ...this._position, ...this._size };
  }
  get rect() {
    return {
      left: this._position.x,
      top: this._position.y,
      right: this._position.x + this._size.width,
      bottom: this._position.y + this._size.height
    };
  }
  onResized(cb) {
    return registerSizeChange(cb);
  }
  onMoved(cb) {
    return registerPosChange(cb);
  }
  onFrameChange(cb) {
    const unsub1 = registerSizeChange((size) => cb({ ...size, ...this._position }));
    const unsub2 = registerPosChange((point) => cb({ ...point, ...this._size }));
    return () => {
      unsub1();
      unsub2();
    };
  }
  onRectChange(cb) {
    return this.onFrameChange((frame) => cb({
      left: frame.x,
      top: frame.y,
      right: frame.x + frame.width,
      bottom: frame.y + frame.height
    }));
  }
  async __unsafe_setSelfPosition(rect, ref) {
    await invoke2(SeelenCommand.SetSelfPosition, {
      rect: {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        right: Math.round(rect.right),
        bottom: Math.round(rect.bottom)
      }
    });
    ref.x = rect.left;
    ref.y = rect.top;
    ref.width = rect.right - rect.left;
    ref.height = rect.bottom - rect.top;
  }
};

// node_modules/@seelen-ui/lib/dist/esm/src/resource/widget/abstractions/2_triggering.js
var _triggerSubs = /* @__PURE__ */ new Set();
var _listenerRegistration;
function registerTrigger(cb) {
  if (!_listenerRegistration) {
    _listenerRegistration = getCurrentWebview().listen(SeelenEvent.WidgetTriggered, ({ payload }) => {
      _triggerSubs.forEach((cb2) => cb2(payload));
    }).then(() => {
    }, (error) => {
      _listenerRegistration = void 0;
      console.error("Could not register the widget trigger listener", error);
    });
  }
  _triggerSubs.add(cb);
  return () => {
    _triggerSubs.delete(cb);
  };
}
var Widget_2 = class extends Widget_1 {
  onTrigger(cb) {
    return registerTrigger(cb);
  }
  /**
   * Resolves once the trigger listener (if any) is registered. Pending triggers are delivered
   * as soon as the widget reports `Ready`, so it must not be reported before this.
   */
  async waitTriggerListener() {
    await _listenerRegistration;
  }
};

// node_modules/@seelen-ui/lib/dist/esm/src/resource/widget/abstractions/3_autosize.js
var OptimisiticFrame = class {
  x = 0;
  y = 0;
  width = 0;
  height = 0;
  init(widget) {
    const { x, y, width, height } = widget.frame;
    this.width = width;
    this.height = height;
    this.x = x;
    this.y = y;
    widget.onResized((e) => {
      OPTIMISTIC_FRAME.runExclusive((ref) => {
        ref.width = e.width;
        ref.height = e.height;
      });
    });
    widget.onMoved((e) => {
      OPTIMISTIC_FRAME.runExclusive((ref) => {
        ref.x = e.x;
        ref.y = e.y;
      });
    });
  }
};
var OPTIMISTIC_FRAME = new Mutex(new OptimisiticFrame());
var Widget_3 = class extends Widget_2 {
  autoSize = {
    enabled: false,
    element: document.body,
    fitOnScreen: true
  };
  constructor() {
    super();
    this.executeAutoSize = this.executeAutoSize.bind(this);
  }
  setupAutoSizer(element, fitOnScreen) {
    this.autoSize = { ...this.autoSize, element, fitOnScreen, enabled: true };
    this.window.setResizable(false);
    this.onTrigger(({ alignX, alignY }) => {
      OPTIMISTIC_FRAME.runExclusive(() => {
        this.autoSize.originX = alignX;
        this.autoSize.originY = alignY;
      });
    });
    const observer = new ResizeObserver(this.executeAutoSize);
    observer.observe(element, {
      box: "border-box"
    });
  }
  async executeAutoSize() {
    const guard = await OPTIMISTIC_FRAME.acquire();
    const { x, y, width, height } = guard.value;
    let frame = {
      x,
      y,
      width: Math.ceil(this.autoSize.element.scrollWidth * globalThis.window.devicePixelRatio),
      height: Math.ceil(this.autoSize.element.scrollHeight * globalThis.window.devicePixelRatio)
    };
    const widthDiff = frame.width - width;
    const heightDiff = frame.height - height;
    if (widthDiff === 0 && heightDiff === 0) {
      guard.release();
      return;
    }
    if (this.autoSize.originX === Alignment.Center) {
      frame.x -= widthDiff / 2;
    } else if (this.autoSize.originX === Alignment.End) {
      frame.x -= widthDiff;
    }
    if (this.autoSize.originY === Alignment.Center) {
      frame.y -= heightDiff / 2;
    } else if (this.autoSize.originY === Alignment.End) {
      frame.y -= heightDiff;
    }
    if (this.autoSize.fitOnScreen) {
      frame = fitIntoMonitor(frame);
    }
    try {
      await this.__unsafe_setSelfPosition({
        left: frame.x,
        top: frame.y,
        right: frame.x + frame.width,
        bottom: frame.y + frame.height
      }, guard.value);
    } finally {
      guard.release();
    }
  }
};

// node_modules/@seelen-ui/lib/dist/esm/src/resource/widget/abstractions/4_visibility.js
var HIDE_ANIMATION_MAX_MS = 200;
var debouncedClose = debounce(async () => {
  const window2 = getCurrentWindow();
  if (!await window2.isVisible()) {
    await window2.close();
  }
}, 3e4);
var Widget_4 = class extends Widget_3 {
  _destroyOnHide = false;
  /**
   * Incremented on every show/hide call, so any in-flight call can detect it was superseded
   * by a newer one after each `await` and bail out.
   */
  _visibilityToken = 0;
  _visible = false;
  get visibilityToken() {
    return this._visibilityToken;
  }
  /**
   * Cached visibility, updated synchronously on `show()`/`hide()` calls (a hide in progress counts as hidden).
   * Windows shown/hidden directly via `window.show()`/`window.hide()` are not tracked.
   */
  get visible() {
    return this._visible;
  }
  _visibilitySubs = /* @__PURE__ */ new Set();
  /**
   * Called synchronously when `show()`/`hide()` change the cached visibility, before the hide
   * animation plays (so the widget can follow it).
   */
  onVisibilityChange(cb) {
    this._visibilitySubs.add(cb);
    return () => {
      this._visibilitySubs.delete(cb);
    };
  }
  setVisible(visible) {
    if (this._visible === visible)
      return;
    this._visible = visible;
    this._visibilitySubs.forEach((cb) => cb(visible));
  }
  async show() {
    const token = ++this._visibilityToken;
    this.setVisible(true);
    debouncedClose.cancel();
    await this.window.show();
    if (token === this._visibilityToken) {
      delete globalThis.document.documentElement.dataset.widgetHidden;
    }
  }
  async hide() {
    const token = ++this._visibilityToken;
    globalThis.document.documentElement.dataset.widgetHidden = "";
    this.setVisible(false);
    await this.waitHideAnimations();
    if (token !== this._visibilityToken) {
      return;
    }
    await this.window.hide();
    if (this._destroyOnHide && token === this._visibilityToken) {
      debouncedClose();
    }
  }
  /**
   * Resolves once the finite animations/transitions triggered by the visibility change end.
   * Canceled animations (e.g. a transition reversed by a new show) also resolve it.
   */
  async waitHideAnimations() {
    const animations = globalThis.document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity);
    if (animations.length === 0) {
      return;
    }
    let timeout;
    await Promise.race([
      Promise.allSettled(animations.map((animation) => animation.finished)),
      new Promise((resolve) => timeout = setTimeout(resolve, HIDE_ANIMATION_MAX_MS))
    ]);
    clearTimeout(timeout);
  }
};

// node_modules/@seelen-ui/lib/dist/esm/src/resource/widget/abstractions/mod.js
var WidgetBasics = class extends Widget_4 {
};

// node_modules/@seelen-ui/lib/dist/esm/src/resource/widget/hover.js
var HOVER_OUT_GRACE_MS = 150;
var HoverDismissal = class {
  popupRect;
  hide;
  pointer;
  stopListening = null;
  hideDelayed;
  constructor(popupRect, hide, pointer) {
    this.popupRect = popupRect;
    this.hide = hide;
    this.pointer = pointer;
    this.hideDelayed = debounce(() => {
      this.stop();
      this.hide().catch(console.error);
    }, HOVER_OUT_GRACE_MS);
  }
  /** Arms (or re-anchors) the dismissal. */
  start(anchor) {
    this.stop();
    let active = true;
    let movedSinceSample = false;
    const unlisten = this.pointer.subscribe((x, y) => {
      if (!active)
        return;
      movedSinceSample = true;
      this.checkPosition(x, y, anchor);
    });
    this.stopListening = () => {
      active = false;
      unlisten.then((unsubscribe) => unsubscribe()).catch(console.error);
    };
    unlisten.then(async () => {
      if (!active)
        return;
      movedSinceSample = false;
      const { x, y } = await this.pointer.position();
      if (active && !movedSinceSample)
        this.checkPosition(x, y, anchor);
    }).catch(console.error);
  }
  checkPosition(x, y, anchor) {
    if (isInsideHoverBridge(x, y, this.popupRect(), anchor)) {
      this.hideDelayed.cancel();
    } else if (!this.hideDelayed.pending()) {
      this.hideDelayed();
    }
  }
  /** Releases the listener. */
  stop() {
    this.hideDelayed.cancel();
    this.stopListening?.();
    this.stopListening = null;
  }
};
function isInsideHoverBridge(x, y, popup, anchor) {
  const left = anchor ? Math.min(popup.left, anchor.left) : popup.left;
  const top = anchor ? Math.min(popup.top, anchor.top) : popup.top;
  const right = anchor ? Math.max(popup.right, anchor.right) : popup.right;
  const bottom = anchor ? Math.max(popup.bottom, anchor.bottom) : popup.bottom;
  return x >= left && x <= right && y >= top && y <= bottom;
}

// node_modules/@seelen-ui/lib/dist/esm/src/resource/widget/mod.js
var Widget = class _Widget extends WidgetBasics {
  /**
   * Alternative accesor for the current running widget.\
   * Will throw if the library is being used on a non Seelen UI environment
   */
  static getCurrent() {
    const scope = globalThis;
    if (!scope.__SLU_WIDGET) {
      throw new Error("The library is being used on a non Seelen UI environment");
    }
    return scope.__SLU_WIDGET_INSTANCE || (scope.__SLU_WIDGET_INSTANCE = new _Widget(scope.__SLU_WIDGET));
  }
  /** The current running widget */
  static get self() {
    return _Widget.getCurrent();
  }
  /** widget id */
  id;
  /** widget definition */
  def;
  /** decoded widget instance information */
  decoded;
  runtimeState = {
    initialized: false,
    ready: false
  };
  constructor(widget) {
    super();
    this.def = widget;
    const [id, query] = getDecodedWebviewLabel();
    const params = new URLSearchParams(query);
    const paramsObj = Object.freeze(Object.fromEntries(params));
    this.id = id;
    this.decoded = Object.freeze({
      label: `${id}${query ? `?${query}` : ""}`,
      monitorId: paramsObj.monitorId || null,
      instanceId: paramsObj.instanceId || null,
      params: Object.freeze(Object.fromEntries(params))
    });
  }
  /** Returns if the widget is ready */
  get isReady() {
    return this.runtimeState.ready;
  }
  /** Returns the default config of the widget, declared on the widget definition */
  getDefaultConfig() {
    const config = { enabled: true };
    for (const definition of this.def.settings) {
      Object.assign(config, getDefinitionDefaultValues(definition));
    }
    return config;
  }
  /** Will apply the recommended settings for a desktop widget */
  applyDesktopPreset() {
  }
  /** Will apply the recommended settings for an overlay widget */
  applyOverlayPreset() {
  }
  /** Will apply the recommended settings for a popup widget */
  applyPopupPreset(toggleOnTrigger) {
    const hoverDismissal = new HoverDismissal(() => this.rect, () => this.hide(), {
      subscribe: (onMove) => subscribe(SeelenEvent.GlobalMouseMove, ({ payload: [x, y] }) => onMove(x, y)),
      position: cursorPosition
    });
    let focusable = true;
    let triggerToken = 0;
    this.onVisibilityChange((visible) => {
      if (!visible)
        hoverDismissal.stop();
    });
    this.preReadyTasks.push(getCurrentWebview().listen(SeelenEvent.WidgetDismissed, () => {
      triggerToken++;
      hoverDismissal.stop();
      if (this.visible) {
        this.hide().catch(console.error);
      }
    }).then(() => {
    }));
    this.onTrigger(async ({ desiredPosition, alignX, alignY, source, anchorRect }) => {
      const token = ++triggerToken;
      let visToken = this.visibilityToken;
      const isCancelled = () => token !== triggerToken || visToken !== this.visibilityToken;
      const hover = source === TriggerSource.Hover;
      if (toggleOnTrigger && !hover && this.visible) {
        await this.hide();
        return;
      }
      if (desiredPosition) {
        await this.adjustAndSetPosition(desiredPosition.x, desiredPosition.y, alignX, alignY);
        if (isCancelled())
          return;
      }
      if (focusable === hover) {
        focusable = !hover;
        await this.window.setFocusable(focusable);
        if (isCancelled())
          return;
      }
      const showPromise = this.show();
      visToken = this.visibilityToken;
      await showPromise;
      if (isCancelled())
        return;
      if (hover) {
        hoverDismissal.start(anchorRect ?? null);
      } else {
        hoverDismissal.stop();
        await this.focus();
        if (isCancelled())
          return;
      }
      if (this.autoSize.enabled) {
        await this.executeAutoSize();
      }
    });
  }
  hideOnFocusLoss() {
    let wasFocused = false;
    const hideDelayed = debounce(() => {
      this.hide();
    }, 100);
    subscribe(SeelenEvent.GlobalFocusChanged, ({ payload: focused }) => {
      if (focused.id !== this.windowId && focused.ownerId !== this.windowId) {
        if (wasFocused) {
          hideDelayed();
        }
        wasFocused = false;
        return;
      }
      wasFocused = true;
      hideDelayed.cancel();
    });
  }
  /**
   * Will restore the saved position and size of the widget on start,
   * after that will store the position and size of the widget on change.
   */
  async persistPositionAndSize() {
    const storage = globalThis.window.localStorage;
    const [x, y, width, height] = [`x`, `y`, `width`, `height`].map((k) => storage.getItem(`${k}`));
    if (x && y) {
      const frame = await OPTIMISTIC_FRAME.runExclusive((ref) => ({
        x: Number(x),
        y: Number(y),
        width: this.autoSize.enabled ? ref.width : Number(width),
        height: this.autoSize.enabled ? ref.height : Number(height)
      }));
      const safeFrame = fitIntoMonitor(frame);
      await this.setPosition({
        left: safeFrame.x,
        top: safeFrame.y,
        right: safeFrame.x + safeFrame.width,
        bottom: safeFrame.y + safeFrame.height
      });
    }
    this.onMoved(debounce((e) => {
      const { x: x2, y: y2 } = e.payload;
      storage.setItem(`x`, x2.toString());
      storage.setItem(`y`, y2.toString());
      console.info(`Widget position saved: ${x2} ${y2}`);
    }, 500));
    if (!this.autoSize.enabled) {
      this.onResized(debounce((e) => {
        const { width: width2, height: height2 } = e.payload;
        storage.setItem(`width`, width2.toString());
        storage.setItem(`height`, height2.toString());
        console.info(`Widget size saved: ${width2} ${height2}`);
      }, 500));
    }
  }
  /**
   * Makes the webview render 1 CSS px = 1 physical px on every monitor.
   *
   * Done natively by pinning the WebView2 rasterization scale to 1.0 and disabling its
   * own monitor DPI tracking. A zoom-based compensation from here (`zoom = 1 / dpr`) is
   * unreliable on multi-monitor/mixed-DPI setups: WebView2 updates its rasterization scale
   * asynchronously after a monitor change and `devicePixelRatio` lags behind `setZoom`,
   * so the correction gets computed from stale readings and overshoots.
   */
  async normalizeDevicePixelRatio() {
    await invoke2(SeelenCommand.NormalizeSelfDevicePixelRatio);
  }
  /**
   * Will initialize the widget based on the preset and mark it as `pending`, this function won't show the widget.
   * This should be called before any other action on the widget. After this you should call
   * `ready` to mark the widget as ready and show it.
   */
  async init(options = {}) {
    if (this.runtimeState.initialized) {
      console.warn(`Widget already initialized`);
      return;
    }
    this.runtimeState.initialized = true;
    await this.prepare();
    this._destroyOnHide = options.closeOnHide ?? this.def.lazy;
    if (options.normalizeDevicePixelRatio) {
      await this.normalizeDevicePixelRatio();
    }
    await initMonitorsState();
    await OPTIMISTIC_FRAME.runExclusive((state) => {
      state.init(this);
    });
    if (options.autoSizeByContent) {
      this.setupAutoSizer(options.autoSizeByContent, options.autoSizeFitOnScreen ?? true);
    }
    if (options.saveAndRestoreLastRect ?? this.def.preset === WidgetPreset.Desktop) {
      await this.persistPositionAndSize();
    }
    if (options.hideOnFocusLoss ?? this.def.preset === WidgetPreset.Popup) {
      this.hideOnFocusLoss();
    }
    switch (this.def.preset) {
      case WidgetPreset.None:
        break;
      case WidgetPreset.Desktop:
        this.applyDesktopPreset();
        break;
      case WidgetPreset.Overlay:
        this.applyOverlayPreset();
        break;
      case WidgetPreset.Popup:
        this.applyPopupPreset(options.toggleOnTrigger ?? true);
        break;
    }
    if (options.useThemes ?? true) {
      await startThemingTool();
    }
    if (options.disableCssAnimations ?? true) {
      await disableAnimationsOnPerformanceMode();
    } else {
      console.trace("Animations won't be disabled because widget configuration");
    }
  }
  /** Tasks to be executed before the widget be marked as ready */
  preReadyTasks = [];
  /**
   * Will mark the widget as `ready` and pool pending triggers.
   *
   * If the widget is not lazy this will inmediately show the widget.
   * Lazy widget should be shown on trigger action.
   */
  async ready(options = {}) {
    if (!this.runtimeState.initialized) {
      throw new Error(`Widget was not initialized before ready`);
    }
    if (this.runtimeState.ready) {
      console.warn(`Widget is already ready`);
      return;
    }
    this.runtimeState.ready = true;
    const { show = !this.def.lazy } = options;
    const alreadyVisible = await this.window.isVisible();
    this._visible = alreadyVisible;
    globalThis.document.documentElement.toggleAttribute("data-widget-hidden", !alreadyVisible);
    globalThis.getComputedStyle(globalThis.document.documentElement).opacity;
    if (this.autoSize.enabled) {
      await this.executeAutoSize();
    }
    for (const task of this.preReadyTasks) {
      await task;
    }
    globalThis.document.documentElement.dataset.widgetReady = "";
    await this.waitTriggerListener();
    await invoke2(SeelenCommand.SetCurrentWidgetStatus, { status: WidgetStatus.Ready });
    if (show && !alreadyVisible) {
      await this.show();
    }
  }
  _attach = { enabled: false };
  /**
   * If for some reason the widget position is changed (like caused by system on system bars addition)
   * this will reposition the widget to the last declared rectangle.
   *
   * Caution: call this only if you are sure not other parts move/resize the widget or will cause flickering.
   */
  attachPosition() {
    if (this._attach.enabled || this.autoSize.enabled) {
      return;
    }
    this._attach.enabled = true;
    this._attach.unsub = this.onRectChange((actual) => {
      if (!this._attach.rect)
        return;
      const old = this._attach.rect;
      if (old.left !== actual.left || old.top !== actual.top || old.right !== actual.right || old.bottom !== actual.bottom) {
        this.setPosition(old);
      }
    });
  }
  unattachPosition() {
    this._attach.enabled = false;
    this._attach.unsub?.();
    this._attach.unsub = void 0;
  }
  /**
   * This will adjust the position of the widget based on the current placement and alignX/alignY arguments.
   * This makes the widget fit into the monitor where it was placed, avoiding monitor overflow.
   */
  async adjustAndSetPosition(x, y, alignX, alignY) {
    await OPTIMISTIC_FRAME.runExclusive(async (ref) => {
      const adjusted = adjustPositionByPlacement({
        frame: {
          x,
          y,
          width: ref.width,
          height: ref.height
        },
        originX: alignX,
        originY: alignY
      });
      const newRect = {
        left: adjusted.x,
        top: adjusted.y,
        right: adjusted.x + adjusted.width,
        bottom: adjusted.y + adjusted.height
      };
      if (this._attach.enabled) {
        this._attach.rect = { ...newRect };
      }
      await _Widget.self.__unsafe_setSelfPosition(newRect, ref);
    });
  }
  async setPosition(rect) {
    if (this._attach.enabled) {
      this._attach.rect = { ...rect };
    }
    await OPTIMISTIC_FRAME.runExclusive(async (frame) => {
      await this.__unsafe_setSelfPosition(rect, frame);
    });
  }
  /**
   * Will force foreground the widget.\
   * No need to focus the webview itself, wry moves the focus into it on the window `WM_SETFOCUS`.
   */
  async focus() {
    await invoke2(SeelenCommand.RequestFocus).catch(() => {
    });
  }
};
function getDecodedWebviewLabel() {
  const encondedLabel = getCurrentWebview().label;
  const decodedLabel = new TextDecoder().decode(decodeBase64Url(encondedLabel));
  const [id, query] = decodedLabel.split("?");
  if (!id) {
    throw new Error("Missing widget id on webview label");
  }
  return [id, query];
}
function getDefinitionDefaultValues(definition) {
  const config = {};
  if ("group" in definition) {
    for (const item of definition.group.items) {
      Object.assign(config, getDefinitionDefaultValues(item));
    }
  } else {
    const item = definition;
    if ("key" in item && "defaultValue" in item) {
      config[item.key] = item.defaultValue;
    }
  }
  return config;
}
function decodeBase64Url(input) {
  const binary = atob(input.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

// node_modules/@seelen-ui/lib/dist/esm/src/state/settings/mod.js
var Settings = class {
  inner;
  constructor(inner) {
    this.inner = inner;
    Object.assign(this, this.inner);
  }
  static default() {
    return newFromInvoke(this, SeelenCommand.StateGetDefaultSettings);
  }
  static getAsync() {
    return newFromInvoke(this, SeelenCommand.StateGetSettings);
  }
  static onChange(cb) {
    return newOnEvent(cb, this, SeelenEvent.StateSettingsChanged);
  }
  static loadCustom(path) {
    return newFromInvoke(this, SeelenCommand.StateGetSettings, { path });
  }
  /**
   * Returns the settings for the current widget, taking in care of the replicas
   * the returned object will be a merge of:
   * - the default settings set on the widget definition
   * - the stored user settings
   * - the instance patch settings (if apply)
   * - the monitor patch settings (if apply)
   */
  getCurrentWidgetConfig() {
    const currentWidget = Widget.getCurrent();
    const widgetId = currentWidget.id;
    const { monitorId, instanceId } = currentWidget.decoded;
    const root = this.inner.byWidget[widgetId];
    const instance = instanceId ? root?.$instances?.[instanceId] : void 0;
    const monitor = monitorId ? this.inner.monitorsV3[monitorId]?.byWidget[widgetId] : void 0;
    return {
      ...currentWidget.getDefaultConfig(),
      ...root || {},
      ...instance || {},
      ...monitor || {}
    };
  }
  /** Will store the settings on disk */
  save() {
    return invoke2(SeelenCommand.StateWriteSettings, { settings: this.inner });
  }
};

// screens/place-seelen.js
var primary = (all) => all.find((m) => m.is_primary ?? m.isPrimary) ?? all[0];
var poke = (name) => invoke2(SeelenCommand.TriggerWidget, { payload: { id: `@ondah/${name}` } }).catch(console.error);
var turn = Promise.resolve();
async function alongTheBottom(start) {
  const TALL = 520;
  const widget = Widget.self;
  await widget.init({ saveAndRestoreLastRect: false });
  await widget.window.setFocusable(false).catch(console.error);
  let monitors2 = await invoke2(SeelenCommand.SystemGetMonitors), on = primary(monitors2), rect, through = null, windows = [], items = null, menuFor = null, sent = 0;
  const pass = async (yes) => {
    if (yes !== through) {
      through = yes;
      await widget.window.setIgnoreCursorEvents(yes).catch(console.error);
    }
  };
  async function put() {
    const r = on.rect, scale = on.scaleFactor ?? on.scale_factor ?? 1;
    rect = { left: r.left, right: r.right, bottom: r.bottom, top: Math.max(r.top, r.bottom - Math.round(TALL * scale)) };
    await widget.setPosition(rect);
  }
  const say = (cmd, args) => invoke2(cmd, args).catch((e) => {
    console.error(e);
    return null;
  });
  const done = (cmd, args) => invoke2(cmd, args).then(() => true, (e) => {
    console.warn(e);
    return false;
  });
  let output = null;
  const place = {
    toWindow: (id, wasFocused) => say(SeelenCommand.WegToggleWindowState, { id, wasFocused }),
    close: (id) => say(SeelenCommand.WegCloseApp, { id }),
    pictures: () => say(SeelenCommand.GetUserAppWindowsPreviews),
    live: (session, targets) => invoke2(SeelenCommand.UpdateWindowPreviews, { session, targets, opacity: 255 }).then((r) => r.live, () => null),
    dark: (session) => invoke2(SeelenCommand.ClearWindowPreviews, { session }).catch(() => {
    }),
    run: ({ item }) => say(SeelenCommand.Run, item.relaunch ? { program: item.relaunch.command, args: item.relaunch.args, workingDir: item.relaunch.workingDir, elevated: false } : { program: item.umid ? `shell:AppsFolder\\${item.umid}` : item.path, args: null, workingDir: null, elevated: false }),
    home: () => say(SeelenCommand.ShowDesktop),
    settings: () => {
      say(SeelenCommand.ShowDesktop);
      say(SeelenCommand.TriggerWidget, { payload: { id: "@ondah/home", customArgs: { view: "settings" } } });
    },
    find: () => poke("find"),
    note: () => poke("notes"),
    sleep: () => say(SeelenCommand.Suspend),
    popup(id) {
      const gap = Math.round(12 * (on.scaleFactor ?? on.scale_factor ?? 1));
      return say(SeelenCommand.TriggerWidget, { payload: { id, monitorId: null, desiredPosition: { x: on.rect.right - gap, y: on.rect.bottom - gap }, alignX: "End", alignY: "End" } });
    },
    media: (what, id) => say({ back: SeelenCommand.MediaPrev, toggle: SeelenCommand.MediaTogglePlayPause, next: SeelenCommand.MediaNext }[what], { id }),
    quiet: (yes) => say(SeelenCommand.SetNotificationsMode, { mode: yes ? "PriorityOnly" : "All" }),
    start: (program) => say(SeelenCommand.Run, { program, args: null, workingDir: null, elevated: false }),
    /** Windows' own list of what can be taken out, for anything that isn't a drive. */
    hardware: () => say(SeelenCommand.Run, { program: "rundll32.exe", args: "shell32.dll,Control_RunDLL hotplug.dll", workingDir: null, elevated: false }),
    drives: async () => (await ask("GET", "/devices")).drives,
    eject: async (id) => (await ask("POST", "/devices", { eject: id })).how,
    update: (what) => what === "look" ? ask("GET", "/update") : ask("POST", "/update", { do: what }, 18e4),
    unpair: (id) => say(SeelenCommand.DisconnectBluetoothDevice, { id }),
    radio: (kind, enabled) => say(SeelenCommand.SetRadioState, { kind, enabled }),
    hotspot: (enabled) => say(SeelenCommand.SetNetworkHotspotState, { enabled }),
    async useDevice(id) {
      for (const role of ["multimedia", "console"]) await say(SeelenCommand.MediaSetDefaultDevice, { id, role });
    },
    muteDevice: (deviceId) => say(SeelenCommand.MediaToggleMute, { deviceId, sessionId: null }),
    pages: () => ask("GET", "/pages"),
    speed: (body) => body ? ask("POST", "/speed", body, 4e4) : ask("GET", "/speed"),
    /** Opens the app at that message. Windows then takes the message away. */
    openNote: (n) => done(SeelenCommand.ActivateNotification, { id: n.id, umid: n.appUmid, args: n.content["@launch"] ?? "", activationType: n.content["@activationType"], inputData: {} }),
    async clearNotes(ids) {
      const all = await Promise.all(ids.map((id) => done(SeelenCommand.NotificationsClose, { id })));
      return all.every(Boolean);
    },
    mute: () => output && say(SeelenCommand.MediaToggleMute, { deviceId: output.id, sessionId: null }),
    // A slider sends many values. The laptop gets at most ten a second, and always the last one.
    volume: slowly((level) => output && say(SeelenCommand.SetVolumeLevel, { deviceId: output.id, sessionId: null, level })),
    brightness: slowly((value) => say(SeelenCommand.SetMonitorBrightness, { id: on.id, brightness: value })),
    async typing(yes) {
      await widget.window.setFocusable(yes).catch(console.error);
      if (yes) await widget.focus();
    },
    /** Seelen's own right-click menu, with our choices in it. */
    menu(app) {
      menuFor = app;
      const n = app.windows.length, item = (key, label, icon, danger) => ({ type: "Item", key, label, icon, danger, callbackEvent: "ondah::dock" });
      say(SeelenCommand.TriggerContextMenu, { forwardTo: null, menu: { identifier: crypto.randomUUID(), alignX: "Center", alignY: "End", items: [
        item("run", n ? `Open ${app.name} again` : `Open ${app.name}`, "IoOpenOutline"),
        ...app.item.preventPinning ? [] : [app.item.pinned ? item("drop", "Take out of the dock", "RiUnpinLine") : item("keep", "Keep in the dock", "RiPushpinLine")],
        ...n ? [{ type: "Separator" }, item("close", n > 1 ? `Close all ${n} windows` : "Close", "BiWindowClose"), ...speed().alone.some((a) => a.path === pathOf(app)) ? [] : [item("quit", "Quit, nothing left running", "MdOutlineDangerous", true)]] : [],
        ...pathOf(app) ? [speed().alone.some((a) => a.path === pathOf(app)) ? item("touch", "Stop leaving it alone", "RiLockUnlockLine") : item("alone", "Leave alone: never slow or quit it", "RiLockLine")] : []
      ] } });
    }
  };
  const screen = start(place);
  const speed = () => screen.speed();
  async function quit(app) {
    const path = pathOf(app), still = () => windows.filter((w) => app.windows.some((x) => x.id === w.id));
    for (const w of app.windows) place.close(w.id);
    for (let i = 0; i < 40 && still().length; i++) await new Promise((r) => setTimeout(r, 250));
    if (still().length) return place.toWindow(still()[0].id, false);
    await new Promise((r) => setTimeout(r, 1500));
    if (path && !windows.some((w) => w.process?.path?.toLowerCase() === path)) await place.speed({ do: "end", path }).catch((e) => console.warn(e.message));
  }
  await widget.webview.listen("ondah::dock", async ({ payload: { key } }) => {
    const app = menuFor;
    if (!app) return;
    if (key === "run") return place.run(app);
    if (key === "close") return void app.windows.forEach((w) => place.close(w.id));
    if (key === "alone" || key === "touch") return screen.leaveAlone(app, key === "alone");
    if (key === "quit") return void quit(app);
    const next = keep(await invoke2(SeelenCommand.StateGetWegItems), app, key === "keep", crypto.randomUUID());
    try {
      await invoke2(SeelenCommand.StateWriteWegItems, { items: next });
    } catch (e) {
      return console.error(e);
    }
    items = next;
    screen.set({ items });
    const cut2 = (n) => ({ id: `hardcoded-separator-${n}`, type: "Separator" });
    await emit("hidden::sync-dock-items", { source: "ondah", state: { isReorderDisabled: next.isReorderDisabled, items: [...next.left, cut2(1), ...next.center, cut2(2), ...next.right] } }).catch(console.error);
  });
  const isFull = () => {
    const top = windows.filter((w) => w.monitor === on.id && !w.isIconic).sort((a, b) => b.lastForegroundAt - a.lastForegroundAt)[0];
    return Boolean(top?.isFullscreen);
  };
  const own = () => {
    const m = monitors2.find((x) => x.id === on.id);
    return m?.brightness ?? null;
  };
  const adapters = (all) => {
    const it = all.find((a) => a.isDefault);
    return { cable: Boolean(it) && it.type !== "IEEE80211" && it.status !== "Down" && it.isPhysical !== false };
  };
  const radios = (all) => ({ wifi: all.find((r) => r.kind === "WiFi")?.isEnabled ?? null, radio: all.find((r) => r.kind === "Bluetooth")?.isEnabled ?? null, rest: { radios: all } });
  const sound = ([ins, outs]) => {
    output = outs.find((o) => o.isDefaultMultimedia) ?? null;
    return { output, rest: { ins, outs } };
  };
  const study = (desk2) => {
    const m = desk2.monitors[on.id], here = m?.workspaces.flat().find((w) => w.id === (m.active_workspace ?? m.activeWorkspace));
    return { only: here?.name === "Study" ? new Set(here.windows) : null };
  };
  const opened = (all) => {
    windows = all;
    return { windows, full: isFull() };
  };
  let desk = null;
  const parts = [
    [SeelenCommand.GetUserAppWindows, SeelenEvent.UserAppWindowsChanged, opened],
    [SeelenCommand.StateGetVirtualDesktops, SeelenEvent.VirtualDesktopsChanged, (d) => {
      desk = d;
      return study(d);
    }],
    [SeelenCommand.StateGetWegItems, SeelenEvent.WegItemsChanged, (i) => {
      items = i;
      return { items };
    }],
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
    [SeelenCommand.GetNotifications, SeelenEvent.Notifications, (notes) => ({ notes })]
  ];
  for (const [ask2, changed, read2] of parts) {
    let newer = false;
    const take = (value) => {
      try {
        screen.set(read2(value));
      } catch (e) {
        console.error(changed, e);
      }
    };
    subscribe(changed, ({ payload }) => {
      newer = true;
      take(payload);
    }).catch(console.error);
    invoke2(ask2).then((v) => {
      if (!newer) take(v);
    }).catch((e) => console.error(ask2, e));
  }
  screen.set({ brightness: own() });
  await put();
  await pass(true);
  await widget.ready();
  subscribe(SeelenEvent.SystemMonitorsChanged, async ({ payload }) => {
    monitors2 = payload;
    on = monitors2.find((m) => m.id === on.id) ?? primary(monitors2);
    screen.set({ brightness: own(), full: isFull() });
    await put();
  }).catch(console.error);
  async function mouse([x, y]) {
    const n = ++sent;
    const { left, right, top, bottom } = on.rect;
    if (x < left || x >= right || y < top || y >= bottom) {
      const next = monitors2.find(({ rect: r }) => x >= r.left && x < r.right && y >= r.top && y < r.bottom);
      if (next && next.id !== on.id) {
        on = next;
        screen.set({ brightness: own(), full: isFull(), ...desk ? study(desk) : {} });
        await put();
        if (n !== sent) return;
      }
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
    if (!timer) timer = setTimeout(() => {
      timer = 0;
      last = Date.now();
      act(next);
    }, Math.max(0, gap - (Date.now() - last)));
  };
}

// screens/edge-main.js
alongTheBottom((place) => edge(document.getElementById("ondah"), place));
