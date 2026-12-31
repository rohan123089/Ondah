// Find or open. Left is what is known at once: windows, apps, pages, files by name. Right is what takes a moment: the words inside
// your files. You type in one place, and neither side waits for the other.
import { ask, h, kept, newId } from "./tools.js";
import { SETTINGS } from "./windows-settings.js";
import { almost, boost, initials, learned, sum, usual } from "./find-smart.js";

const plain = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const tight = (s) => plain(s).replace(/[^\p{L}\p{N}]+/gu, "");
/** How well a name fits: starts with it, has words that start with these, or has it somewhere. Written together comes last. */
export function fits(name, q) {
  const n = plain(name);
  if (n.startsWith(q)) return 3;
  if (q.split(/\s+/).every((w) => n.split(/[^\p{L}\p{N}]+/u).some((x) => x.startsWith(w)))) return 2;
  const one = tight(q);
  return n.includes(q) || (q.includes(" ") && q.split(/\s+/).every((w) => n.includes(w))) ? 1 : initials(name, q) ? 1.5 : one.length > 2 && tight(name).includes(one) ? 0.5 : 0;
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch { const t = h("textarea", { value: text }); document.body.append(t); t.select(); const ok = document.execCommand("copy"); t.remove(); if (!ok) throw new Error(`It couldn't be copied. The answer is ${text}.`); }
}

