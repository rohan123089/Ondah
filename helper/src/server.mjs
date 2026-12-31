// Answers Ondah's screens. Reachable from this laptop only, and only with the key.
import http from "node:http";
import crypto from "node:crypto";
import { addDays, isDay, isoDay } from "./kula.mjs";
import { AGENTS, clear, parse, PLACES, todo } from "./memo.mjs";
import { Problem, Vault } from "./vault.mjs";
import { Calendars } from "./calendar.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { Guesses } from "./guess.mjs";
import { folder } from "./settings.mjs";
import { Study } from "./study.mjs";
import { Search } from "./search.mjs";
import { Programs } from "./programs.mjs";
import { Blocker } from "./blocker.mjs";
import { Tasks } from "./tasks.mjs";
import { isPage, read as article } from "./article.mjs";
import { getPage } from "./fetch-page.mjs";
import { Apps } from "./apps.mjs";
import { Chrome, chromeKey, closedTo, EXTENSION, within } from "./chrome.mjs";
import { changePages, isStudy, openTab, shownPages } from "./pages.mjs";
import { Library, places } from "./library.mjs";
import { Speed } from "./speed.mjs";
import { Drives } from "./drives.mjs";

const OURS = /^(?:https?:\/\/tauri\.localhost|tauri:\/\/localhost)$/;
const LIMIT = 200_000;

