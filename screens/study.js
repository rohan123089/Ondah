// The study clock beside the ink drop. Pointing at it brings its buttons.
import { ask, clockLeft, h } from "./tools.js";
import { leaveButton } from "./leave.js";

export function studyBar(root, place) {
  let s = { on: false }, at = Date.now(), view = "";
  const clock = h("b", { role: "timer" });
  const left = () => (s.paused ? s.left : s.left - (Date.now() - at));

  function draw() {
    const up = s.on && left() <= 0;
    const next = JSON.stringify([s.on, s.task, s.paused, s.problem, up]);
    if (next === view) return;
    view = next;
    root.replaceChildren(...(s.on ? [h("section", { class: `bar${s.paused ? " still" : ""}${up ? " over" : ""}`, "aria-label": "Studying" },
      h("span", { class: "task", title: s.problem || s.task }, s.task), clock,
      h("button", { onclick: () => place.openMemo() }, "Memo"),
      up ? h("button", { onclick: () => act("more") }, "10 more") : s.paused ? h("button", { onclick: () => act("resume") }, "Go on") : h("button", { onclick: () => act("pause") }, "Pause"),
      leaveButton(() => act("leave")),
      h("button", { class: "go", onclick: () => act("done") }, "Done"))] : []));
    place.fit();
  }
  const tick = () => { if (s.on) { clock.textContent = left() <= 0 ? "Time's up" : clockLeft(left()); draw(); } };
  async function set(next) {
    const before = s.on;
    s = next; at = Date.now();
    tick(); draw();
    // Quiet and the Study space come first, then the bar. On the way out the bar goes first.
    if (s.on) { await place.study(true); place.show(); } else { place.hide(); await place.study(false); }
    if (before !== s.on) place.poke("home");
  }
  async function act(what) { try { await set(await ask("POST", "/study", { do: what })); place.poke("home"); } catch { await load(); } }
  async function load() { try { await set(await ask("GET", "/study")); } catch { /* the timer goes on, and it asks again soon */ } }
  setInterval(tick, 500);
  setInterval(() => { if (s.on) load(); }, 10_000);
  // Slow, for a session that Home started without being able to say so.
  setInterval(() => { if (!s.on) load(); }, 60_000);
  load();
  return { load };
}
