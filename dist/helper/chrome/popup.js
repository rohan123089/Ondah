import { ask } from "./helper.js";
import { h } from "./tools.js";
import { hostOf, oldTabs } from "./rules.js";

const main = document.querySelector("main");
let words = "", showing = false;
const tell = async (what) => { const r = await chrome.runtime.sendMessage({ do: what }); words = r.problem ?? (what === "sort" && !r.groups ? "They are already sorted." : ""); draw(); };

async function draw() {
  const { open, task, sites = [], sorted, ok = 0 } = await chrome.storage.session.get(null);
  if (Date.now() - ok > 60_000) return main.replaceChildren(h("h1", {}, "Ondah isn't running"), h("p", {}, "Your tabs stay as they are. Start Ondah and open this again."));
  if (open) return main.replaceChildren(h("h1", {}, "Studying"), h("p", {}, task), h("p", {}, "Tabs that aren't for studying are folded under Later. They come back when you press Done."));
  const old = oldTabs(await chrome.tabs.query({}), sites, (sorted ?? []).flatMap((s) => s.ids), Date.now());
  main.replaceChildren(...[h("h1", {}, "Your tabs"),
    h("div", { class: "row" }, h("button", { class: "go", onclick: () => tell("sort") }, "Sort them"), sorted && h("button", { onclick: () => tell("unsort") }, "Put them back")),
    old.length > 0 && h("section", {}, h("p", {}, `${old.length === 1 ? "One tab wasn't" : `${old.length} tabs weren't`} opened for three days.`),
      showing && h("ul", {}, old.map((t) => h("li", {}, h("b", {}, t.title), h("small", {}, hostOf(t.url))))),
      h("div", { class: "row" }, h("button", { class: "plain", onclick: () => away(old) }, "Save to To read and close"), h("button", { class: "quiet", onclick: () => { showing = !showing; draw(); } }, showing ? "Hide" : "Show"))),
    h("p", { class: "wrong", role: "status" }, words)].filter(Boolean));
}
async function away(old) {
  try {
    // A tab is closed only once its link is safely in your notes.
    const { saved } = await ask({ do: "later", tabs: old.map(({ title, url }) => ({ title, url })) });
    await chrome.tabs.remove(old.filter((t) => saved.includes(t.url)).map((t) => t.id));
    words = `Saved ${saved.length} to To read.`;
  } catch (e) { words = e.message; }
  draw();
}
draw();
