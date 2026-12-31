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
function ease(change) {
  if (!document.startViewTransition || document.visibilityState !== "visible" || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  const t = document.startViewTransition(change);
  t.ready.catch(() => {
  });
  t.finished.catch(() => {
  });
}
var clockLeft = (ms) => {
  const s = Math.ceil(Math.max(0, ms) / 1e3);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
var newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

// screens/leave.js
function leaveButton(leave) {
  const button = h("button", { class: "quiet", type: "button" }, "Leave");
  let left = 0, timer = 0;
  const reset = () => {
    clearInterval(timer);
    timer = 0;
    button.textContent = "Leave";
  };
  button.addEventListener("click", () => {
    if (timer) return reset();
    left = 10;
    const show = () => {
      button.textContent = `Stay (leaving in ${left})`;
    };
    show();
    timer = setInterval(() => {
      if (!button.isConnected) return clearInterval(timer);
      if (--left <= 0) {
        reset();
        button.disabled = true;
        leave();
      } else show();
    }, 1e3);
  });
  return button;
}

// screens/inbox.js
var PLACES = ["To-do", "Keep", "To read", "Calendar"];
var DID = { "To-do": "Added to To-do", Keep: "Kept", "To read": "Added to To read", Calendar: "Opened in your calendar to save there", Claude: "Given to Claude", Inbox: "Back in your Inbox", Away: "Deleted" };
async function inboxSheet({ show, head, panel, changed, failed }) {
  let box;
  try {
    box = await ask("GET", "/inbox");
  } catch (e) {
    return failed(e.message);
  }
  const drafts = /* @__PURE__ */ new Map();
  let keeping = "", chosen = [], held = "", place = "", undo = "", busy = false;
  const did = h("p", { class: "did", role: "status" });
  const body = h("div");
  const say = (words2) => did.replaceChildren(h("span", {}, words2), undo ? h("button", { onclick: () => act({ undo }) }, "Undo") : "");
  async function act(body_) {
    if (busy) return;
    busy = true;
    const words2 = drafts.get(body_.card);
    try {
      const next = await ask("POST", "/inbox", { ...body_, ...words2 ? { words: words2 } : {} });
      box = next;
      undo = next.undo ?? "";
      drafts.delete(body_.card);
      if (next.event) window.open(next.event, "_blank", "noopener");
      const note = body_.into && next.notes.find((n) => n.rel === body_.into)?.name;
      say(body_.undo ? "Undone" : next.left ? `Deleted here. It stays in ${next.left}, because it was finished or changed since.` : note ? `Added to ${note}` : DID[body_.place]);
      keeping = held = "";
      changed();
    } catch (e) {
      undo = "";
      say(e.message);
    }
    busy = false;
    ease(draw);
  }
  const send = (card, where2, more = {}) => act({ card: card.rel, place: where2, ...more });
  function where(card) {
    const places = [...PLACES, ...box.ready].filter((p) => p !== card.to || p === "Keep");
    return h(
      "div",
      { class: "where" },
      places.map((p) => p === "Keep" ? h("button", { class: "plain", "aria-expanded": String(keeping === card.rel), onclick: () => {
        keeping = keeping === card.rel ? "" : card.rel;
        chosen = [];
        draw();
        panel.querySelector(".pick input")?.focus();
      } }, "Keep") : h("button", { class: "plain", onclick: () => send(card, p) }, p)),
      card.to && h("button", { class: "plain", onclick: () => send(card, "Inbox") }, "Back to New"),
      h("button", { class: "quiet", onclick: () => send(card, "Away") }, "Delete")
    );
  }
  function pick(card) {
    const found = h("div");
    const search = h("input", { class: "field", placeholder: "Find a note to add it to", "aria-label": "Find a note to add it to", autocomplete: "off", oninput: fill });
    function fill() {
      const q = search.value.trim().toLowerCase();
      const hits = q ? box.notes.filter((n) => n.name.toLowerCase().includes(q)).sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q))).slice(0, 5) : [];
      found.replaceChildren(...hits.map((n) => h("button", { onclick: () => send(card, "Keep", { into: n.rel }) }, n.name)), ...q && !hits.length ? [h("p", { class: "off" }, "No note by that name.")] : []);
    }
    const label = (l) => {
      const b = h("button", { class: "plain", "aria-pressed": "false", onclick: () => {
        chosen = chosen.includes(l) ? chosen.filter((x) => x !== l) : [...chosen, l];
        b.setAttribute("aria-pressed", String(chosen.includes(l)));
      } }, l);
      return b;
    };
    return h("div", { class: "pick" }, search, found, card.to !== "Keep" || card.into ? h("div", { class: "row" }, h("button", { class: "go", onclick: () => send(card, "Keep", { labels: chosen }) }, "New note"), (card.labels ?? []).map(label)) : "");
  }
  function draw() {
    const at = panel.scrollTop;
    const fresh = box.cards.map((c) => h(
      "div",
      { class: "card" },
      h("textarea", { rows: 1, "aria-label": "Words, change them here", value: drafts.get(c.rel) ?? c.words, oninput: (e) => drafts.set(c.rel, e.target.value) }),
      where(c),
      keeping === c.rel && pick(c)
    ));
    const groups = [.../* @__PURE__ */ new Set([...PLACES, ...box.sorted.map((c) => c.to)])].map((p) => [p, box.sorted.filter((c) => c.to === p)]).filter(([, all]) => all.length);
    body.replaceChildren(
      h("section", {}, fresh.length ? fresh : h("p", {}, "Nothing new. Memos that aren't clear wait here.")),
      groups.length ? h("section", { class: "sorted" }, h("h3", {}, "Sorted this week"), groups.flatMap(([p, all]) => [
        h("button", { class: "went all", "aria-expanded": String(place === p), onclick: () => {
          place = place === p ? "" : p;
          held = "";
          draw();
        } }, h("span", {}, p), h("small", {}, String(all.length))),
        place === p && all.map((c) => [
          h("button", { class: "went", "aria-expanded": String(held === c.rel), onclick: () => {
            held = held === c.rel ? "" : c.rel;
            keeping = "";
            draw();
          } }, h("span", {}, c.words.split("\n")[0] || "A file"), c.tag && h("small", {}, c.tag)),
          held === c.rel && where(c),
          held === c.rel && keeping === c.rel && pick(c)
        ])
      ].flat(3))) : ""
    );
    panel.scrollTop = at;
  }
  draw();
  show(head("Inbox"), did, body);
  panel.querySelector("button").focus();
}

// screens/prose.js
var marks = /\*\*(.+?)\*\*|`([^`]+)`|\[\[([^\]|]+)(?:\|([^\]]+))?]]|\[([^\]]+)]\((?:[^()\s]|\([^()\s]*\))+\)|(?<![*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?![*\w])/g;
function words(text) {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(marks)) {
    out.push(text.slice(at, m.index));
    out.push(m[1] ? h("b", {}, words(m[1])) : m[2] ? h("code", {}, m[2]) : m[3] ? h("cite", {}, m[4] ?? m[3].split("/").at(-1).replace(/\.md$/, "")) : m[5] ?? h("em", {}, m[6]));
    at = m.index + m[0].length;
  }
  return [...out, text.slice(at)].filter((x) => x !== "");
}
var cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
function prose(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n"), out = [];
  for (let i = 0; i < lines.length; ) {
    const l = lines[i];
    const kind = /^\s*(?:([-*+])|\d+[.)])\s+/;
    if (!l.trim() || /^\s*(?:-{3,}|\*{3,})\s*$/.test(l)) i++;
    else if (/^\s*```/.test(l)) {
      const from = ++i;
      while (i < lines.length && !/^\s*```/.test(lines[i])) i++;
      out.push(h("pre", {}, lines.slice(from, i++).join("\n")));
    } else if (/^#{1,6}\s/.test(l)) {
      out.push(h("h4", {}, words(l.replace(/^#+\s*/, ""))));
      i++;
    } else if (l.includes("|") && /^[\s|:-]+$/.test(lines[i + 1] ?? "") && lines[i + 1].includes("-")) {
      const top = cells(l), rows = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|")) rows.push(cells(lines[i++]));
      out.push(h("div", { class: "wide" }, h("table", {}, h("tr", {}, top.map((c) => h("th", {}, words(c)))), rows.map((r) => h("tr", {}, r.map((c) => h("td", {}, words(c))))))));
    } else if (kind.test(l)) {
      const list = h(kind.exec(l)[1] ? "ul" : "ol", {});
      while (i < lines.length && kind.test(lines[i])) {
        list.append(h("li", { class: /^\s{2,}/.test(lines[i]) ? "in" : null }, words(lines[i].replace(kind, "").replace(/^\[[ xX]] /, ""))));
        i++;
      }
      out.push(list);
    } else {
      const from = i++;
      while (i < lines.length && lines[i].trim() && !kind.test(lines[i]) && !/^\s*(?:#{1,6}\s|```)/.test(lines[i])) i++;
      out.push(h("p", {}, words(lines.slice(from, i).map((x) => x.replace(/^>\s?/, "")).join(" "))));
    }
  }
  return out;
}

