// Find or open: windows that are open, apps, sites, notes and files, and a few things Ondah can do.
import { ask, h, kept, newId } from "./tools.js";
import { almost, boost, initials, learned, sum, usual } from "./find-smart.js";

const plain = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
/** How well a name fits: starts with it, has a word that starts with it, or has it somewhere. */
export function fits(name, q) {
  const n = plain(name);
  if (n.startsWith(q)) return 3;
  if (q.split(/\s+/).every((w) => n.split(/[^\p{L}\p{N}]+/u).some((x) => x.startsWith(w)))) return 2;
  return n.includes(q) ? 1 : initials(name, q) ? 1.5 : 0;
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch { const t = h("textarea", { value: text }); document.body.append(t); t.select(); const ok = document.execCommand("copy"); t.remove(); if (!ok) throw new Error(`It couldn't be copied. The answer is ${text}.`); }
}

export function finder(root, place) {
  let rows = [], at = 0, asked = 0, windows = [], apps = [], notes = [], sites = [], folderApps = [], tabs = [], pages = [], claude = false, studying = false, sure = null, tidy = false, todo = null, memory = kept.get("picked", {});
  const input = h("input", { placeholder: "Find or open", "aria-label": "Find or open", autocomplete: "off", spellcheck: "false", role: "combobox", "aria-controls": "found", "aria-expanded": "true" });
  const list = h("ul", { id: "found", role: "listbox" });
  const said = h("p", { class: "wrong", role: "status", hidden: true });
  root.replaceChildren(h("section", { class: "find" }, input, said, list));
  const say = (t) => { said.textContent = t; said.hidden = !t; };

  const isAi = (name) => /^T3 Code\b/i.test(name);
  const actions = () => [
    ...(studying ? [] : [{ name: "AI space", more: apps.some((a) => isAi(a.name)) ? "T3 Code, for longer work with Claude and others" : "Its own space. Install T3 Code to fill it", words: "ai space t3 code agents claude", go: () => place.ai(apps.find((a) => isAi(a.name)), windows.find((w) => isAi(w.appName) || isAi(w.title))) }]),
    ...(place.homeAt ? [{ name: "All apps", more: "Everything installed, A to Z", words: "all apps installed programs list start menu", go: () => place.homeAt("apps") }] : []),
    { name: "All windows", more: "Every space at once", words: "all windows overview spaces", go: () => place.poke("windows") },
    { name: "Show Home", more: "Puts every window away, or brings them back", words: "show home desktop", go: () => place.showHome() },
    { name: tidy ? "Stop tidying windows" : "Tidy windows", more: tidy ? "They stay where they are" : "Side by side, until you turn it off", words: "tidy windows arrange stop", go: () => place.tidy() },
    { name: "New sticky note", more: "Pinned to the top", words: "new sticky note pin", go: () => place.poke("notes") },
    { name: "Back to Windows", more: "Closes Seelen. The usual taskbar comes back", words: "back to windows quit exit seelen taskbar", sure: "Close Seelen and go back to the usual Windows?", go: () => place.quit() },
    { name: "Exam mode", more: "Closes everything Ondah added", words: "exam mode quit", sure: "Close Seelen, Focuser, Handy and Ondah?", stay: true, go: exam },
  ];
  async function exam() {
    let left = [];
    try { ({ left } = await ask("POST", "/exam", {})); } catch { /* the helper may already be gone */ }
    if (!left.length) return place.quit();
    sure = null; input.hidden = true;
    say(`Still running: ${left.join(", ")}. Close ${left.length > 1 ? "them" : "it"} from the icons at the bottom right once Seelen is gone, then restart.`);
    list.replaceChildren(h("li", {}, h("button", { class: "go", onclick: () => place.quit() }, "Close Seelen")));
    place.fit();
  }

  // Assistants wait until you are done studying.
  const calm = (all, name) => (studying ? all.filter((x) => !isAi(name(x))) : all);
  function build() {
    const q = plain(input.value.trim());
    const best = (all, name, most, make) => all.map((x) => { const s = fits(name(x), q), r = s && make(x); return [s && s + boost(memory, `${r.kind}|${r.name}`, q) / 30, r]; }).filter(([s]) => s).sort((a, b) => b[0] - a[0]).slice(0, most).map(([, r]) => r);
    const win = (w) => ({ kind: "Open now", name: w.title || w.appName, more: w.appName === w.title ? "" : w.appName, go: () => place.toWindow(w.id) });
    if (!q) return calm(windows, (w) => `${w.appName}`).slice(0, 7).map(win);
    const tab = (t) => ({ kind: "Tabs", name: t.title || t.host, more: t.host, go: () => toTab(t) });
    const app = (a) => ({ kind: "Apps", name: a.name, go: () => place.toApp(a) });
    const site = (s) => ({ kind: "Sites", name: s.name, more: new URL(s.url).host.replace(/^www\./, ""), go: () => place.toSite(s.url) });
    const page = (p) => ({ kind: "Pages", name: p.name, more: p.group, go: () => ask("POST", "/pages", { open: p.url }) });
    const own = (a) => ({ kind: "Your apps", name: a.name, more: a.rel, go: () => ask("POST", "/apps", { start: a.rel }) });
    const note = (n) => ({ kind: "Notes and files", name: n.name, more: n.line || n.folder, go: () => ask("POST", "/open", { rel: n.rel }) });
    const act = (a) => ({ kind: "Ondah", ...a });
    const total = sum(input.value);
    let found = [
      ...best(calm(windows, (w) => w.appName), (w) => `${w.title} ${w.appName}`, 4, win),
      ...best(tabs, (t) => `${t.title} ${t.host}`, 4, tab),
      ...best(calm(apps, (a) => a.name), (a) => a.name, 4, app),
      ...best(pages, (p) => `${p.name} ${p.group}`, 4, page),
      ...best(sites.filter((s) => (!studying || s.study) && !pages.some((p) => p.url === s.url)), (s) => s.name, 3, site),
      ...best(folderApps.filter((a) => !a.inKula), (a) => `${a.name} ${a.rel.split("/").at(-1)}`, 3, own),
      ...notes.slice(0, 5).map(note),
      ...(q.length > 1 ? best(actions(), (a) => `${a.name} ${a.words}`, 3, act) : []),
    ];
    for (const r of found) r.key = `${r.kind}|${r.name}`;
    found = usual(found, memory, q);
    // Nothing fits: allow for a slip of the finger.
    if (!found.length && q.length > 3) found = [...windows.map((w) => [`${w.title} ${w.appName}`, win(w)]), ...apps.map((a) => [a.name, app(a)]), ...sites.map((s) => [s.name, site(s)]), ...folderApps.filter((a) => !a.inKula).map((a) => [a.name, own(a)]), ...actions().map((a) => [a.name, act(a)])]
      .filter(([n, r]) => almost(n, q) && !(studying && (isAi(n) || (r.kind === "Sites" && !sites.find((s) => s.name === r.name)?.study)))).slice(0, 4).map(([, r]) => ({ ...r, key: `${r.kind}|${r.name}` }));
    return [
      ...(total !== null ? [{ kind: "Sum", name: total, more: "Press Enter to copy", go: () => copy(total) }] : []),
      ...found,
      ...(todo?.for === input.value.trim() ? [{ kind: "To-do", name: todo.title, more: `Add it to your to-dos${todo.when ? `, ${todo.when}` : ""}`, go: () => ask("POST", "/memo", { id: newId(), parts: [{ text: todo.text, place: "To-do" }] }) }] : []),
      { kind: "Memo", name: input.value.trim(), more: "Save as a memo", go: () => place.memo(input.value.trim()) },
      ...(claude && q.length > 1 ? [{ kind: "Claude", name: input.value.trim(), more: "Give to Claude", go: () => ask("POST", "/memo", { id: newId(), parts: [{ text: input.value.trim(), place: "Claude" }] }) }] : []),
    ];
  }

  function draw() {
    rows = build();
    at = Math.min(at, Math.max(rows.length - 1, 0));
    let kind = "";
    list.replaceChildren(...rows.flatMap((r, i) => {
      const head = r.kind === kind ? [] : [h("li", { class: "kind", role: "presentation" }, r.kind)];
      kind = r.kind;
      return [...head, h("li", { id: `row-${i}`, role: "option", "aria-selected": String(i === at), onpointermove: () => pick(i), onclick: () => go(r) }, h("span", {}, r.name), r.more && h("small", {}, r.more))];
    }));
    input.setAttribute("aria-activedescendant", rows.length ? `row-${at}` : "");
    place.fit();
  }
  function pick(i, show) {
    if (!rows.length) return;
    at = (i + rows.length) % rows.length;
    for (const el of list.querySelectorAll("[role=option]")) el.setAttribute("aria-selected", String(el.id === `row-${at}`));
    input.setAttribute("aria-activedescendant", `row-${at}`);
    if (show) list.querySelector(`#row-${at}`).scrollIntoView({ block: "nearest" });
  }

  /** Chrome picks the tab, and then its window comes to the front. */
  async function toTab(t) {
    await ask("POST", "/tabs", { go: t.id });
    for (let i = 0; i < 10; i++) {
      const w = (await place.open()).windows.find((x) => /chrome|edge|brave/i.test(x.appName) && x.title.startsWith(t.title));
      if (w) return place.toWindow(w.id);
      await new Promise((ok) => setTimeout(ok, 100));
    }
  }

  async function go(r) {
    if (r.sure && sure !== r.name) {
      sure = r.name; say("");
      list.replaceChildren(h("li", { class: "ask" }, h("p", {}, r.sure), h("div", { class: "row" }, h("button", { class: "go", onclick: () => go(r) }, "Yes"), h("button", { onclick: () => { sure = null; input.focus(); draw(); } }, "No"))));
      place.fit();
      return list.querySelector("button").focus();
    }
    if (r.key) { memory = learned(memory, r.key, input.value); kept.set("picked", memory); }
    try { await r.go(); if (!r.stay) { sure = null; place.hide(); } } catch (e) { sure = null; say(e.message || "That didn't work."); draw(); }
  }

  async function look() {
    const mine = ++asked;
    const q = input.value.trim();
    if (q.length < 2) { notes = []; return; }
    try {
      const got = await ask("GET", `/find?q=${encodeURIComponent(q)}`);
      if (mine !== asked) return;
      ({ notes, sites, claude } = got); folderApps = got.apps ?? []; tabs = got.tabs ?? []; pages = got.pages ?? []; todo = got.todo ? { ...got.todo, for: q } : null; studying = got.study;
    } catch { if (mine !== asked) return; notes = []; }
    if (!sure) draw();
  }
  input.addEventListener("input", () => { at = 0; say(""); draw(); look(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); pick(at + 1, true); }
    else if (e.key === "ArrowUp") { e.preventDefault(); pick(at - 1, true); }
    else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (rows[at]) go(rows[at]); }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (sure) { sure = null; draw(); input.focus(); } else place.hide(); } });

  return {
    /** Every time it opens: empty, and showing what you used last. */
    async start() {
      input.hidden = false; input.value = ""; sure = null; at = 0; notes = []; todo = null; say("");
      draw(); input.focus();
      ({ windows, apps, tidy } = await place.open());
      // The window you are in is the one you don't need to find.
      if (!input.value) at = windows.length > 1 ? 1 : 0;
      draw();
      ask("GET", "/find?q=").then((g) => { sites = g.sites; folderApps = g.apps ?? []; tabs = g.tabs ?? []; pages = g.pages ?? []; claude = g.claude; studying = g.study; if (studying && !sure) draw(); }).catch(() => {});
    },
  };
}
