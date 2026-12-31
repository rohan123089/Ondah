// Where you decide which apps may run quietly, and which are never touched.
import { h } from "./tools.js";
import { isBrowser, pathOf, working } from "./speed.js";

const TIMES = [[0, "Off"], [15, "15 min"], [30, "30 min"], [60, "1 hour"]];

export function speedView(place, { back, state, changed }) {
  const root = h("div", { class: "mail more", hidden: true });
  let wrong = "";
  async function put(want) { wrong = ""; try { changed(await place.speed({ do: "change", ...want })); } catch (e) { wrong = e.message; } draw(); }
  function alone(path, name, on) { const { alone: now } = state().speed; return put({ alone: on ? [...now.filter((a) => a.path !== path), { path, name }] : now.filter((a) => a.path !== path) }); }

  function draw() {
    const { speed: s, apps, players, ins } = state(), top = root.querySelector(".list")?.scrollTop ?? 0, at = root.contains(document.activeElement) ? [...root.querySelectorAll("button")].indexOf(document.activeElement) : -1;
    const open = apps.filter((a) => a.windows.length && pathOf(a)).map((a) => ({ path: pathOf(a), name: a.name, busy: working(a, { players, ins }) }));
    const rest = s.alone.filter((a) => !open.some((o) => o.path === a.path)), kept = new Set(s.alone.map((a) => a.path));
    const says = (a) => (kept.has(a.path) ? "Never slowed or quit" : isBrowser(a.path) ? "Slows its own tabs" : a.busy ? "In use now, so left alone" : s.slowed.includes(a.path) ? "Running quietly" : a.gone ? "Not open" : "");
    root.replaceChildren(h("header", {}, h("button", { onclick: back }, "Back")), h("div", { class: "list" },
      h("h2", {}, "Apps you aren't using"),
      h("p", { class: "note" }, "They keep running, but quietly, so the app in front stays quick. They speed up again when you return."),
      wrong && h("p", { class: "bad", role: "status" }, wrong),
      h("div", { class: "times", role: "group", "aria-label": "Slow an app down after" }, TIMES.map(([n, label]) => h("button", { "aria-pressed": String(s.after === n), onclick: () => put({ after: n }) }, label))),
      h("h2", {}, "Leave alone"),
      h("p", { class: "note" }, "Choose apps that must never be slowed or quit, such as a recorder or a backup. Apps that play or use the microphone are left alone by themselves."),
      h("ul", {}, [...open, ...rest.map((a) => ({ ...a, gone: true }))].sort((a, b) => a.name.localeCompare(b.name)).map((a) => h("li", { class: "thing" }, h("span", {}, h("b", {}, a.name), says(a) && h("small", {}, says(a))),
        h("button", { "aria-pressed": String(kept.has(a.path)), "aria-label": `Leave ${a.name} alone`, onclick: () => alone(a.path, a.name, !kept.has(a.path)) }, "Leave alone"))),
        !open.length && !rest.length && h("li", { class: "none" }, "Open an app and it shows here."))));
    root.querySelector(".list").scrollTop = top;
    if (at >= 0) root.querySelectorAll("button")[Math.min(at, root.querySelectorAll("button").length - 1)]?.focus();
  }
  return { root, draw, alone };
}
