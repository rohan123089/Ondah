import { h } from "./tools.js";
import { hostOf } from "./rules.js";

const said = new URLSearchParams(location.hash.slice(1)), url = said.get("url") ?? "", tab = Number(said.get("tab")) || 0, host = hostOf(url);
const main = document.querySelector("main");
let wrong = "";
const go = () => { if (host) location.replace(url); };
async function close() {
  const me = await chrome.tabs.getCurrent();
  const w = await chrome.windows.get(me.windowId);
  if (w.type === "normal" && (await chrome.tabs.query({ windowId: me.windowId })).length < 2) return location.replace("chrome://newtab/").catch?.(() => {});
  chrome.tabs.remove(me.id);
}
async function allow() {
  const { ok, problem } = await chrome.runtime.sendMessage({ do: "allow", url });
  if (!ok) { wrong = problem ?? "That didn't work."; return draw(); }
  if (!tab) return go();
  await chrome.runtime.sendMessage({ do: "show", tab });
  close();
}
async function draw() {
  const { open, task } = await chrome.storage.session.get(["open", "task"]);
  document.title = open ? `${host}, later` : host;
  main.replaceChildren(...(open ? [
    h("h1", {}, `${host} can wait`), h("p", {}, task ? `You are working on ${task}. ` : "You are studying. ", tab ? "The tab is still there, just as you left it." : "It opens again when you are done."),
    h("div", { class: "row" }, h("button", { class: "go", onclick: close }, "Back to studying"), h("button", { onclick: allow }, "I need this to study")),
  ] : [h("h1", {}, "You are done studying"), h("div", { class: "row" }, h("button", { class: "go", onclick: go }, `Open ${host}`), h("button", { onclick: close }, "Close this tab"))]), h("p", { class: "wrong", role: "status" }, wrong));
}
chrome.storage.session.onChanged.addListener((c) => { if (c.open || c.task) draw(); });
addEventListener("hashchange", () => location.reload());
draw().then(() => main.querySelector("button").focus());