// screens/reader.js
function readerSheet({ show, head, root, failed, close }) {
  const wrong = h("p", { class: "wrong", role: "status" }), list = h("section", { class: "reads" });
  let undo = null;
  const when = (iso) => {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };
  async function fill() {
    let got;
    try {
      got = await ask("GET", "/read");
    } catch (e) {
      wrong.textContent = e.message;
      return;
    }
    list.replaceChildren(...[
      undo && h("p", { class: "did" }, h("span", {}, `Done: ${undo.title}`), h("button", { onclick: async () => {
        const r = undo;
        undo = null;
        await tick(r, false);
      } }, "Undo")),
      !got.items.length && h("p", {}, "Nothing waiting. Put a link in Memo and it lands here."),
      h("ul", {}, got.items.map((r) => h(
        "li",
        { class: "read" },
        h("button", { class: "what", onclick: () => open(r) }, h("b", {}, r.title), h("small", {}, [r.from || (r.file ? "File" : ""), when(r.added)].filter(Boolean).join(", "))),
        h("button", { class: "quiet", "aria-label": `Done with ${r.title}`, onclick: () => tick(r, true) }, "Done")
      )))
    ].filter(Boolean));
  }
  async function tick(r, done) {
    try {
      await ask("POST", "/read", { do: done ? "done" : "undone", raw: r.raw });
      undo = done ? r : null;
      wrong.textContent = "";
    } catch (e) {
      wrong.textContent = e.message;
    }
    ease(fill);
  }
  const outside = (url) => window.open(url, "_blank", "noopener");
  async function open(r) {
    if (r.file) return ask("POST", "/open", { rel: r.file }).catch((e) => {
      wrong.textContent = e.message;
    });
    if (!r.url) return;
    if (!r.page) return outside(r.url);
    page(r);
  }
  function page(r) {
    const places = kept.get("places", {}), body = h("article", {}, h("h1", {}, r.title), h("p", { class: "about", role: "status" }, "Getting the page"));
    const sheet = h(
      "div",
      { class: "reader", role: "dialog", "aria-modal": "true", "aria-label": r.title, tabindex: "-1" },
      h("header", {}, h("button", { onclick: leave }, "Back"), h("span", {}), h("button", { onclick: () => outside(r.url) }, "Original"), h("button", { onclick: async () => {
        await tick(r, true);
        leave(true);
      } }, "Done")),
      body
    );
    function leave(done) {
      const all = kept.get("places", {});
      if (done === true || sheet.scrollTop < 200) delete all[r.url];
      else all[r.url] = [sheet.scrollTop / Math.max(1, sheet.scrollHeight), Date.now()];
      kept.set("places", Object.fromEntries(Object.entries(all).sort((a, b) => b[1][1] - a[1][1]).slice(0, 100)));
      document.removeEventListener("keydown", keys, true);
      ease(() => sheet.remove());
    }
    const keys = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        leave();
      }
    };
    document.addEventListener("keydown", keys, true);
    ease(() => {
      root.append(sheet);
      sheet.focus();
    });
    ask("POST", "/read", { do: "open", url: r.url }, 4e4).then((got) => {
      if (!sheet.isConnected && !root.contains(sheet)) return;
      if (!got.body) return body.replaceChildren(h("h1", {}, r.title), h("p", { class: "about" }, got.why), h("button", { class: "go", onclick: () => outside(r.url) }, "Open the original"));
      body.replaceChildren(h("h1", {}, got.title), h("p", { class: "about" }, got.about), ...prose(got.body), h("div", { class: "end" }, h("button", { class: "go", onclick: async () => {
        await tick(r, true);
        leave(true);
      } }, "Done"), h("button", { onclick: () => outside(r.url) }, "Original")));
      if (places[r.url]) sheet.scrollTop = places[r.url][0] * sheet.scrollHeight;
    }, (e) => {
      body.querySelector(".about").textContent = e.message;
    });
  }
  show(head("To read"), wrong, list);
  fill();
}

// screens/memo-box.js
var PLACES2 = ["To-do", "Calendar", "To read", "Keep"];
var SAID = { "To-do": "Added to To-do", Calendar: "Opened in your calendar to save there", "To read": "Added to To read", Keep: "Kept", Claude: "Given to Claude" };
var sending = null;
function sendWaiting(told = () => {
}) {
  return sending ??= (async () => {
    let done = 0;
    for (let all = kept.get("waiting", []); all.length; all = kept.get("waiting", [])) {
      try {
        await ask("POST", "/memo", { ...all[0], late: true });
      } catch (e) {
        if (e instanceof Off || e.status === 503 || e.status === 401 || e.status >= 500) break;
      }
      kept.set("waiting", kept.get("waiting", []).filter((m) => m.id !== all[0].id));
      done++;
    }
    if (done) told(done);
    return done;
  })().finally(() => {
    sending = null;
  });
}
function memoBox({ hint = "What's on your mind?", onSaved = () => {
}, onEmpty = () => {
}, onSize = () => {
} } = {}) {
  let id = newId();
  let parts = [], ready = [];
  let timer = 0;
  const said = h("p", { class: "said", role: "status", hidden: true });
  const words2 = h("textarea", { id: "ondah-memo", rows: 1, placeholder: hint, autocomplete: "off", spellcheck: "true" });
  const send = h("button", { type: "submit", class: "plain" }, "Send");
  const line = h("form", { class: "memo-line" }, h("label", { for: "ondah-memo" }, "Memo"), words2, send);
  const check = h("form", { class: "memo-check", hidden: true });
  const el = h("div", { class: "memo" }, check, line, said);
  const grow = () => {
    words2.style.height = "44px";
    words2.style.height = `${Math.min(words2.scrollHeight, 200)}px`;
    onSize();
  };
  function say(text, action, act) {
    clearTimeout(timer);
    said.replaceChildren(text, ...action ? [h("button", { type: "button", onclick: act }, action)] : []);
    said.hidden = !text;
    onSize();
    if (text) timer = setTimeout(() => {
      said.hidden = true;
      onSize();
      onEmpty();
    }, action ? 6e3 : 4e3);
  }
  function busy(on) {
    for (const b of el.querySelectorAll("button")) b.disabled = on;
    words2.readOnly = on;
  }
  function fresh() {
    id = newId();
    parts = [];
    words2.value = "";
    kept.set("draft", "");
    check.hidden = true;
    line.hidden = false;
    grow();
  }
  async function go(body) {
    busy(true);
    try {
      const answer = await ask("POST", "/memo", { id, ...body });
      if (answer.check) {
        parts = answer.check;
        ready = answer.ready ?? [];
        return showCheck();
      }
      const { filed } = answer;
      fresh();
      onSaved();
      const events = filed.filter((f) => f.event);
      for (const f of events) window.open(f.event, "_blank", "noopener");
      const problem = filed.find((f) => f.problem)?.problem;
      const cards = filed.map((f) => f.card);
      const first = filed[0];
      const what = problem ?? (filed.length > 1 ? `${filed.length} things sorted` : !first.to ? "Waiting in your Inbox" : first.note ? `Added to ${first.note}` : SAID[first.to] ?? "Saved");
      say(what, "Undo", async () => {
        try {
          await ask("POST", "/memo/undo", { cards });
          say("Taken back");
          onSaved();
        } catch (e) {
          say(e.message);
        }
      });
    } catch (e) {
      if (!(e instanceof Off)) return say(e.message);
      if (!kept.set("waiting", [...kept.get("waiting", []), { id, ...body }])) return say("Your notes can't be reached, so your words stay here.");
      fresh();
      say("Waiting to save. It goes through by itself.");
    } finally {
      busy(false);
    }
  }
  function showCheck() {
    line.hidden = true;
    said.hidden = true;
    check.hidden = false;
    const rows = parts.map((p, i) => {
      const places = [...PLACES2, ...ready];
      const own = !places.includes(p.place);
      const pick = (place) => h("button", { type: "button", "aria-pressed": String(p.place === place && !p.into && !p.unsure), onclick: () => {
        parts[i] = { ...p, place, into: null, unsure: false, named: true };
        showCheck();
      } }, place);
      const note = p.into ? `Goes in ${p.into.name}.` : own ? `${p.place} isn't set up on this laptop yet, so this waits in your Inbox.` : p.unsure ? "Not sure about this one. Pick a place, or it waits in your Inbox." : p.place === "Claude" ? "Claude reads your notes and writes an answer. It shows on Home." : p.place === "Calendar" ? "Opens your calendar with this filled in." : "";
      return h(
        "li",
        { class: "part" },
        h("textarea", { rows: 1, "aria-label": `Part ${i + 1}`, value: p.text, oninput: (e) => {
          p.text = e.target.value;
          onSize();
        } }),
        h("div", { class: "places" }, places.map(pick), parts.length > 1 && h("button", { type: "button", class: "out", onclick: () => {
          parts.splice(i, 1);
          showCheck();
        } }, "Leave out")),
        note && h("small", {}, note)
      );
    });
    check.replaceChildren(
      h("h2", {}, parts.length > 1 ? "Is this right?" : "Where does this go?"),
      h("ul", {}, rows),
      h("div", { class: "row" }, h("button", { type: "submit", class: "go" }, "Send"), h("button", { type: "button", class: "quiet", onclick: back }, "Back to typing"))
    );
    onSize();
    check.querySelector(".go").focus();
  }
  function back() {
    check.hidden = true;
    line.hidden = false;
    onSize();
    words2.focus();
  }
  words2.addEventListener("input", () => {
    kept.set("draft", words2.value);
    grow();
  });
  words2.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      line.requestSubmit();
    }
  });
  line.addEventListener("submit", (e) => {
    e.preventDefault();
    if (words2.value.trim() && !send.disabled) go({ text: words2.value.trim() });
  });
  check.addEventListener("submit", (e) => {
    e.preventDefault();
    const left = parts.filter((p) => p.text.trim());
    if (left.length) go({ parts: left });
    else {
      fresh();
      onEmpty();
    }
  });
  words2.value = kept.get("draft", "");
  const tell = (n) => {
    say(n === 1 ? "Your waiting memo is saved" : `${n} waiting memos are saved`);
    onSaved();
  };
  setInterval(() => {
    if (kept.get("waiting", []).length) sendWaiting(tell);
  }, 15e3);
  if (kept.get("waiting", []).length) sendWaiting(tell);
  return { el, fill(text) {
    if (check.hidden) {
      words2.value = text;
      kept.set("draft", text);
    }
  }, start() {
    grow();
    if (check.hidden) words2.focus();
  }, back, get checking() {
    return !check.hidden;
  } };
}