export function serve(settings, { pages = {}, calendars = new Calendars(), now = () => new Date(), blocker = new Blocker(), study = new Study(settings, blocker, now), programs = new Programs(), drives = new Drives(), updates = null, apps = null, speed = new Speed(settings), chrome = new Chrome(), version = "", library = new Library(), keeper = null, page = getPage, guesses = new Guesses(path.join(folder(), "suggested.json"), fs), claude = { there: false }, sync = { shown: { on: false, last: 0 }, soon() {} }, stop = () => {} } = {}) {
  study.chrome = chrome; study.changed = () => chrome.changed();
  let vault = null;
  const notes = () => {
    if (!settings.all.notes) throw new Problem("Ondah doesn't know where your notes are yet. Run install.ps1 again.", 503);
    return (vault ??= new Vault(settings.all.notes));
  };
  const tasks = new Tasks(claude, notes);
  apps ??= new Apps({ key: settings.all.key, notes: () => { notes(); return settings.all.notes; }, open: (f) => programs.open(f), show: (url) => programs.window(url), now, own: pages["/see/pages"] ? [{ rel: "@pages", name: "Pages", inKula: false, html: () => pages["/see/pages"], do: (at, body) => sorted(at, body) }] : [] });
  /** Assistants a memo can be sent to. A memo for any other waits in the Inbox. */
  const ready = () => (claude.there ? ["Claude"] : []);
  let search = null;

  // ---- Pages ----
  let before = null;
  async function lookAtPages() {
    const groups = shownPages(await notes().pages()), hosts = [...new Set(groups.filter((g) => isStudy(g.name)).flatMap((g) => g.pages.map((p) => p.host)))];
    if (JSON.stringify(hosts) !== JSON.stringify(settings.all.studyPages)) { await settings.change({ studyPages: hosts }); chrome.changed(); }
    const mine = groups.flatMap((g) => g.pages.map((p) => p.url)), only = closedTo(study), tabs = chrome.all, used = new Set();
    for (const g of groups) for (const p of g.pages) { const t = openTab(p.url, tabs, mine); p.open = Boolean(t); if (t) { used.add(t.id); if (t.own) p.title = t.title; } p.closed = Boolean(only && !within(p.host, only)); }
    return { groups, tabs: tabs.filter((t) => !used.has(t.id) && !/^(?:127\.0\.0\.1|.*localhost)$/.test(new URL(t.url).hostname)).map((t) => ({ title: t.title, url: t.url, host: new URL(t.url).hostname.replace(/^www\./, "") })).slice(0, 100) };
  }
  const listed = (look) => ({ pages: look.groups.flatMap((g) => g.pages.map((p) => ({ name: p.name, url: p.url, host: p.host, group: g.name, title: p.title ?? "", closed: Boolean(p.closed) }))).map((p, at) => ({ ...p, at })) });
  async function sorted(at, want) {
    if (at !== "/__ondah/pages") throw new Problem("Ondah doesn't know that.", 404);
    if (want.do === "open") {
      const mine = shownPages(await notes().pages()).flatMap((g) => g.pages), page = mine.find((p) => p.url === want.url), only = closedTo(study);
      if (!page) throw new Problem("That page is no longer here.", 404);
      if (only && !within(page.host, only)) throw new Problem(`${page.name} opens again when you are done studying.`);
      const t = openTab(page.url, chrome.all, mine.map((p) => p.url));
      if (!t || !(await chrome.go(t.id))) await programs.window(page.url);
    } else if (want.do === "undo") {
      const had = before; before = null;
      if (!had) throw new Problem("There is nothing to take back.");
      await notes().pages((t) => { if (t !== had.after) throw new Problem("Your note changed since, so it was left as it is."); return had.before; });
    } else if (want.do !== "look") {
      let was = null, next = null;
      await notes().pages((t) => (next = changePages(was = t, want)));
      before = was === null ? null : { before: was, after: next };
    }
    return lookAtPages();
  }
  const finder = () => { notes(); return (search ??= new Search(path.resolve(settings.all.notes))); };
  /** Memos already saved, so one sent again after a lost answer is not saved twice. */
  const saved = new Map();

  const answers = {
    async "GET /today"(_, q) {
      const today = isoDay(now());
      const day = q.get("day") ?? today;
      if (!isDay(day) || day < addDays(today, -7) || day > addDays(today, 60)) throw new Problem("That day can't be planned.", 400);
      const v = notes();
      const [plan, waiting, look] = await Promise.all([v.plan(day), v.waiting(), calendars.look(settings.all.calendars, settings.all.examWord, now())]);
      const ideas = await v.ideas(day);
      const { coming, names, ...shown } = look;
      let guess = null;
      // Only for a day without a plan. When a calendar couldn't be read, Home says that instead.
      if (day === today && !plan.length && !study.shown.on && !look.problem) {
        const todos = (await v.todos()).filter((t) => t.due).map((t) => ({ kind: "todo", title: t.title, day: t.due }));
        const events = coming.map((e) => ({ ...e, kind: "event", time: e.allDay ? "" : e.start }));
        guess = await guesses.today({ items: [...events, ...todos], calendars: names.map((name) => ({ name })), sawAll: names.length > 0, now: now(), clock });
      }
      // Nothing about Claude is shown while you study.
      const jobs = study.shown.on ? [] : (await v.tasks()).map((t) => t.status);
      if (jobs.includes("waiting")) tasks.kick();
      return { day, today, plan, ideas, waiting: waiting.length, ...shown, guess, jobs, sync: sync.shown, study: study.shown, canBlock: blocker.there || settings.all.chrome, app: await apps.forStudy(settings.all.studyApp).catch(() => null), settings: settings.shown };
    },
    async "PUT /today"({ day, items, was }) {
      if (!isDay(day ?? "") || !Array.isArray(items) || !Array.isArray(was)) throw new Problem("That plan can't be saved.", 400);
      return { plan: await notes().setPlan(day, items, was) };
    },
    /** Yes puts it first in the plan. Anything else makes room for your own. */
    async "POST /guess"({ key, answer }) {
      if (typeof key !== "string" || !["yes", "else"].includes(answer)) throw new Problem("Ondah doesn't know that.", 400);
      const today = isoDay(now());
      const first = await guesses.answer(today, key, answer);
      if (first === null) throw new Problem("There is a newer suggestion now.");
      return { plan: first ? await notes().setPlan(today, [{ text: first, slot: "first" }], []) : await notes().plan(today) };
    },

    /** Text comes back sorted into parts to check, unless it is one clear thing. Parts are saved as they are. */
    async "POST /memo"({ id, text, parts, late }) {
      if (typeof id !== "string" || !id || id.length > 80) throw new Problem("That memo has no name.", 400);
      if (saved.has(id)) return saved.get(id);
      const v = notes();
      const today = isoDay(now());
      const READY = ready();
      if (!parts) {
        if (typeof text !== "string" || !text.trim()) throw new Problem("Write something first.", 400);
        parts = parse(text.slice(0, 20_000), { today, ready: READY, notes: await v.notes() });
        // One that waited while the helper was off can't be asked about, so what isn't clear goes to the Inbox.
        if (!clear(parts, READY)) {
          if (!late) return { check: parts, ready: READY };
          parts = [{ text, place: "Keep", unsure: true }];
        }
      }
      if (!Array.isArray(parts) || parts.length > 40) throw new Problem("That memo is too long.", 400);
      const known = [...PLACES, ...AGENTS];
      const clean = parts.filter((p) => String(p?.text ?? "").trim());
      if (!clean.length || clean.some((p) => !known.includes(p.place))) throw new Problem("That memo can't be saved.", 400);
      const names = clean.some((p) => p.into) ? await v.notes() : [];
      const work = (async () => {
        const filed = [];
        for (const p of clean) {
          const into = p.into ? names.find((n) => n.rel === p.into.rel) ?? null : null;
          const f = await v.file({ text: String(p.text).trim(), place: p.place, unsure: p.unsure === true || Boolean(p.into && !into), into }, { now: now(), ready: READY });
          if (p.place === "Calendar") f.event = eventLink(todo(p.text, today), today);
          filed.push(f);
        }
        if (filed.some((f) => f.to === "Claude")) tasks.kick();
        return { filed };
      })();
      saved.set(id, work);
      work.catch(() => saved.delete(id));
      if (saved.size > 200) saved.delete(saved.keys().next().value);
      return work;
    },
    async "POST /memo/undo"({ cards }) {
      if (!Array.isArray(cards) || cards.length > 40) throw new Problem("There is nothing to take back.", 400);
      for (const c of cards) await notes().undo(String(c));
      await tasks.check();
      return {};
    },

    async "GET /devices"() { return { drives: await drives.list() }; },
    async "POST /devices"({ eject }) {
      if (typeof eject !== "string" || !(await drives.list()).some((d) => d.id === eject)) return { how: "gone" };
      return { how: await drives.eject(eject) };
    },

    async "GET /apps"() { return { apps: await apps.shown() }; },
    async "POST /apps"({ start }) { return apps.start(String(start)); },

    /** Everything the extension in Chrome may ask. */
    async "POST /chrome"(want) {
      if (!settings.all.chrome) await settings.change({ chrome: true });
      const state = () => ({ version, open: closedTo(study), task: study.shown.task ?? "", sites: settings.all.sites.map((s) => ({ name: s.name, host: new URL(s.url).hostname.replace(/^www\./, ""), study: s.study === true })).concat(settings.all.studyPages.map((host) => ({ name: "Study", host, study: true }))) });
      if (want.do === "allow") { await study.allow(String(want.host ?? "")); return state(); }
      if (want.do === "later") {
        const pages = (Array.isArray(want.tabs) ? want.tabs : []).slice(0, 400).filter((t) => /^https?:\/\/[^\s]+$/.test(t?.url)).map((t) => ({ url: t.url, title: String(t.title ?? "").slice(0, 200) }));
        if (pages.length) await notes().addReads(pages, now());
        return { saved: pages.map((p) => p.url) };
      }
      if (want.do) throw new Problem("Ondah doesn't know that.", 400);
      return chrome.ask(want, state);
    },
    async "GET /chrome"() { return { there: chrome.there, folder: path.join(folder(), "chrome") }; },
    async "GET /pages"() { return listed(await lookAtPages()); },
    async "POST /pages"({ open, add }) {
      if (add !== undefined) return listed(await sorted("/__ondah/pages", { do: "add", url: String(add), group: "Everyday" }));
      await sorted("/__ondah/pages", { do: "open", url: open }); return {};
    },
    async "POST /tabs"({ go }) { if (!(await chrome.go(go))) throw new Problem("Chrome didn't answer. The tab may be closed."); return {}; },

    async "GET /speed"() { return speed.shown; },
    async "POST /speed"({ do: what, idle, after, alone, path: file }) {
      if (what === "idle" && Array.isArray(idle)) return speed.idle(idle);
      if (what === "change") return speed.change({ after, alone });
      if (what === "end") return speed.end(file);
      throw new Problem("Ondah doesn't know that.", 400);
    },

    async "GET /read"() { return { items: (await notes().reads()).reverse() }; },
    async "POST /read"({ do: what, raw, url }) {
      const v = notes();
      if (what === "done" || what === "undone") { await v.finishRead(String(raw ?? ""), what === "done"); return {}; }
      if (what !== "open") throw new Problem("Ondah doesn't know that.", 400);
      const item = (await v.reads()).find((r) => r.url === url);
      if (!item) throw new Problem("That is no longer on your list.", 404);
      const had = await v.savedPage(url);
      if (had?.body) return had;
      if (!isPage(url)) return { why: "This is a video or a post, so there is no text to take out." };
      const got = await page(url);
      if (!got) return { why: "The site didn't give the page. It may be gone, or only for people who are signed in." };
      const a = article(got.text, got.url);
      if (!a.readable) return { why: "This page has too little text to read here. It may be a video, a list, or drawn by a script." };
      return v.savePage(url, { ...a, title: a.title || item.title }, now());
    },

    async "GET /update"() { return updates ? updates.shown() : { here: "", ready: null, busy: "", last: null }; },
    async "POST /update"({ do: what }) {
      if (!updates || !["check", "put"].includes(what)) throw new Problem("Ondah doesn't know that.", 400);
      if (what === "check") return updates.check();
      if (study.shown.on) throw new Problem("Finish studying first. The screen goes plain for a moment.");
      if (tasks.busy) throw new Problem("Claude is still working on something. Update when it's done.");
      return updates.apply();
    },

    async "GET /study"() { return study.shown; },
    async "POST /study"({ do: what, task }) { return study.do(what, { task, finish: (title, day) => notes().finish(title, day) }); },

    async "GET /pins"() { return { pins: await notes().pins(isoDay(now())) }; },
    async "GET /pins/find"(_, q) {
      const said = (q.get("q") ?? "").trim().toLowerCase();
      const on = new Set((await notes().pins(isoDay(now()))).map((p) => p.rel));
      return { notes: said.length < 2 ? [] : (await notes().notes()).filter((n) => n.name.toLowerCase().includes(said) && !on.has(n.rel)).slice(0, 4).map(({ rel, name }) => ({ rel, name })) };
    },
    async "POST /pins"({ do: what, rel, words, done }) {
      const v = notes();
      if (what === "new") await v.pin({ words }, now());
      else if (what === "pin") await v.pin({ rel: String(rel) }, now());
      else if (what === "unpin") await v.unpin(String(rel));
      else if (what === "tick") await v.tick(String(rel), String(words), done === true);
      else if (what === "add" && String(words ?? "").trim()) await v.addLine(String(rel), words);
      else throw new Problem("Ondah doesn't know that.", 400);
      return { pins: await v.pins(isoDay(now())) };
    },

    async "GET /find"(_, q) {
      // Plain words that are clearly a to-do: "call mum tomorrow at 5pm".
      const said = (q.get("q") ?? "").trim().slice(0, 300), today = isoDay(now()), parts = said.includes(" ") ? parse(said, { today, ready: [], notes: [] }) : [];
      const t = parts.length === 1 && ["To-do", "Calendar"].includes(parts[0].place) && !parts[0].unsure ? todo(parts[0].text, today) : null;
      return { todo: t && { text: parts[0].text, title: t.title, when: [t.due && (t.due === today ? "today" : t.due === addDays(today, 1) ? "tomorrow" : new Date(`${t.due}T12:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })), t.at && `at ${clock(t.at)}`].filter(Boolean).join(" ") }, study: study.shown.on, sites: settings.shown.sites, pages: (await lookAtPages().catch(() => ({ groups: [] }))).groups.flatMap((g) => g.pages.filter((p) => !p.closed).map((p) => ({ name: p.name, url: p.url, group: g.name }))), claude: claude.there, apps: await apps.shown().catch(() => []), tabs: chrome.tabs(study.shown.on ? closedTo(study) : null) };
    },
    /** By name: quick, so it can be asked at every key. */
    async "GET /names"(_, q) {
      const said = (q.get("q") ?? "").slice(0, 200), most = q.get("all") ? 60 : 8, { files, near, more } = await library.names(said, most);
      if (files.length || (await library.state()).files) return { files, near, more };
      // The first time, before the files were looked through, the notes can already be found.
      return { files: (await finder().find(said, most).catch(() => [])).filter((n) => !n.line).map((n) => ({ path: path.join(path.resolve(settings.all.notes), n.rel), name: path.basename(n.rel), folder: n.folder, dir: false, time: 0 })), more: false };
    },
    /** By what is inside, which may take a little longer. */
    async "GET /inside"(_, q) {
      const said = (q.get("q") ?? "").slice(0, 200), all = Boolean(q.get("all")), named = new Set((await library.names(said, 8)).files.map((f) => f.path));
      const state = await library.state();
      if (!state.files) return { inside: said.trim().length < 2 ? [] : (await finder().find(said, 8).catch(() => [])).filter((n) => n.line).map((n) => ({ path: path.join(path.resolve(settings.all.notes), n.rel), name: path.basename(n.rel), page: 1, scan: false, near: "", line: n.line })), more: false, state };
      return { ...(await library.inside(said, { most: all ? 60 : 8, skip: (p) => named.has(p) })), state };
    },
    async "GET /places"() { return { places: places(settings.all), state: await library.state() }; },
    async "POST /places"({ path: at, on, add, remove }) {
      const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase(), { lookOff, lookAlso } = settings.all;
      if (add !== undefined) {
        const p = String(add).trim().replace(/^"|"$/g, ""); let is = null; try { is = await fs.stat(p); } catch { /* not there */ }
        if (!path.isAbsolute(p) || !is?.isDirectory()) throw new Problem("That folder wasn't found. Copy its address from File Explorer.", 400);
        await settings.change({ lookAlso: [...lookAlso, p], lookOff: lookOff.filter((x) => !same(x, p)) });
      } else if (remove !== undefined) await settings.change({ lookAlso: lookAlso.filter((x) => !same(x, String(remove))) });
      else if (typeof at === "string") await settings.change({ lookOff: on ? lookOff.filter((x) => !same(x, at)) : [...lookOff, at] });
      keeper?.changed();
      return { places: places(settings.all), state: await library.state() };
    },
    async "POST /open"({ rel, path: file, show }) {
      if (typeof file === "string") {
        if (!(await library.has(file)) && !(await finder().has(path.relative(path.resolve(settings.all.notes), file).split(path.sep).join("/")).catch(() => false))) throw new Problem("That file is no longer there.");
        // A script would run, so its folder opens with it selected.
        try { await (show || /\.(?:bat|cmd|ps1|vbs|vbe|js|jse|wsf|reg|scr|com|hta)$/i.test(file) ? programs.show(file) : programs.open(file)); } catch { throw new Problem("That couldn't be opened."); }
        return {};
      }
      if (typeof rel !== "string" || !(await finder().has(rel))) throw new Problem("That file is no longer there.");
      try { await programs.open(path.join(path.resolve(settings.all.notes), rel)); } catch { throw new Problem("That couldn't be opened."); }
      return {};
    },
    /** Everything Ondah added goes away, so an exam program finds ordinary Windows. */
    async "POST /exam"() {
      if (study.shown.on) await study.do("leave");
      await blocker.off();
      await tasks.close();
      await sync.stop?.();
      await speed.wakeAll().catch(() => {});
      const left = await programs.examMode();
      setTimeout(stop, 1000);
      return { left };
    },

    async "GET /tasks"() { return { tasks: study.shown.on ? [] : await notes().shownTasks(), there: claude.there }; },
    async "POST /tasks"({ do: what, rel, words }) {
      if (!["reply", "again", "away"].includes(what)) throw new Problem("Ondah doesn't know that.", 400);
      if (what === "reply" && !String(words ?? "").trim()) throw new Problem("Write something first.", 400);
      await tasks.do(what, String(rel), words);
      return { tasks: await notes().shownTasks(), there: claude.there };
    },

    async "POST /sync"({ do: what, code }) {
      if (what === "pair") await sync.pair(String(code ?? "").slice(0, 5000));
      else if (what === "stop") await sync.unpair();
      else if (what === "now") await sync.now();
      else throw new Problem("Ondah doesn't know that.", 400);
      return { sync: sync.shown };
    },

    async "GET /inbox"() { return { ...(await notes().inbox(now())), ready: ready() }; },
    async "POST /inbox"({ card, place, into, words, labels, undo }) {
      const v = notes();
      let did = {};
      if (undo) await v.takeBack(String(undo));
      else {
        const r = await v.sort(String(card), place, { now: now(), ready: ready(), into: into ? String(into) : "", words: words ?? "", labels: Array.isArray(labels) ? labels : [] });
        did = { undo: r.undo, ...(r.left ? { left: r.left } : {}), ...(place === "Calendar" ? { event: eventLink(todo(r.words, isoDay(now())), isoDay(now())) } : {}) };
      }
      if (place === "Claude" || undo) tasks.kick();
      await tasks.check?.();
      return { ...did, ...(await v.inbox(now())), ready: ready() };
    },

    async "POST /look"({ dark }) { if (typeof dark !== "boolean") throw new Problem("Ondah doesn't know that.", 400); try { await programs.look(dark); } catch { throw new Problem("That couldn't be changed. It is in Windows Settings, under Personalization, Colors."); } return {}; },
    async "PUT /settings"(want) {
      delete want.notes; delete want.slowAfter; delete want.alone; // Only the installer says where the notes are.
      delete want.chrome; delete want.studyPages; delete want.lookOff; delete want.lookAlso;
      await settings.change(want);
      chrome.changed();
      return { settings: settings.shown };
    },
  };

  const key = Buffer.from(settings.all.key);
  const same = (given, k) => { const g = Buffer.from(String(given ?? "")); return g.length === k.length && crypto.timingSafeEqual(g, k); };
  const small = Buffer.from(chromeKey(settings.all.key)), knows = (given, at) => same(given, key) || (at === "/chrome" && same(given, small));

  const server = http.createServer(async (req, res) => {
    const send = (status, body, type = "application/json; charset=utf-8") => {
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
      res.end(type.startsWith("application/json") ? JSON.stringify(body) : body);
    };
    try {
      // A website can point its own name at this laptop. Only the real address is answered.
      if (!/^(?:127\.0\.0\.1|localhost):\d+$/.test(req.headers.host ?? "")) return send(403, { problem: "Not from here." });
      const origin = req.headers.origin;
      if (origin && OURS.test(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Headers", "x-ondah-key, content-type");
        res.setHeader("Access-Control-Allow-Methods", "GET, PUT, POST");
        res.setHeader("Access-Control-Allow-Private-Network", "true");
      } else if (origin && origin !== `http://${req.headers.host}` && !(origin === `chrome-extension://${EXTENSION}` && req.method === "POST" && req.url === "/chrome")) return send(403, { problem: "Not from here." });
      if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

      const url = new URL(req.url, "http://127.0.0.1");
      if (req.method === "GET" && pages[url.pathname]) {
        res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
        return send(200, pages[url.pathname], "text/html; charset=utf-8");
      }
      if (!knows(req.headers["x-ondah-key"], url.pathname)) return send(401, { problem: "Ondah's key is wrong. Run install.ps1 again." });
      const answer = answers[`${req.method} ${url.pathname}`];
      if (!answer) return send(404, { problem: "Ondah doesn't know that." });

      let body = "";
      if (req.method !== "GET") {
        req.setEncoding("utf8");
        for await (const piece of req) { body += piece; if (body.length > LIMIT) throw new Problem("That is too long.", 413); }
        try { body = JSON.parse(body); } catch { body = null; }
        if (!body || typeof body !== "object") throw new Problem("That couldn't be read.", 400);
      }
      send(200, await answer(body, url.searchParams));
    } catch (e) {
      if (!(e instanceof Problem)) console.error(e);
      if (!res.headersSent) send(e.status ?? 500, { problem: e instanceof Problem ? e.message : "Something went wrong while saving. Nothing was lost; try again." });
    }
  });
  server.pages = lookAtPages; server.library = library;
  server.tasks = tasks;
  server.apps = apps;
  return server;
}

const clock = (t) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

/** Opens a filled-in new event in Google Calendar. Nothing is added until you save it there. */
export function eventLink(t, today) {
  const at = (day, clock) => `${day.replaceAll("-", "")}T${clock.replace(":", "")}00`;
  const [h, m] = (t.at || "12:00").split(":").map(Number);
  const start = new Date(2000, 0, 1, h, m + 60);
  const late = start.getDate() !== 1;
  const day = t.due || today;
  const end = `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}`;
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: t.title, dates: `${at(day, t.at || "12:00")}/${at(late ? addDays(day, 1) : day, end)}` })}`;
}
