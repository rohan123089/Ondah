// The dock with few, many and far too many apps, in a plain browser: nothing cut short, nothing off the edge.
//   npm run build && node tools/dock.mjs <picture folder> [only-measure]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const [, , out, only] = process.argv, root = path.resolve(import.meta.dirname, "..");
fs.mkdirSync(out, { recursive: true });
const js = (await build({ stdin: { contents: `import { edge } from "./screens/edge.js"; window.did = []; const place = new Proxy({}, { get: (_, k) => (...a) => { window.did.push([k, a[0]?.name ?? a[0]]); return Promise.resolve(k === "pages" ? { pages: [] } : k === "speed" ? { there: false, after: 0, alone: [], slowed: [] } : null); } }); window.screen1 = edge(document.getElementById("ondah"), place);`, resolveDir: root }, bundle: true, write: false, format: "esm", define: { IN_SEELEN: "false" } })).outputFiles[0].text;
const css = fs.readFileSync(path.join(root, "dist/widgets/ondah-edge/index.css"), "utf8");
const NAMES = ["Google Chrome", "Antigravity", "Obsidian", "Financial Tracker", "File Explorer", "Notion", "Kula", "Spotify", "Claude", "Anki", "Visual Studio Code", "WhatsApp", "Microsoft Word", "Microsoft PowerPoint", "Calculator", "Organizer", "Terminal", "Zoom Workplace", "Snipping Tool", "Settings"];
const OPEN = new Set([0, 6, 7, 8, 12, 15, 18]);
const state = (n, song) => ({ focused: "w8", items: { left: [], right: [], center: NAMES.slice(0, n).map((displayName, i) => ({ type: "AppOrFile", id: `${i}`, displayName, path: `C:\\${i}.exe`, umid: null, pinned: true })) },
  windows: NAMES.slice(0, n).flatMap((appName, i) => (OPEN.has(i) ? [{ id: `w${i}`, title: appName, appName, umid: null, process: { path: `C:\\${i}.exe` }, lastForegroundAt: i, attention: "None" }] : [])),
  players: song ? [{ umid: "s", title: song, author: song === "Spotify" ? "" : "Somebody with a long name", owner: { name: "Spotify" }, playing: false, default: true, availableControls: { previous: true, next: false } }] : [] });
const browser = await chromium.launch(), problems = [];
for (const [name, width, n, song, scheme] of [["nine", 1536, 9, "Spotify", "dark"], ["nine-small", 1280, 9, "A rather long song name that has to be cut", "light"], ["full", 1536, 20, "A rather long song name that has to be cut", "dark"], ["full-light", 1280, 20, "Spotify", "light"], ["tiny", 800, 20, "Spotify", "dark"]]) {
  const p = await browser.newPage({ viewport: { width, height: 520 }, colorScheme: scheme, deviceScaleFactor: 2 });
  p.on("pageerror", (e) => problems.push(e.stack));
  await p.setContent(`<style>${css} html{background:${scheme === "dark" ? "#101114" : "#fff"} !important}</style><div id="ondah"></div>`);
  await p.addScriptTag({ type: "module", content: js });
  const at = async (x, y, ms = 750) => { await p.evaluate(([x, y]) => window.screen1.mouse(x, y), [x, y]); await p.waitForTimeout(ms); };
  await p.evaluate((s) => window.screen1.set(s), state(n, song)); await p.waitForTimeout(150); await at(width / 2, 519);
  const look = () => p.evaluate(() => { const d = document.querySelector(".dock").getBoundingClientRect(); return { left: d.left, right: d.right, most: innerWidth - 120, cut: [...document.querySelectorAll(".dock button:not(.song) > span")].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent), out: [...document.querySelector(".dock").children].filter((e) => e.getBoundingClientRect().right > d.right).length, names: [...document.querySelectorAll(".dock button")].map((b) => b.innerText || b.ariaLabel) }; });
  const a = await look(); console.log(name, width, JSON.stringify(a));
  await p.screenshot({ path: path.join(out, `dock-${name}.png`), clip: { x: 0, y: 400, width, height: 120 } });
  if (!only) {
    assert.deepEqual([a.cut, a.out], [[], 0], "every name is whole and inside"); assert.ok(a.right - a.left <= a.most + 1 && a.left >= 0);
    assert.ok(a.names.includes("Claude"), "the app in front always shows");
    const more = p.locator(".dock .rest"), some = await more.count();
    assert.equal(some, n > 9 ? 1 : 0, "the list is there only when it is needed");
    if (some) {
      const waiting = await p.locator(".others button").allInnerTexts();
      assert.equal(waiting.length, parseInt(await more.innerText(), 10)); assert.equal(await p.locator(".dock [data-app]:not(.rest)").count() + waiting.length, n, "no app is lost");
      const b = await more.boundingBox(); await at(b.x + b.width / 2, b.y + 20, 500); assert.equal(await p.locator(".others.on").count(), 1, "pointing opens it");
      await p.screenshot({ path: path.join(out, `dock-${name}-list.png`) });
      const l = await p.locator(".others").boundingBox(); assert.ok(l.x >= 0 && l.y >= 0 && l.x + l.width <= width);
      await at(l.x + 30, l.y + l.height + 5, 200); await at(l.x + 30, l.y + 30, 600); assert.equal(await p.locator(".others.on").count(), 1, "you can go up to it");
      await p.evaluate(() => { window.did.length = 0; }); const first = p.locator(".others button").first(), said = await first.innerText(); await first.click();
      assert.ok((await p.evaluate(() => window.did)).some(([k]) => k === "run" || k === "toWindow"), said); await p.waitForTimeout(400); assert.equal(await p.locator(".up, .others.on").count(), 0, "it goes away after a choice");
      await p.evaluate((s) => window.screen1.set(s), state(5, "")); await at(width / 2, 200); await at(width / 2, 519); assert.equal(await p.locator(".rest").count(), 0, "gone again when there is room");
    } else { await p.setViewportSize({ width: 800, height: 520 }); await p.waitForTimeout(150); assert.deepEqual((await look()).cut, []); assert.equal(await more.count(), 1, "a smaller screen sorts itself"); }
  }
  await p.close();
}
await browser.close(); assert.deepEqual(problems, []); console.log("ok");