// screens/welcome.js
var WORDS = [["exam", "Exams"], ["deadline", "Deadlines"], ["due", "Things that are due"]];
var MINUTES = [25, 50, 60, 90];
function welcome({ get, set, look, redraw, done }) {
  let at = Math.min(kept.get("welcome", 0), 5), wrong = "", busy = false;
  const go = (n) => {
    at = n;
    wrong = "";
    kept.set("welcome", n);
    redraw();
  };
  async function put(want, then) {
    if (busy) return;
    busy = true;
    try {
      await set(want);
      wrong = "";
    } catch (e) {
      wrong = e.message;
    } finally {
      busy = false;
    }
    if (wrong || !then) redraw();
    else then();
  }
  const pick = (on, label, act) => h("button", { type: "button", class: "pick", "aria-pressed": String(on), onclick: act }, label);
  const line = (props) => h("input", { autocomplete: "off", spellcheck: "false", ...props });
  const steps = [
    () => {
      const name = line({ value: get().name, "aria-label": "Your name", placeholder: "Your first name", maxlength: 60 });
      return { title: "What should Ondah call you?", body: [name], next: () => put({ name: name.value }, () => go(at + 1)) };
    },
    () => {
      const { examWord: word, studyMinutes: minutes } = get(), other = line({ type: "number", min: 5, max: 180, value: MINUTES.includes(minutes) ? "" : minutes, "aria-label": "Another number of minutes", placeholder: "Other" }), own = line({ value: WORDS.some(([w]) => w === word) ? "" : word, "aria-label": "Another word", placeholder: "Another word" });
      return {
        title: "What are you working toward?",
        note: "Ondah counts the days to the next one in your calendar.",
        body: [
          h("div", { class: "picks" }, WORDS.map(([w, label]) => pick(w === word, label, () => put({ examWord: w }))), own),
          h("p", { class: "note" }, "How long do you like to work before a break?"),
          h("div", { class: "picks" }, MINUTES.map((n) => pick(n === minutes, `${n} minutes`, () => put({ studyMinutes: n }))), other)
        ],
        next: () => put({ ...own.value.trim() ? { examWord: own.value } : {}, ...other.value ? { studyMinutes: other.value } : {} }, () => go(at + 1))
      };
    },
    () => {
      const all = get().sites, url = line({ "aria-label": "Address of a site", placeholder: all.length ? "Another one" : "canvas.edu" });
      const add = (then) => put({ sites: [...all, { url: url.value }] }, then);
      return {
        title: "Which sites do you open every day?",
        note: "They get a button on Home. Mark the ones that should stay open while you study.",
        body: [
          all.length > 0 && h("ul", { class: "mine" }, all.map((s, i) => h("li", {}, h("span", {}, s.name), pick(Boolean(s.study), "Study", () => put({ sites: all.map((x, n) => n === i ? { ...x, study: !x.study } : x) })), h("button", { type: "button", class: "quiet", "aria-label": `Remove ${s.name}`, onclick: () => put({ sites: all.filter((_, n) => n !== i) }) }, "\xD7")))),
          h("div", { class: "row" }, url, h("button", { type: "button", class: "plain", onclick: () => url.value.trim() && add() }, "Add"))
        ],
        // Enter adds the one you typed, and with an empty line it goes on.
        next: () => url.value.trim() ? add() : go(at + 1)
      };
    },
    () => {
      const { calendars } = get(), link = line({ type: "password", "aria-label": "Private calendar link", placeholder: "Paste its private link" });
      return {
        title: "Where is your calendar?",
        note: "In Google Calendar: Settings, pick a calendar, then \u201CSecret address in iCal format\u201D. The link stays on this laptop, and Ondah only reads from it.",
        body: [calendars.length > 0 && h("p", { class: "have" }, `Connected: ${calendars.map((c) => c.from).join(", ")}`), link],
        next: () => link.value.trim() ? put({ addCalendar: link.value }, () => go(at + 1)) : go(at + 1)
      };
    },
    () => {
      const dark = matchMedia("(prefers-color-scheme: dark)").matches;
      const paper = (name, on, d) => h("button", { type: "button", class: `paper ${name.toLowerCase()}`, "aria-pressed": String(on), onclick: async () => {
        try {
          await look(d);
          wrong = "";
        } catch (e) {
          wrong = e.message;
        }
        setTimeout(redraw, 700);
      } }, h("i", {}), h("i", {}), h("span", {}, name));
      return { title: "Light or dark?", note: "This is Windows' own setting, so your other apps follow it too.", body: [h("div", { class: "papers" }, paper("Light", !dark, false), paper("Dark", dark, true))], next: () => go(at + 1) };
    },
    () => ({
      title: get().name ? `Ready, ${get().name}.` : "Ready.",
      last: true,
      body: [h("ul", { class: "keys" }, [["Alt Space", "Find or open anything"], ["Ctrl Alt Space", "Write down a thought"], ["Ctrl Win W", "See every window"], ["Bottom edge", "Your apps"], ["Bottom right corner", "Wi-Fi, sound, battery and messages"], ["On the desktop", "\u201CBack to normal Windows\u201D, any time"]].map(([k, what]) => h("li", {}, h("b", {}, k), h("span", {}, what))))],
      next: () => {
        kept.set("welcome", 0);
        put({ welcomed: true }, done);
      }
    })
  ];
  return {
    again() {
      at = 0;
      wrong = "";
      kept.set("welcome", 0);
    },
    get key() {
      return `${at}|${wrong}`;
    },
    parts() {
      const s = steps[at](), form = h(
        "form",
        { class: "welcome", onsubmit: (e) => {
          e.preventDefault();
          s.next();
        } },
        s.note && h("p", { class: "note" }, s.note),
        s.body,
        h("p", { class: "wrong", role: "status" }, wrong),
        h(
          "div",
          { class: "acts" },
          h("button", { class: "go" }, s.last ? "Open Home" : "Next"),
          at > 0 && h("button", { type: "button", onclick: () => go(at - 1) }, "Back"),
          !s.last && h("button", { type: "button", class: "quiet", onclick: () => go(at + 1) }, "Skip"),
          !s.last && h("button", { type: "button", class: "quiet", onclick: () => go(5) }, "Skip all")
        )
      );
      return [h("p", { class: "hello" }, s.last ? "That's all" : `Welcome to Ondah. ${at + 1} of 5`), h("h1", { class: "long" }, s.title), form];
    }
  };
}

