// The rest of what the corner of Windows does: what is plugged in, where sound goes, and the switches.
import { h, kept } from "./tools.js";

/** What Windows only offers on its own pages. */
const PAGES = [["Night light", "ms-settings:nightlight"], ["Battery saver", "ms-settings:batterysaver"], ["Second screen", "DisplaySwitch.exe"], ["Cast", "ms-settings-connectabledevices:devicediscovery"],
  ["Screenshot", "ms-screenclip:"], ["Live captions", "LiveCaptions.exe"], ["Nearby sharing", "ms-settings:crossdevice"], ["VPN", "ms-settings:network-vpn"], ["Accessibility", "ms-settings:easeofaccess"],
  ["Task Manager", "taskmgr.exe"], ["All settings", "ms-settings:"]];
const FLY = ["WiFi", "Bluetooth", "MobileBroadband"];

export function more(place, { back, leave, popup, speed }) {
  let s = { drives: [], blue: [], outs: [], ins: [], radios: [], spot: null, up: null }, busy = "", said = {}, shown = "";
  const root = h("div", { class: "mail more", hidden: true });
  const chosen = (all) => all.find((d) => d.isDefaultMultimedia);
  const airplane = () => { const all = s.radios.filter((r) => FLY.includes(r.kind)); return all.length > 0 && all.every((r) => !r.isEnabled); };

  async function eject(d) {
    if (busy) return;
    busy = d.id; said = {}; draw(); api.changed();
    const how = await place.eject(d.id).catch(() => "");
    busy = "";
    if (how === "out" || how === "gone") s = { ...s, drives: s.drives.filter((x) => x.id !== d.id) };
    said = how === "out" ? { ok: true, words: `You can unplug ${d.name} now.` } : how === "gone" ? { ok: true, words: `${d.name} is already out.` }
      : { id: d.id, words: how === "used" ? `Something still uses ${d.name}. Close its files and try again.` : `${d.name} couldn't be ejected. Try "Other devices".` };
    draw(); api.changed();
  }
  function fly() {
    // Turning it off again brings back only what was on before.
    if (airplane()) { const was = kept.get("radios", FLY); for (const r of s.radios) if (FLY.includes(r.kind) && was.includes(r.kind)) place.radio(r.kind, true); return; }
    kept.set("radios", s.radios.filter((r) => r.isEnabled).map((r) => r.kind));
    for (const r of s.radios) if (FLY.includes(r.kind) && r.isEnabled) place.radio(r.kind, false);
  }
  /** Ondah itself. */
  let telling = "", working = "";
  async function update(what) {
    if (working) return;
    working = what; telling = ""; draw();
    try { s = { ...s, up: await place.update(what) }; if (what === "check" && !s.up.ready) telling = "This is the newest version."; if (what === "put") return follow(); }
    catch (e) { telling = e.message; }
    working = ""; draw();
  }
  /** Seelen closes in the middle of it, so this only matters when that didn't happen. */
  function follow() {
    const wait = setInterval(async () => { const up = await place.update("look").catch(() => null); if (up && !up.busy) { clearInterval(wait); working = ""; s = { ...s, up }; draw(); } }, 3000);
  }
  function ondah() {
    const { up } = s;
    if (!up?.here) return [];
    const failed = up.last && !up.last.ok && !telling && up.last.words;
    return [h("h2", {}, "Ondah"), (telling || failed) && h("p", { class: telling === "This is the newest version." ? "good" : "bad", role: "status" }, telling || `The last update didn't go on. ${failed}`),
      working === "put" ? h("p", { class: "good", role: "status" }, "Updating. The screen goes plain for a moment, then the new Ondah comes up by itself.")
        : h("div", { class: "thing" }, h("span", {}, h("b", {}, up.ready ? `Version ${up.ready.version} is ready` : `Version ${up.here}`), h("small", {}, up.ready ? `You have ${up.here}` : up.last?.ok && up.last.version === up.here ? "Updated" : "")),
          up.ready ? h("button", { class: "go", onclick: () => update("put") }, "Update") : h("button", { disabled: Boolean(working), onclick: () => update("check") }, working ? "Looking" : "Check for updates")),
      up.ready?.words && working !== "put" && h("ul", { class: "news" }, up.ready.words.split("\n").map((l) => l.replace(/^[-*]\s*/, "").replace(/\*\*/g, "").trim()).filter(Boolean).slice(0, 8).map((l) => h("li", {}, l))),
      h("button", { class: "other", onclick: () => { leave(); place.start(up.page); } }, "What changed, on GitHub")];
  }
  const line = (name, about, ...does) => h("li", { class: "thing" }, h("span", {}, h("b", {}, name), about && h("small", {}, about)), ...does);
  const pick = (all, title) => all.length > 1 && [h("h2", {}, title), h("ul", { class: "picks" }, all.map((d) => h("li", {}, h("button", { "aria-pressed": String(d === chosen(all)), onclick: () => place.useDevice(d.id) }, d.name))))];
  const toggle = (name, on, does) => h("button", { "aria-pressed": String(on), onclick: does }, name);

  function draw(force = true) {
    const look = JSON.stringify([s.drives, s.blue, [...s.outs, ...s.ins].map((d) => [d.id, d.name, d.isDefaultMultimedia, d.muted]), s.radios.map((r) => [r.kind, r.isEnabled]), s.spot?.state, busy, said, s.up, telling, working]);
    if (!force && look === shown) return;
    shown = look;
    const list = root.querySelector(".list"), top = list?.scrollTop ?? 0, at = root.contains(document.activeElement) ? [...root.querySelectorAll("button")].indexOf(document.activeElement) : -1, mic = chosen(s.ins);
    root.replaceChildren(h("header", {}, h("button", { onclick: back }, "Back")), h("div", { class: "list" },
      h("h2", {}, "Plugged in and connected"),
      said.words && h("p", { class: said.ok ? "good" : "bad", role: "status" }, said.words),
      h("ul", {}, s.drives.map((d) => line(d.name, d.about, h("button", { class: "go", disabled: busy === d.id, onclick: () => eject(d) }, busy === d.id ? "Ejecting" : "Eject"))),
        s.blue.map((d) => line(d.name, "Bluetooth", h("button", { onclick: () => place.unpair(d.id) }, "Disconnect"))),
        !s.drives.length && !s.blue.length && h("li", { class: "none" }, "No drives or Bluetooth devices.")),
      h("button", { class: "other", onclick: () => { leave(); place.hardware(); } }, "Other devices"),
      pick(s.outs, "Sound comes from"), pick(s.ins, "Microphone"),
      h("h2", {}, "Switches"),
      h("div", { class: "grid" }, s.radios.length > 0 && toggle("Airplane mode", airplane(), fly), s.spot && toggle("Mobile hotspot", s.spot.state === "On", () => place.hotspot(s.spot.state !== "On")),
        mic && toggle("Microphone off", mic.muted, () => place.muteDevice(mic.id)), h("button", { onclick: () => { leave(); place.settings(); } }, "Ondah settings"), h("button", { onclick: speed }, "App speed"), h("button", { onclick: () => popup("@seelen/media-popup") }, "App volumes"), h("button", { onclick: () => popup("@seelen/keyboard-selector") }, "Keyboard language")),
      h("h2", {}, "Opens in Windows"),
      h("div", { class: "grid" }, PAGES.map(([name, at]) => h("button", { onclick: () => { leave(); place.start(at); } }, name))),
      ondah()));
    root.querySelector(".list").scrollTop = top;
    if (at >= 0) root.querySelectorAll("button")[Math.min(at, root.querySelectorAll("button").length - 1)]?.focus();
  }
  const api = {
    root, changed() {}, eject,
    get state() { return { drives: s.drives, busy, said }; },
    set(next) { s = { ...s, ...next }; draw(false); },
    /** What was said last time is old by now. */
    calm() { if (!busy) said = {}; draw(); },
    fresh() { if (!busy) said = {}; if (!working) telling = ""; draw(); place.update("look").then((up) => { s = { ...s, up }; draw(false); }, () => {}); },
  };
  draw();
  return api;
}