export function finder(root, place) {
  let rows = [], side = [], at = 0, col = 0, moved = false, asked = 0, stop = null, slow = 0, all = false, windows = [], apps = [], files = null, inside = null, state = null, sites = [], folderApps = [], tabs = [], pages = [], claude = false, studying = false, sure = null, tidy = false, todo = null, memory = kept.get("picked", {});
  const input = h("input", { placeholder: "Find or open", "aria-label": "Find or open", autocomplete: "off", spellcheck: "false", role: "combobox", "aria-controls": "found", "aria-expanded": "true" });
  const list = h("ul", { id: "found", role: "listbox", "aria-label": "Found at once" });
  const right = h("ul", { id: "inside", role: "listbox", "aria-label": "Inside files, or all apps" }), hint = h("p", { class: "hint" });
  const said = h("p", { class: "wrong", role: "status", hidden: true });
  root.replaceChildren(h("section", { class: "find" }, input, said, h("div", { class: "two" }, list, right), hint));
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
    sure = null; input.hidden = true; right.hidden = hint.hidden = true;
    say(`Still running: ${left.join(", ")}. Close ${left.length > 1 ? "them" : "it"} from the icons at the bottom right once Seelen is gone, then restart.`);
    list.replaceChildren(h("li", {}, h("button", { class: "go", onclick: () => place.quit() }, "Close Seelen")));
    place.fit();
  }

  // Assistants wait until you are done studying.
  const app = (a) => ({ kind: "Apps", name: a.name, go: () => place.toApp(a) });
  const more = () => { all = true; look(); };
  const calm = (all, name) => (studying ? all.filter((x) => !isAi(name(x))) : all);
  function build() {
    const q = plain(input.value.trim());
    const best = (all, name, most, make) => all.map((x) => { const s = fits(name(x), q), r = s && make(x); return [s && s + boost(memory, `${r.kind}|${r.name}`, q) / 30, r]; }).filter(([s]) => s).sort((a, b) => b[0] - a[0]).slice(0, most).map(([, r]) => r);
    const win = (w) => ({ kind: "Open now", name: w.title || w.appName, more: w.appName === w.title ? "" : w.appName, go: () => place.toWindow(w.id) });
    if (!q) return calm(windows, (w) => `${w.appName}`).slice(0, 12).map(win);
    const tab = (t) => ({ kind: "Tabs", name: t.title || t.host, more: t.host, go: () => toTab(t) });
    const site = (s) => ({ kind: "Sites", name: s.name, more: new URL(s.url).host.replace(/^www\./, ""), go: () => place.toSite(s.url) });
    const page = (p) => ({ kind: "Pages", name: p.name, more: p.group, go: () => ask("POST", "/pages", { open: p.url }) });
    const own = (a) => ({ kind: "Your apps", name: a.name, more: a.rel, go: () => ask("POST", "/apps", { start: a.rel }) });
    const file = (f) => ({ kind: "Files", name: f.name.replace(/\.md$/i, ""), more: f.dir ? `Folder in ${f.folder}` : f.folder, go: () => ask("POST", "/open", { path: f.path }), show: () => ask("POST", "/open", { path: f.path, show: true }) });
    const setting = (x) => ({ kind: "Windows settings", name: x.name, more: x.more, go: () => place.runWindows(x.open) });
    const act = (a) => ({ kind: "Ondah", ...a });
    const total = sum(input.value);
    let found = [
      ...best(calm(windows, (w) => w.appName), (w) => `${w.title} ${w.appName}`, 3, win),
      ...best(tabs, (t) => `${t.title} ${t.host}`, 3, tab),
      ...best(calm(apps, (a) => a.name), (a) => a.name, 4, app),
      ...best(pages, (p) => `${p.name} ${p.group}`, 4, page),
      ...best(sites.filter((s) => (!studying || s.study) && !pages.some((p) => p.url === s.url)), (s) => s.name, 3, site),
      ...best(folderApps.filter((a) => !a.inKula), (a) => `${a.name} ${a.rel.split("/").at(-1)}`, 3, own),
      ...(q.length > 3 ? best(SETTINGS, (x) => x.name, 1, setting) : []),
      ...(files?.near ? [] : (files?.files ?? []).map(file)),
      ...(files?.more && !all ? [{ kind: "Files", name: "Show more files", more: "", stay: true, plainly: true, go: more }] : []),
      ...(q.length > 2 ? best(SETTINGS.filter((x) => q.length < 4 || !fits(x.name, q)), (x) => x.words, 2, setting) : []),
      ...(q.length > 1 ? best(actions(), (a) => `${a.name} ${a.words}`, 3, act) : []),
    ];
    // Files that are only nearly called this come when nothing else fits.
    if (!found.length && files?.near) found = files.files.map(file);
    for (const r of found) if (!r.plainly) r.key = `${r.kind}|${r.name}`;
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

  /** What takes a moment, or every app there is while nothing is typed. */
  function buildSide() {
    if (!input.value.trim()) return calm(apps, (a) => a.name).toSorted((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })).map((a) => ({ ...app(a), kind: "All apps", key: `Apps|${a.name}` }));
    return [...(inside?.inside ?? []).map((f) => ({ kind: "Inside files", name: f.name.replace(/\.md$/i, ""), more: [f.page > 1 || /\.(?:pdf|pptx)$/i.test(f.name) ? `page ${f.page}` : "", f.scan ? "scan" : "", f.near ? `“${f.near}”` : ""].filter(Boolean).join(", "), line: f.line, key: `Files|${f.path}`, go: () => ask("POST", "/open", { path: f.path }), show: () => ask("POST", "/open", { path: f.path, show: true }) })),
      ...(inside?.more && !all ? [{ kind: "Inside files", name: "Show more", more: "", stay: true, go: more }] : [])];
  }
  const count = (n) => n.toLocaleString("en-US");
  /** Why something may still be missing. */
  function about() {
    const q = input.value.trim();
    if (q.length < 2) return "";
    if (!inside) return "Looking inside your files";
    const s = state ?? {}, parts = [];
    if (!s.files) return "Your files are being looked through for the first time. This side fills up as it goes.";
    if (s.left) parts.push(s.battery ? `${count(s.left)} files are still to be read, once the laptop is plugged in.` : `${count(s.left)} files are still to be read.`);
    if (s.scans) parts.push(`${s.scans === 1 ? "1 scan" : `${count(s.scans)} scans`} ${s.hub ? "being read by Organizer." : "can be read once Organizer is open."}`);
    if (!inside.inside.length) parts.unshift("No other files have these words inside.");
    return parts.join(" ");
  }
  const marked = (t) => t.split(/(\u0001[^\u0002]*\u0002)/).map((x) => (x.startsWith("\u0001") ? h("mark", {}, x.slice(1, -1)) : x));
  const lists = () => [rows, side];
  const row = () => lists()[col][at];

  function draw() {
    const was = moved ? row() : null;
    rows = build(); side = buildSide();
    // New results never move what you already picked.
    if (was) { const i = lists()[col].findIndex((r) => r.name === was.name && r.kind === was.kind && r.more === was.more); if (i >= 0) at = i; } else if (!moved && input.value.trim()) {
      at = 0;
      // When only what is inside a file fits, Enter opens that file. A word that is merely close doesn't count.
      col = /^(?:To-do|Memo|Claude)$/.test(rows[0]?.kind) && side[0]?.line && !inside.inside[0].near ? 1 : 0;
    }
    if (!lists()[col].length) col = rows.length ? 0 : 1;
    at = Math.min(at, Math.max(lists()[col].length - 1, 0));
    lists().forEach((all_, c) => {
      const ul = c ? right : list, top = ul.scrollTop; let kind = "";
      ul.replaceChildren(...all_.flatMap((r, i) => {
        const head = r.kind === kind ? [] : [h("li", { class: "kind", role: "presentation" }, r.kind)];
        kind = r.kind;
        return [...head, h("li", { id: `row-${c}-${i}`, class: r.line ? "deep" : null, role: "option", "aria-selected": String(c === col && i === at), onpointermove: (e) => { if (e.movementX || e.movementY) pick(c, i); }, onclick: () => go(r) }, h("span", {}, r.name), r.more && h("small", {}, r.more), r.line && h("p", {}, marked(r.line)))];
      }), ...(c && input.value.trim() && about() ? [h("li", { class: "about", role: "presentation" }, ...(side.length ? [] : [h("b", {}, "Inside files")]), about())] : []));
      ul.scrollTop = moved || !input.value.trim() ? top : 0;
    });
    right.hidden = false; right.classList.toggle("waiting", Boolean(input.value.trim()) && !inside);
    point();
    place.fit();
  }
  function point() {
    const r = row();
    input.setAttribute("aria-activedescendant", r ? `row-${col}-${at}` : ""); input.setAttribute("aria-controls", col ? "inside" : "found");
    hint.hidden = false; hint.textContent = r?.show ? "Enter opens it. Ctrl Enter shows it in its folder." : side.length ? "Tab goes to the other side." : "";
  }
  function pick(c, i, show) {
    const all_ = lists()[c];
    if (!all_.length) return;
    col = c; at = (i + all_.length) % all_.length; moved = true;
    for (const el of root.querySelectorAll("[role=option]")) el.setAttribute("aria-selected", String(el.id === `row-${col}-${at}`));
    point();
    if (show) root.querySelector(`#row-${col}-${at}`).scrollIntoView({ block: "nearest" });
  }
  const cross = () => pick(1 - col, 0, true);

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
      sure = r.name; say(""); right.hidden = hint.hidden = true;
      list.replaceChildren(h("li", { class: "ask" }, h("p", {}, r.sure), h("div", { class: "row" }, h("button", { class: "go", onclick: () => go(r) }, "Yes"), h("button", { onclick: () => { sure = null; input.focus(); draw(); } }, "No"))));
      place.fit();
      return list.querySelector("button").focus();
    }
    if (r.key) { memory = learned(memory, r.key, input.value); kept.set("picked", memory); }
    try { await r.go(); if (!r.stay) { sure = null; place.hide(); } } catch (e) { sure = null; say(e.message || "That didn't work."); draw(); }
  }

  /** Each part draws as soon as it is there. */
  function look() {
    const mine = ++asked, q = input.value.trim(), said_ = `q=${encodeURIComponent(input.value.trimStart())}${all ? "&all=1" : ""}`;
    stop?.abort(); stop = new AbortController(); clearTimeout(slow);
    if (q.length < 2) { files = inside = null; return draw(); }
    const get = (at_, then) => ask("GET", `${at_}?${said_}`, undefined, 20_000, stop.signal).then((got) => { if (mine !== asked) return; then(got); if (!sure) draw(); }, () => {});
    get("/names", (got) => { files = got; });
    get("/find", (got) => { ({ sites, claude } = got); folderApps = got.apps ?? []; tabs = got.tabs ?? []; pages = got.pages ?? []; todo = got.todo ? { ...got.todo, for: q } : null; studying = got.study; });
    // A short breath, so it isn't asked for every letter of a word.
    slow = setTimeout(() => get("/inside", (got) => { inside = got; state = got.state; }), 130);
  }
  input.addEventListener("input", () => { at = 0; col = 0; moved = false; all = false; inside = null; say(""); draw(); look(); });
  input.addEventListener("keydown", (e) => {
    const end = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
    if (e.key === "ArrowDown") { e.preventDefault(); pick(col, at + 1, true); }
    else if (e.key === "ArrowUp") { e.preventDefault(); pick(col, at - 1, true); }
    else if ((e.key === "Tab" && !e.altKey) || (e.key === "ArrowRight" && end && col === 0 && side.length) || (e.key === "ArrowLeft" && col === 1)) { e.preventDefault(); if (lists()[1 - col].length) cross(); }
    else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); const r = row(); if (r) go(e.ctrlKey && r.show ? { ...r, go: r.show } : r); }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (sure) { sure = null; draw(); input.focus(); } else place.hide(); } });

  return {
    /** Every time it opens: empty, and showing what you used last. */
    async start() {
      input.hidden = false; input.value = ""; sure = null; at = col = 0; moved = all = false; files = inside = todo = null; say(""); list.scrollTop = right.scrollTop = 0;
      draw(); input.focus();
      ({ windows, apps, tidy } = await place.open());
      // The window you are in is the one you don't need to find.
      if (!input.value) at = windows.length > 1 ? 1 : 0;
      draw();
      ask("GET", "/find?q=").then((g) => { sites = g.sites; folderApps = g.apps ?? []; tabs = g.tabs ?? []; pages = g.pages ?? []; claude = g.claude; studying = g.study; if (studying && !sure) draw(); }).catch(() => {});
    },
  };
}