// screens/home.js
var SLOTS = [["first", "First"], ["then", "Then"], ["later", "Later"]];
var two = (n) => String(n).padStart(2, "0");
var clockOf = (d) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
var timeOf = (hhmm) => {
  const [a, b] = hhmm.split(":");
  return clockOf(new Date(2e3, 0, 1, a, b));
};
var dayOf = (iso) => {
  const [y, m, d] = iso.split("-");
  return new Date(y, m - 1, d);
};
var localDay = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
var nextDay = (iso) => {
  const d = dayOf(iso);
  d.setDate(d.getDate() + 1);
  return localDay(d);
};
function home(root, { poke: poke2 = () => {
}, apps = null, toApp = () => {
} } = {}) {
  let data = kept.get("today", null);
  if (data && data.today !== localDay(/* @__PURE__ */ new Date())) data = { ...data, plan: [], events: [], exam: null, today: localDay(/* @__PURE__ */ new Date()), day: localDay(/* @__PURE__ */ new Date()) };
  let seen = kept.get("seen", 0);
  let off = Boolean(data);
  let planning = null;
  let studyAt = Date.now();
  let shownNow = "", shownSide = "";
  let view = "", pages = kept.get("pages", []);
  const now = h("main", { class: "now" });
  const DOORS = [["plan", "Plan"], ["today", "Today"], ["pages", "Pages"], ...apps ? [["apps", "Apps"]] : [], ["memo", "Memo"]];
  const doors = h("nav", { class: "doors", "aria-label": "Home", style: `--rest:${DOORS.length - 1}` }, DOORS.map(([key, name]) => h("button", { "data-door": key, "aria-expanded": "false", onclick: () => view === key && page.classList.contains("open") ? close() : go(key) }, h("span", {}, name), h("b", {}))));
  const wait = h("button", { class: "wait inbox", onclick: () => from("memo", openInbox) });
  const apart = h("button", { class: "wait apart", hidden: true, onclick: () => openSettings("phone") });
  const jobs = h("button", { class: "wait jobs", hidden: true, onclick: () => from("memo", openJobs) });
  const reads = h("button", { class: "wait", onclick: () => from("memo", () => readerSheet({ show, head, root, close })) }, "To read");
  const memo = memoBox({ hint: "Write down a thought", onSaved: () => load() });
  const memoView = h("div", { class: "memo-view" }, memo.el, h("div", { class: "rows" }, wait, jobs, reads, apart));
  const panel = h("aside", { class: "panel", "aria-label": "Opened from below" });
  const page = h("div", {}, h("div", { class: "home" }, now, doors), panel);
  root.replaceChildren(page);
  async function load() {
    try {
      data = await ask("GET", "/today");
      seen = studyAt = Date.now();
      off = false;
      kept.set("today", data);
      kept.set("seen", seen);
    } catch (e) {
      off = e.message;
    }
    draw();
    try {
      pages = (await ask("GET", "/pages")).pages;
      kept.set("pages", pages);
      drawDoors();
      drawSide();
    } catch {
    }
  }
  let saving = false;
  async function save(dayIso, items, was) {
    if (saving) return false;
    saving = true;
    try {
      const { plan } = await ask("PUT", "/today", { day: dayIso, items, was });
      if (dayIso === data.day) data = { ...data, plan };
      return true;
    } catch (e) {
      note(e.message);
      if (!(e instanceof Off)) await load();
      return false;
    } finally {
      saving = false;
    }
  }
  function note(text) {
    now.querySelector(".off")?.remove();
    now.append(h("p", { class: "off", role: "status" }, text));
  }
  const isNew = () => Boolean(data?.settings && data.settings.welcomed === false && !off);
  const first = welcome({
    get: () => data.settings,
    look: (dark) => ask("POST", "/look", { dark }),
    set: async (want) => {
      data = { ...data, settings: (await ask("PUT", "/settings", want)).settings };
      kept.set("today", data);
    },
    redraw: () => {
      drawNow(true);
      now.querySelector(".welcome input")?.focus();
    },
    done: () => {
      page.classList.remove("new");
      load();
    }
  });
  const hello = () => {
    const t = (/* @__PURE__ */ new Date()).getHours();
    const part = t < 4 ? "evening" : t < 12 ? "morning" : t < 18 ? "afternoon" : "evening";
    const name = data?.settings?.name;
    return `Good ${part}${name ? `, ${name}` : ""}`;
  };
  const isOpen = (i) => !i.done && !i.skipped;
  const open = () => data.plan.filter(isOpen);
  const ownName = (i) => SLOTS.some(([s]) => s === i.slot) ? "" : i.slot;
  function drawNow(force) {
    const view2 = JSON.stringify([data?.plan, data?.ideas, data?.guess, off, hello(), data?.study?.on, data?.study?.paused, data?.study?.problem, data?.study?.blocking, timeUp(), data?.today, data?.app?.name, isNew() && first.key, data?.settings?.studyMinutes]);
    page.classList.toggle("new", isNew());
    if (isNew()) close();
    if (!force && (view2 === shownNow || now.contains(document.activeElement) && document.activeElement.tagName === "INPUT")) return;
    shownNow = view2;
    const parts = isNew() ? first.parts() : data?.plan.length || data?.study?.on ? [] : [h("p", { class: "hello" }, hello())];
    if (isNew()) {
    } else if (!data) parts.push(h("h1", { class: "long" }, off || "One moment"));
    else if (data.study?.on) parts.push(...studying());
    else if (!data.plan.length && data.guess && !off) parts.push(...suggested());
    else if (!data.plan.length) parts.push(h("h1", {}, "What comes first today?"), h("div", { class: "acts" }, h("button", { class: "go", onclick: () => startPlanning(data.day) }, "Plan today")));
    else parts.push(...current());
    if (off && data) parts.push(h("p", { class: "off", role: "status" }, `${off === true ? "Your notes can't be reached right now." : off} This is from ${clockOf(new Date(seen))}. Memos still work and go through later.`));
    const change = () => now.replaceChildren(...parts);
    if (now.childElementCount) ease(change);
    else change();
  }
  function current() {
    const [first2] = open(), evening = (/* @__PURE__ */ new Date()).getHours() >= 20;
    if (!first2) return [h("h1", {}, "That's everything for today."), h("div", { class: "acts" }, evening ? h("button", { class: "go", onclick: () => startPlanning(nextDay(data.today)) }, "Plan tomorrow") : h("button", { class: "plain", onclick: () => startPlanning(data.day) }, "Add one more"))];
    return [
      h("h1", { class: first2.text.length > 46 ? "long" : "" }, first2.text),
      h("div", { class: "acts" }, h("button", { class: "go", onclick: (e) => {
        e.target.disabled = true;
        study("start", first2.text);
      } }, `Start ${data.settings.studyMinutes} min`))
    ];
  }
  function suggested() {
    const g = data.guess;
    const own = () => {
      drawNow(true);
      startPlanning(data.day);
    };
    if (g.rest) return [h("h1", { class: "long" }, "Nothing you have to do today."), h("div", { class: "acts" }, h("button", { class: "plain", onclick: own }, "Plan something anyway"))];
    const at = g.line.lastIndexOf(". ") + 1;
    return [
      h("h1", { class: "long" }, g.line.slice(0, at)),
      h("p", { class: "ask" }, g.line.slice(at).trim(), g.free && h("span", {}, ` You're free until ${g.free}.`)),
      h("div", { class: "acts" }, h("button", { class: "go", onclick: () => answer("yes") }, "Yes"), h("button", { onclick: () => answer("else", own) }, "Something else"))
    ];
  }
  async function answer(what, then) {
    const { key, kind } = data.guess;
    try {
      const { plan } = await ask("POST", "/guess", { key, answer: what });
      data = { ...data, plan, guess: what === "yes" && kind === "rest" ? { rest: true } : null };
    } catch (e) {
      await load();
      return note(e.message);
    }
    if (then) then();
    else draw();
  }
  const left = () => data?.study?.paused ? data.study.left : (data?.study?.left ?? 0) - (Date.now() - studyAt);
  const timeUp = () => Boolean(data?.study?.on) && left() <= 0;
  const clock = h("p", { class: "timer", role: "timer" });
  async function study(what, task) {
    try {
      const s = await ask("POST", "/study", { do: what, task });
      data = { ...data, study: s };
      studyAt = Date.now();
      if (what === "done") await load();
      drawNow(true);
      if (!s.on && s.problem) note(s.problem);
    } catch (e) {
      note(e.message);
      await load();
      drawNow(true);
    }
    poke2("study");
  }
  function studying() {
    const s = data.study;
    tickClock();
    const up = timeUp();
    return [
      h("h1", { class: s.task.length > 46 ? "long" : "" }, s.task),
      clock,
      h(
        "div",
        { class: "acts" },
        h("button", { class: "go", onclick: () => study("done") }, "Done"),
        up && h("button", { onclick: () => study("more") }, "10 more minutes"),
        !up && (s.paused ? h("button", { onclick: () => study("resume") }, "Go on") : h("button", { onclick: () => study("pause") }, "Pause")),
        leaveButton(() => study("leave")),
        data.app && h("button", { class: "app", onclick: () => ask("POST", "/apps", { start: data.app.rel }).catch((e) => note(e.message)) }, `Open ${data.app.name}`)
      ),
      h("p", { class: "off" }, s.problem || (s.paused ? "Paused. Every site is open until you go on." : s.blocking ? "Only your study sites open until you are done." : ""))
    ].filter(Boolean);
  }
  function tickClock() {
    clock.textContent = timeUp() ? "Time's up" : clockLeft(left());
    clock.classList.toggle("still", Boolean(data?.study?.paused));
  }
  setInterval(() => {
    if (data?.study?.on && document.visibilityState === "visible") {
      const was = clock.textContent;
      tickClock();
      if (was !== clock.textContent && timeUp()) drawNow(true);
    }
  }, 500);
  setInterval(() => {
    if (data?.study?.on && document.visibilityState === "visible") load();
  }, 1e4);
  async function finish(item) {
    const was = data.plan;
    if (await save(data.day, was.map((i) => i === item ? { ...i, done: true } : i), was)) draw();
  }
  async function later(item) {
    const was = data.plan;
    const left2 = [...open().filter((i) => i !== item), item].map((i, n) => ({ ...i, slot: ownName(i) || SLOTS[Math.min(n, 2)][0] }));
    if (await save(data.day, [...was.filter((i) => !isOpen(i)), ...left2], was)) draw();
  }
  async function startPlanning(which) {
    let from2 = data;
    if (which !== data.day) {
      try {
        from2 = await ask("GET", `/today?day=${which}`);
      } catch (e) {
        return note(e.message);
      }
    }
    const undone = from2.plan.filter(isOpen);
    planning = { day: which, plan: from2.plan, ideas: from2.ideas, lines: SLOTS.map((_, n) => undone[n]?.text ?? ""), names: SLOTS.map((_, n) => undone[n] && ownName(undone[n]) || ""), extra: undone.slice(3) };
    go("plan");
    panel.querySelector(".planner input")?.focus();
  }
  function planner() {
    const p = planning;
    const tomorrow = p.day !== data.today;
    const inputs = SLOTS.map(([, label], n) => h("input", { value: p.lines[n], "aria-label": p.names?.[n] || label, maxlength: 300, autocomplete: "off", oninput: (e) => {
      p.lines[n] = e.target.value;
      ideas();
    } }));
    const box = h("div", {});
    function ideas() {
      const used = p.lines.map((l) => l.trim().toLowerCase());
      const left2 = p.ideas.filter((i) => !used.includes(i.toLowerCase()) && !p.extra?.some((x) => x.text === i)).slice(0, 7);
      box.replaceChildren(...left2.map((i) => h("button", { type: "button", title: i, onclick: () => {
        const at = document.activeElement?.parentElement?.closest(".planner") && p.at !== void 0 && !p.lines[p.at].trim() ? p.at : p.lines.findIndex((l) => !l.trim());
        if (at < 0) return;
        p.lines[at] = inputs[at].value = i;
        ideas();
        (inputs[p.lines.findIndex((l) => !l.trim())] ?? go2).focus();
      } }, i)));
      box.parentElement?.toggleAttribute("hidden", !left2.length);
    }
    inputs.forEach((i, n) => i.addEventListener("focus", () => {
      p.at = n;
    }));
    const go2 = h("button", { type: "submit", class: "go" }, tomorrow ? "Set tomorrow" : "Set today");
    const suggested2 = h("div", { class: "ideas" }, h("p", {}, "From your to-dos"), box);
    const form = h(
      "form",
      { class: "planner", onsubmit: async (e) => {
        e.preventDefault();
        const lines = p.lines.map((l, n) => ({ text: l.trim(), slot: p.names?.[n] })).filter((l) => l.text);
        if (!lines.length && !p.plan.length) return inputs[0].focus();
        const items = [...p.plan.filter((i) => !isOpen(i)), ...[...lines, ...(p.extra ?? []).map((i) => ({ text: i.text, slot: ownName(i) }))].map((i, n) => ({ text: i.text, slot: i.slot || SLOTS[Math.min(n, 2)][0], done: false }))];
        go2.disabled = true;
        const ok = await save(p.day, items, p.plan);
        go2.disabled = false;
        if (!ok) return;
        planning = null;
        drawDoors();
        drawNow(true);
        drawSide(true);
        if (tomorrow) panel.querySelector(".said-plan").textContent = "Tomorrow is set.";
      } },
      SLOTS.map(([, label], n) => h("label", {}, h("span", {}, p.names?.[n] || label), inputs[n])),
      suggested2,
      h("div", { class: "acts" }, go2, h("button", { type: "button", onclick: () => {
        planning = null;
        if (open().length) drawSide(true);
        else close();
      } }, "Cancel"))
    );
    ideas();
    return [head(tomorrow ? "Tomorrow" : "Plan"), form];
  }
  function planView() {
    if (planning) return planner();
    const all = open(), minutes = data.settings.studyMinutes, evening = (/* @__PURE__ */ new Date()).getHours() >= 20;
    const choose = async (n) => {
      try {
        data = { ...data, settings: (await ask("PUT", "/settings", { studyMinutes: n })).settings };
        kept.set("today", data);
        drawNow(true);
        drawSide(true);
      } catch (e) {
        failed(e.message);
      }
    };
    const other = h("input", { type: "number", min: 5, max: 180, "aria-label": "Another number of minutes", placeholder: "Other", value: MINUTES.includes(minutes) ? "" : minutes });
    return [
      head("Plan"),
      all.length ? h("ul", { class: "plan" }, all.map((i, n) => h(
        "li",
        {},
        h("span", {}, ownName(i) || SLOTS[Math.min(n, 2)][1]),
        h("p", {}, i.text),
        h("div", { class: "row" }, h("button", { class: "plain", "aria-label": `Done: ${i.text}`, onclick: () => finish(i) }, "Done"), n === 0 && all.length > 1 && h("button", { class: "plain", onclick: () => later(i) }, "Not this one"))
      ))) : h("p", { class: "none" }, data.plan.length ? "Everything is done." : "Nothing planned yet."),
      h("p", { class: "said-plan", role: "status" }),
      h("div", { class: "row wide" }, h("button", { class: all.length ? "plain" : "go", onclick: () => startPlanning(data.day) }, all.length ? "Edit plan" : "Plan today"), (evening || !all.length) && h("button", { class: "plain", onclick: () => startPlanning(nextDay(data.today)) }, "Plan tomorrow")),
      h("section", {}, h("h3", {}, "How long to study"), h("form", { class: "lengths", onsubmit: (e) => {
        e.preventDefault();
        if (other.value) choose(other.value);
      } }, MINUTES.map((n) => h("button", { type: "button", class: "choice", "aria-pressed": String(n === minutes), onclick: () => choose(n) }, `${n} min`)), other, h("button", { class: "plain" }, "Set")))
    ];
  }
  function todayView() {
    const at = /* @__PURE__ */ new Date();
    const timed = data.events.filter((e) => !e.allDay);
    const line = [];
    const mark = h("li", { class: "clock" }, `Now, ${clockOf(at)}`);
    let marked = false;
    for (const e of timed) {
      if (!marked && e.to > +at) {
        line.push(mark);
        marked = true;
      }
      const over = e.to <= +at;
      line.push(h("li", { class: `event${over ? " over" : ""}` }, h("span", {}, over ? "Over" : timeOf(e.start)), h("b", {}, e.title), !over && h("small", {}, `until ${timeOf(e.end)}`)));
    }
    if (!marked && timed.length) line.push(mark);
    const cals = data.settings.calendars.length, exam = data.exam;
    return [
      head("Today"),
      exam && h("p", { class: "exam" }, h("b", {}, exam.days === 0 ? "Today" : exam.days === 1 ? "Tomorrow" : `${exam.days} days`), h("span", {}, `${exam.title}, ${dayOf(exam.day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}`)),
      data.events.filter((e) => e.allDay).map((e) => h("p", { class: "all-day" }, e.title)),
      h("ol", { class: "events" }, line),
      !data.events.length && h("p", { class: "none" }, cals ? "Nothing else today." : "Your events can show here."),
      data.problem && h("p", { class: "none" }, data.problem),
      h("div", { class: "row wide" }, h("button", { class: cals ? "plain" : "go", onclick: () => openSettings("calendar") }, cals ? "Change calendars" : "Add your calendar"))
    ].flat();
  }
  const outside = (url) => window.open(url, "_blank", "noopener");
  function pagesView() {
    const only = data?.study?.on && !data.study.paused, groups = /* @__PURE__ */ new Map(), known = new Set(pages.map((p) => p.url));
    for (const p of pages) groups.set(p.group, [...groups.get(p.group) ?? [], { ...p, go: () => ask("POST", "/pages", { open: p.url }).catch((e) => failed(e.message)) }]);
    const sites = (data?.settings.sites ?? []).filter((x) => !known.has(x.url)).map((x) => ({ ...x, host: x.url.replace(/^https?:\/\/(?:www\.)?/, "").replace(/\/.*$/, ""), closed: only && data.study.blocking && !x.study, go: () => outside(x.url) }));
    if (sites.length) groups.set("Sites", [...groups.get("Sites") ?? [], ...sites]);
    const url = h("input", { class: "field", placeholder: "Paste an address", "aria-label": "Address of a new page", autocomplete: "off", spellcheck: "false" });
    return [
      head("Pages"),
      groups.size ? [...groups].map(([name, all]) => h("section", {}, h("h3", {}, name), h("div", { class: "rows" }, all.map((p) => h("button", { disabled: Boolean(p.closed), title: p.url, onclick: p.go }, h("b", {}, p.name), h("small", {}, p.closed ? "After studying" : p.host)))))) : h("p", { class: "none" }, "Nothing here yet."),
      h("form", { class: "add", onsubmit: async (e) => {
        e.preventDefault();
        if (!url.value.trim()) return;
        try {
          pages = (await ask("POST", "/pages", { add: url.value })).pages;
          kept.set("pages", pages);
          drawDoors();
          drawSide(true);
          panel.querySelector(".add input").focus();
        } catch (x) {
          failed(x.message);
        }
      } }, url, h("button", { class: "plain" }, "Add")),
      h("p", { class: "wrong", role: "status" }),
      h("div", { class: "row wide" }, h("button", { class: "plain", onclick: () => ask("POST", "/apps", { start: "@pages" }).catch((e) => failed(e.message)) }, "Name and sort"), h("button", { class: "plain", onclick: () => openSettings("sites") }, "Change sites"))
    ].flat();
  }
  let installed = [], mine = [], looking = "";
  async function readApps() {
    try {
      const [all, own] = await Promise.all([apps(), ask("GET", "/apps").catch(() => ({ apps: [] }))]);
      installed = all.sort((a, b) => a.name.localeCompare(b.name, void 0, { sensitivity: "base" }));
      mine = own.apps.filter((a) => !a.inKula);
      drawDoors();
      fillApps();
    } catch (e) {
      failed(e.message ?? "The list of apps couldn't be read.");
    }
  }
  const letter = (name) => {
    const c = name.trim().normalize("NFD").charAt(0).toUpperCase();
    return /[A-Z]/.test(c) ? c : "0 to 9";
  };
  const appList = h("div", { class: "apps" });
  function fillApps() {
    const q = looking.trim().toLowerCase(), fits = (a) => !q || a.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || a.name.toLowerCase().includes(q), groups = /* @__PURE__ */ new Map();
    const own = mine.filter(fits);
    if (own.length) groups.set("Yours", own.map((a) => [a, () => ask("POST", "/apps", { start: a.rel })]));
    for (const a of installed.filter(fits)) {
      const l = letter(a.name);
      groups.set(l, [...groups.get(l) ?? [], [a, () => toApp(a)]]);
    }
    appList.replaceChildren(...groups.size ? [...groups].map(([l, all]) => h("section", {}, h("h3", {}, l), h("div", { class: "rows" }, all.map(([a, open_]) => h("button", { onclick: () => Promise.resolve(open_()).catch((e) => failed(e.message ?? "That app didn't open.")) }, h("b", {}, a.name)))))) : [h("p", { class: "none" }, installed.length ? "No app by that name." : "One moment")]);
  }
  function appsView() {
    looking = "";
    const find = h("input", { class: "field", placeholder: "Find an app", "aria-label": "Find an app", autocomplete: "off", spellcheck: "false", oninput: () => {
      looking = find.value;
      fillApps();
    }, onkeydown: (e) => {
      if (e.key === "Enter") appList.querySelector("button")?.click();
    } });
    fillApps();
    readApps();
    return [h("div", { class: "top" }, head("Apps"), find, h("p", { class: "wrong", role: "status" })), appList];
  }
  function nextUp() {
    const e = data.events.find((x) => !x.allDay && x.to > Date.now()), { exam } = data;
    if (e) return e.from <= Date.now() ? `Now, ${e.title}` : `${e.title}, ${timeOf(e.start).replace(/ [AP]M$/, "")}`;
    if (exam) return exam.days === 0 ? exam.title : exam.days === 1 ? `Tomorrow, ${exam.title}` : `${exam.title}, ${exam.days} days`;
    return data.settings.calendars.length ? "Nothing else" : "Add your calendar";
  }
  function drawDoors() {
    if (!data) return;
    const n = open().length, names = [.../* @__PURE__ */ new Set([...pages.map((p) => p.name), ...data.settings.sites.map((x) => x.name)])], asks = (data.jobs ?? []).includes("needs-you");
    const say = {
      plan: n > 1 ? `${n - 1} more after this` : n ? "Nothing after this" : data.plan.length ? "All done" : "Not planned yet",
      today: nextUp(),
      pages: names.length ? names.slice(0, apps ? 2 : 3).join(", ") : "Add your pages",
      apps: installed.length ? `${installed.length} installed` : "All of them",
      memo: asks && !data.study?.on ? "Claude has a question" : data.waiting && !data.study?.on ? `${data.waiting} to sort` : "Write it down"
    };
    for (const b of doors.children) {
      const key = b.dataset.door, here = view === key && page.classList.contains("open");
      b.lastChild.textContent = say[key];
      b.setAttribute("aria-expanded", String(here));
    }
  }
  function drawSide(force) {
    if (!data || !page.classList.contains("open") || !["plan", "today", "pages"].includes(view) || back) return;
    const at = /* @__PURE__ */ new Date(), now_ = JSON.stringify([view, planning?.day, data.plan, data.events, data.exam, data.problem, view === "today" && [at.getHours(), at.getMinutes()], view === "pages" && pages, data.settings, data.study?.on, data.study?.paused, data.study?.blocking]);
    if (!force && (now_ === shownSide || planning || /INPUT|TEXTAREA/.test(document.activeElement?.tagName) && panel.contains(document.activeElement))) return;
    shownSide = now_;
    const top = panel.scrollTop, held = panel.contains(document.activeElement) ? document.activeElement.textContent : "";
    panel.replaceChildren(...{ plan: planView, today: todayView, pages: pagesView }[view]().filter(Boolean));
    panel.scrollTop = top;
    if (held) [...panel.querySelectorAll("button")].find((b) => b.textContent === held)?.focus();
  }
  function go(key) {
    if (!data || isNew()) return;
    if (key === "settings") return openSettings("sites");
    if (key !== "plan") planning = null;
    const fresh = () => {
      view = key;
      back = null;
      shownSide = "";
      page.classList.add("open");
      if (key === "memo") panel.replaceChildren(head("Memo"), memoView);
      else if (key === "apps") panel.replaceChildren(...appsView());
      else drawSide(true);
      panel.scrollTop = 0;
      drawDoors();
    };
    fresh();
    if (key === "memo") memo.start();
    if (key === "apps") panel.querySelector("input").focus();
  }
  function from(key, act) {
    back = key;
    act();
  }
  const failed = (text) => {
    const w = panel.querySelector(".wrong, .said-plan");
    if (w) w.textContent = text;
    else note(text);
  };
  const DAY = 864e5;
  function drift(s) {
    if (!s) return "";
    if (s.on) return s.problem && (Date.now() - s.since > 36e5 || !s.last || /Connect again/.test(s.problem)) ? "Not in step with your phone" : "";
    return s.last && Date.now() - s.last > DAY ? `Your phone last matched on ${new Date(s.last).toLocaleDateString("en-US", { month: "long", day: "numeric" })}` : "";
  }
  function draw() {
    apart.textContent = data?.study?.on ? "" : drift(data?.sync);
    apart.hidden = !apart.textContent;
    drawNow();
    drawDoors();
    drawSide();
    wait.textContent = data?.waiting ? `${data.waiting} in your Inbox` : "Inbox";
    const n = (s) => (data?.jobs ?? []).filter((x) => x === s).length;
    const asks = n("needs-you"), over = n("finished") + n("failed"), busy = n("working") + n("waiting");
    jobs.hidden = !(asks || over || busy);
    jobs.textContent = asks ? "Claude has a question" : over ? `${over} from Claude` : "Claude is working";
  }
  let back = null;
  function show(...inside) {
    panel.replaceChildren(...inside);
    page.classList.add("open");
    panel.scrollTop = 0;
    drawDoors();
  }
  function close() {
    if (!page.classList.contains("open")) return;
    const had = view;
    page.classList.remove("open");
    view = "";
    back = null;
    planning = null;
    drawDoors();
    if (panel.contains(document.activeElement)) doors.querySelector(`[data-door="${had}"]`)?.focus({ preventScroll: true });
  }
  const head = (title) => {
    const to = back;
    return h("div", { class: "head" }, h("h2", {}, title), to ? h("button", { class: "plain", onclick: () => go(to) }, "Back") : h("button", { class: "plain", onclick: close }, "Close"));
  };
  const openInbox = () => inboxSheet({ show, head, panel, changed: load, failed: note });
  let jobsOpen = 0;
  async function openJobs() {
    let got;
    try {
      got = await ask("GET", "/tasks");
    } catch (e) {
      return note(e.message);
    }
    const list = h("section", { class: "answers" });
    const wrong = h("p", { class: "wrong", role: "status" });
    const mine2 = ++jobsOpen;
    let shown = "";
    const drafts = /* @__PURE__ */ new Map();
    async function act(e, what, rel, words2) {
      e?.target.closest(".job").querySelectorAll("button").forEach((b) => {
        b.disabled = true;
      });
      try {
        got = await ask("POST", "/tasks", { do: what, rel, words: words2 });
        wrong.textContent = "";
        drafts.delete(rel);
        load();
      } catch (x) {
        wrong.textContent = x.message;
      }
      shown = "";
      ease(() => fill(true));
    }
    const SAYS = { waiting: "Waiting its turn", working: "Working on it", "needs-you": "Has a question", finished: "Finished", failed: "Didn't work" };
    const order = ["needs-you", "finished", "failed", "working", "waiting"];
    function job(t) {
      const reply = h("textarea", { class: "field", rows: 2, "aria-label": "Your answer", placeholder: "Your answer", value: drafts.get(t.rel) ?? "", oninput: () => drafts.set(t.rel, reply.value) });
      const away = h("button", { class: "quiet", onclick: (e) => act(e, "away", t.rel) }, t.status === "working" || t.status === "waiting" ? "Stop" : "Put away");
      return h(
        "article",
        { class: "job" },
        h("small", {}, SAYS[t.status]),
        h("h3", {}, t.words),
        t.problem && h("p", {}, t.problem),
        t.question && h("p", {}, t.question),
        t.question && reply,
        t.answer && h("div", { class: "answer" }, prose(t.answer)),
        h(
          "div",
          { class: "row" },
          t.question && h("button", { class: "go", onclick: (e) => reply.value.trim() ? act(e, "reply", t.rel, reply.value) : reply.focus() }, "Send"),
          t.status === "failed" && h("button", { class: "plain", onclick: (e) => act(e, "again", t.rel) }, "Try again"),
          t.result && h("button", { class: "plain", onclick: () => ask("POST", "/open", { rel: t.result }).catch((x) => {
            wrong.textContent = x.message;
          }) }, "Open the note"),
          away
        )
      );
    }
    function fill(force) {
      const now2 = JSON.stringify(got.tasks);
      if (!force && (now2 === shown || document.activeElement?.tagName === "TEXTAREA" && list.contains(document.activeElement))) return;
      shown = now2;
      list.replaceChildren(...got.tasks.length ? [...got.tasks].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)).map(job) : [h("p", {}, "Nothing here. Write \u201CAsk Claude to\u2026\u201D in Memo.")]);
    }
    fill();
    show(head("Claude"), wrong, list);
    panel.querySelector("button").focus();
    const timer = setInterval(async () => {
      if (mine2 !== jobsOpen || !page.classList.contains("open") || !list.isConnected) return clearInterval(timer);
      if (document.visibilityState !== "visible" || !got.tasks.some((t) => ["waiting", "working"].includes(t.status))) return;
      try {
        got = await ask("GET", "/tasks");
        fill();
      } catch {
      }
    }, 4e3);
  }
  function openSettings(where) {
    if (!data) return;
    back = view && !back ? view : back;
    let list = data.settings.sites.map((s) => ({ ...s }));
    const wrong = {};
    const say = (at, text) => {
      wrong[at].textContent = text;
    };
    async function put(at, want) {
      try {
        data = { ...data, settings: (await ask("PUT", "/settings", want)).settings };
        kept.set("today", data);
        say(at, "");
        draw();
        return true;
      } catch (e) {
        say(at, e.message);
        return false;
      }
    }
    for (const at of ["you", "sites", "calendar", "phone", "files"]) wrong[at] = h("p", { class: "wrong", role: "status" });
    const rows = h("div", {});
    async function saveSites(next) {
      if (!await put("sites", { sites: next })) return false;
      list = data.settings.sites.map((s) => ({ ...s }));
      return true;
    }
    function fillSites(focus) {
      rows.replaceChildren(...list.map((s, i) => {
        const change = (what) => async (e) => {
          if (e.target.value.trim() === s[what]) return;
          if (await saveSites(list.map((x, n) => n === i ? { ...x, [what]: e.target.value } : x))) fillSites();
        };
        const move = (by) => async () => {
          const next = [...list];
          [next[i], next[i + by]] = [next[i + by], next[i]];
          if (await saveSites(next)) ease(() => fillSites([i + by, by]));
        };
        return h(
          "div",
          { class: "site" },
          h("input", { value: s.name, "aria-label": "Name", onchange: change("name") }),
          h("input", { value: s.url, "aria-label": `Address of ${s.name}`, onchange: change("url") }),
          h(
            "div",
            {},
            h("button", { class: "allow", "aria-pressed": String(Boolean(s.study)), title: s.study ? "Open while you study" : "Closed while you study", onclick: async () => {
              if (await saveSites(list.map((x, n) => n === i ? { ...x, study: !x.study } : x))) fillSites();
            } }, "Study"),
            h("button", { "aria-label": `Move ${s.name} earlier`, title: "Earlier", disabled: i === 0, onclick: move(-1) }, "\u2191"),
            h("button", { "aria-label": `Move ${s.name} later`, title: "Later", disabled: i === list.length - 1, onclick: move(1) }, "\u2193"),
            h("button", { "aria-label": `Remove ${s.name}`, title: "Remove", onclick: async () => {
              if (await saveSites(list.filter((_, n) => n !== i))) ease(() => fillSites());
            } }, "\xD7")
          )
        );
      }));
      if (focus) {
        const b = rows.children[focus[0]]?.querySelectorAll("button:not(.allow)");
        (b?.[focus[1] < 0 ? 0 : 1].disabled ? b[focus[1] < 0 ? 1 : 0] : b?.[focus[1] < 0 ? 0 : 1])?.focus();
      }
    }
    fillSites();
    const forStudy = h("div", {});
    async function fillApps2() {
      const { apps: apps2 } = await ask("GET", "/apps").catch(() => ({ apps: [] }));
      const can = apps2.filter((a) => !a.inKula), now2 = data.app?.rel ?? "none";
      if (can.length) forStudy.replaceChildren(h("p", {}, "Opens beside you while you study"), h("div", { class: "row" }, [...can, { rel: "none", name: "Nothing" }].map((a) => h("button", { class: "allow", "aria-pressed": String(a.rel === now2), onclick: async () => {
        if (await put("sites", { studyApp: a.rel })) {
          await load();
          fillApps2();
        }
      } }, a.name))));
    }
    fillApps2();
    const inChrome = h("div", {});
    async function fillChrome() {
      const { there, folder: folder2 } = await ask("GET", "/chrome").catch(() => ({}));
      if (!folder2 || !inChrome.isConnected && inChrome.childElementCount) return;
      if (there) return inChrome.replaceChildren(h("p", { class: "none" }, "Chrome is connected."));
      if (data.canBlock) return inChrome.replaceChildren(h("p", { class: "none" }, "Sites close while Chrome is open with Ondah in it."));
      const copy = (text, label) => h("button", { class: "plain", onclick: async (e) => {
        try {
          await navigator.clipboard.writeText(text);
          e.target.textContent = "Copied";
        } catch {
          e.target.replaceWith(h("span", {}, text));
        }
      } }, label);
      inChrome.replaceChildren(
        h("p", {}, "To close other sites and sort your tabs, add Ondah to Chrome once:"),
        h("ol", { class: "steps" }, h("li", {}, "Paste this address in Chrome. ", copy("chrome://extensions", "Copy address")), h("li", {}, "Turn on Developer mode, at the top right, and leave it on."), h("li", {}, "Choose Load unpacked, and paste this folder at the top of the window. ", copy(folder2, "Copy folder")))
      );
    }
    fillChrome();
    const watch = setInterval(() => {
      if (!inChrome.isConnected) clearInterval(watch);
      else if (!inChrome.querySelector(".none")) ask("GET", "/chrome").then((c) => {
        if (c.there) {
          data.canBlock = true;
          fillChrome();
        }
      }, () => {
      });
    }, 4e3);
    const address = h("input", { class: "field", placeholder: "canvas.edu", "aria-label": "Address of a new site", autocomplete: "off" });
    const addSite = h("form", { class: "add", onsubmit: async (e) => {
      e.preventDefault();
      if (!address.value.trim()) return;
      if (await saveSites([...list, { url: address.value }])) {
        address.value = "";
        ease(() => fillSites());
        address.focus();
      }
    } }, address, h("button", { class: "plain" }, "Add"));
    const cals = h("div", {});
    const fillCals = () => cals.replaceChildren(...data.settings.calendars.map((c) => h("div", { class: "add" }, h("span", {}, c.from), h("button", { class: "quiet", onclick: async () => {
      if (await put("calendar", { dropCalendar: c.id })) {
        fillCals();
        load();
      }
    } }, "Remove"))));
    fillCals();
    const link = h("input", { class: "field", type: "password", placeholder: "Paste its private link", "aria-label": "Private calendar link", autocomplete: "off" });
    const addCal = h("form", { class: "add", onsubmit: async (e) => {
      e.preventDefault();
      if (!link.value.trim()) return;
      if (await put("calendar", { addCalendar: link.value })) {
        link.value = "";
        fillCals();
        await load();
      }
    } }, link, h("button", { class: "plain" }, "Add"));
    const field = (label, name, at) => h("label", {}, h("p", {}, label), h("input", { class: "field", value: data.settings[name], onchange: (e) => put(at, { [name]: e.target.value }).then(load) }));
    const looks = h("div", {});
    const fillLooks = () => {
      const dark = matchMedia("(prefers-color-scheme: dark)").matches;
      looks.replaceChildren(h("p", {}, "Light or dark, for all of Windows"), h("div", { class: "row" }, [["Light", false], ["Dark", true]].map(([name, d]) => h("button", { class: "allow", "aria-pressed": String(d === dark), onclick: async () => {
        try {
          await ask("POST", "/look", { dark: d });
          say("you", "");
          setTimeout(fillLooks, 700);
        } catch (e) {
          say("you", e.message);
        }
      } }, name))));
    };
    fillLooks();
    const phone = h("div", {});
    async function pair(e, body) {
      e.preventDefault();
      for (const b of phone.querySelectorAll("button")) b.disabled = true;
      say("phone", body.do === "pair" ? "Connecting" : "");
      try {
        const { sync } = await ask("POST", "/sync", body);
        data = { ...data, sync };
        say("phone", "");
      } catch (x) {
        say("phone", x.message);
      }
      fillPhone();
      draw();
    }
    function fillPhone() {
      const s = data.sync ?? { on: false };
      const when = (t) => Date.now() - t < 12e4 ? "just now" : new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      if (s.on) return phone.replaceChildren(
        h("p", { class: "none" }, s.problem || s.last ? `In step. Last checked ${when(s.last)}.` : "Connected. Comparing your notes for the first time."),
        h("div", { class: "row" }, h("button", { class: "plain", onclick: (e) => pair(e, { do: "now" }) }, "Check now"), h("button", { class: "quiet", onclick: (e) => pair(e, { do: "stop" }) }, "Stop"))
      );
      const code = h("textarea", { class: "field code", rows: 3, placeholder: "Paste the code from Kula", "aria-label": "Code from Kula", autocomplete: "off", spellcheck: "false" });
      phone.replaceChildren(...[
        s.problem && h("p", { class: "none" }, s.problem),
        s.elsewhere && h("p", { class: "none" }, `Kula syncs another folder: ${s.elsewhere}`),
        h("form", { class: "add", onsubmit: (e) => code.value.trim() ? pair(e, { do: "pair", code: code.value }) : e.preventDefault() }, code, h("button", { class: "plain" }, "Connect"))
      ].filter(Boolean));
    }
    fillPhone();
    const folders = h("div", {}), known = h("p", { class: "none" });
    async function fillFolders(body) {
      let got;
      try {
        got = body ? await ask("POST", "/places", body) : await ask("GET", "/places");
        say("files", "");
      } catch (e) {
        say("files", e.message);
        return false;
      }
      const n = (x) => x.toLocaleString("en-US"), s = got.state;
      known.textContent = s.files ? `Knows ${n(s.files)} files.${s.left ? ` ${n(s.left)} are still to be read.` : ""}${s.scans ? ` ${n(s.scans)} scans wait for Organizer.` : ""}` : "Your files haven't been looked through yet.";
      folders.replaceChildren(h("div", { class: "row" }, got.places.map((p) => h("button", { class: "allow", title: p.path, "aria-pressed": String(p.on), onclick: () => fillFolders(p.own ? { remove: p.path } : { path: p.path, on: !p.on }) }, p.name))));
      return true;
    }
    fillFolders();
    const folder = h("input", { class: "field", placeholder: "C:\\Projects", "aria-label": "Another folder", autocomplete: "off", spellcheck: "false" });
    const addFolder = h("form", { class: "add", onsubmit: async (e) => {
      e.preventDefault();
      if (folder.value.trim() && await fillFolders({ add: folder.value })) folder.value = "";
    } }, folder, h("button", { class: "plain" }, "Add"));
    show(
      head("Settings"),
      h(
        "section",
        { id: "sites" },
        h("h3", {}, "Your sites"),
        h("p", {}, "Mark the ones you need while studying. The rest of the web closes until you are done."),
        rows,
        addSite,
        wrong.sites,
        inChrome,
        field("Minutes in one session", "studyMinutes", "sites"),
        forStudy
      ),
      h("section", { id: "calendar" }, h("h3", {}, "Your calendars"), h("p", {}, "In Google Calendar: Settings, pick a calendar, then \u201CSecret address in iCal format\u201D. The link stays on this laptop, and Ondah only reads from it."), cals, addCal, wrong.calendar, field("Count the days to events with this word", "examWord", "calendar")),
      h("section", { id: "phone" }, h("h3", {}, "Your phone"), h("p", {}, "Keep, your to-dos, the Inbox, To read, your day plan and Claude\u2019s answers stay the same on both, even when Kula is closed. In Kula: Settings, \u201CPair phone or another computer\u201D, then \u201CCopy pairing text\u201D. Treat that code like a password."), phone, wrong.phone),
      h("section", { id: "files" }, h("h3", {}, "Where Find looks"), h("p", {}, "Names and the words inside, scans too. It all stays on this laptop. Files that are only in OneDrive\u2019s cloud are found by name."), folders, addFolder, wrong.files, known),
      h(
        "section",
        { id: "you" },
        h("h3", {}, "You"),
        field("Name in the greeting", "name", "you"),
        looks,
        wrong.you,
        h("button", { class: "quiet again", onclick: async () => {
          if (await put("you", { welcomed: false })) {
            first.again();
            close();
            drawNow(true);
          }
        } }, "Ask me the first questions again")
      )
    );
    (where === "calendar" ? link : address).focus({ preventScroll: true });
    if (where !== "sites") panel.querySelector(`#${where}`).scrollIntoView();
    if (where === "phone") phone.querySelector("textarea, button")?.focus({ preventScroll: true });
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (view === "memo" && !back && memo.checking) memo.back();
      else if (back && page.classList.contains("open")) go(back);
      else close();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") load();
  });
  window.addEventListener("focus", () => load());
  setInterval(() => {
    if (document.visibilityState === "visible") load();
  }, 6e4);
  if (data) draw();
  load();
  if (apps) readApps();
  return { load, go };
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
var settingsOf = () => invoke2(SeelenCommand.StateGetSettings);
var WM = "@seelen/window-manager";
var reach = {
  async open() {
    const [windows, items, settings] = await Promise.all([invoke2(SeelenCommand.GetUserAppWindows), invoke2(SeelenCommand.GetStartMenuItems), settingsOf()]);
    const apps = /* @__PURE__ */ new Map();
    for (const i of items) {
      const name = i.display_name ?? i.displayName;
      if (name && !apps.has(name) && !/^uninstall\b/i.test(name)) apps.set(name, { name, path: i.umid ? `shell:AppsFolder\\${i.umid}` : i.path });
    }
    return { windows: [...windows].sort((a, b) => b.lastForegroundAt - a.lastForegroundAt), apps: [...apps.values()], tidy: Boolean(settings.byWidget?.[WM]?.enabled) };
  },
  toWindow: (id) => invoke2(SeelenCommand.WegToggleWindowState, { id, wasFocused: false }),
  toApp: (app) => invoke2(SeelenCommand.OpenFile, { path: app.path }),
  runWindows: (program) => {
    const [p, ...args] = program.split(" ");
    return invoke2(SeelenCommand.Run, { program: p, args: args.length ? args.join(" ") : null, workingDir: null, elevated: false });
  },
  toSite: (url) => void window.open(url, "_blank", "noopener"),
  toSpace: (id) => invoke2(SeelenCommand.SwitchWorkspace, { workspaceId: id }),
  close: (id) => invoke2(SeelenCommand.WegCloseApp, { id }),
  showHome: () => invoke2(SeelenCommand.ShowDesktop),
  /** Home, with one of its views open. */
  async homeAt(view) {
    await invoke2(SeelenCommand.ShowDesktop);
    await invoke2(SeelenCommand.TriggerWidget, { payload: { id: "@ondah/home", customArgs: { view } } });
  },
  quit: () => invoke2(SeelenCommand.AppExit),
  memo: (text) => invoke2(SeelenCommand.TriggerWidget, { payload: { id: "@ondah/memo", customArgs: { text } } }),
  /** Goes to the space called AI, made the first time, and opens T3 Code there. */
  async ai(app, open) {
    const [desk, monitors2] = await Promise.all([spaces(), invoke2(SeelenCommand.SystemGetMonitors)]);
    const there = desk.flatMap((m) => m.all).find((w) => w.name === "AI");
    if (there) await invoke2(SeelenCommand.SwitchWorkspace, { workspaceId: there.id });
    else {
      const made = await invoke2(SeelenCommand.CreateWorkspace, { monitorId: primary(monitors2).id });
      await invoke2(SeelenCommand.RenameWorkspace, { workspaceId: made, name: "AI" });
    }
    if (open) await reach.toWindow(open.id);
    else if (app) await reach.toApp(app);
  },
  /** Turns Seelen's own window manager on, and off again. */
  async tidy() {
    const settings = await settingsOf();
    settings.byWidget[WM] = { ...settings.byWidget[WM], enabled: !settings.byWidget[WM]?.enabled };
    await invoke2(SeelenCommand.StateWriteSettings, { settings });
  }
};
async function onDesktop(start) {
  const screen = start({ poke, apps: async () => (await reach.open()).apps, toApp: reach.toApp });
  const widget = Widget.self;
  widget.onTrigger(({ customArgs } = {}) => {
    screen.load();
    if (customArgs?.view) screen.go(customArgs.view);
  });
  await widget.init({ saveAndRestoreLastRect: false });
  const fill = async (all) => {
    const m = primary(all);
    if (m) await widget.setPosition(m.rect);
  };
  await fill(await invoke2(SeelenCommand.SystemGetMonitors));
  await widget.window.setFocusable(true).catch(console.error);
  await widget.ready();
  subscribe(SeelenEvent.SystemMonitorsChanged, ({ payload }) => fill(payload)).catch(console.error);
}
var turn = Promise.resolve();
var spaces = async () => Object.entries((await invoke2(SeelenCommand.StateGetVirtualDesktops)).monitors).map(([id, m]) => ({ id, active: m.active_workspace ?? m.activeWorkspace, all: m.workspaces.flat() }));

// screens/home-main.js
onDesktop((place) => home(document.getElementById("ondah"), place));
