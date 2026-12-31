// To read: what waits on your list, and a page as nothing but its words.
import { ask, ease, h, kept } from "./tools.js";
import { prose } from "./prose.js";

export function readerSheet({ show, head, root, failed, close }) {
  const wrong = h("p", { class: "wrong", role: "status" }), list = h("section", { class: "reads" });
  let undo = null;
  const when = (iso) => { if (!iso) return ""; const [y, m, d] = iso.split("-"); return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" }); };

  async function fill() {
    let got;
    try { got = await ask("GET", "/read"); } catch (e) { wrong.textContent = e.message; return; }
    list.replaceChildren(...[undo && h("p", { class: "did" }, h("span", {}, `Done: ${undo.title}`), h("button", { onclick: async () => { const r = undo; undo = null; await tick(r, false); } }, "Undo")),
      !got.items.length && h("p", {}, "Nothing waiting. Put a link in Memo and it lands here."),
      h("ul", {}, got.items.map((r) => h("li", { class: "read" }, h("button", { class: "what", onclick: () => open(r) }, h("b", {}, r.title), h("small", {}, [r.from || (r.file ? "File" : ""), when(r.added)].filter(Boolean).join(", "))),
        h("button", { class: "quiet", "aria-label": `Done with ${r.title}`, onclick: () => tick(r, true) }, "Done"))))].filter(Boolean));
  }
  async function tick(r, done) {
    try { await ask("POST", "/read", { do: done ? "done" : "undone", raw: r.raw }); undo = done ? r : null; wrong.textContent = ""; } catch (e) { wrong.textContent = e.message; }
    ease(fill);
  }
  const outside = (url) => window.open(url, "_blank", "noopener");
  async function open(r) {
    if (r.file) return ask("POST", "/open", { rel: r.file }).catch((e) => { wrong.textContent = e.message; });
    if (!r.url) return;
    if (!r.page) return outside(r.url); // a video or a post is best on its own page
    page(r);
  }

  /** The whole screen, one column, and your place is kept. */
  function page(r) {
    const places = kept.get("places", {}), body = h("article", {}, h("h1", {}, r.title), h("p", { class: "about", role: "status" }, "Getting the page"));
    const sheet = h("div", { class: "reader", role: "dialog", "aria-modal": "true", "aria-label": r.title, tabindex: "-1" },
      h("header", {}, h("button", { onclick: leave }, "Back"), h("span", {}), h("button", { onclick: () => outside(r.url) }, "Original"), h("button", { onclick: async () => { await tick(r, true); leave(true); } }, "Done")), body);
    function leave(done) {
      const all = kept.get("places", {});
      if (done === true || sheet.scrollTop < 200) delete all[r.url]; else all[r.url] = [sheet.scrollTop / Math.max(1, sheet.scrollHeight), Date.now()];
      kept.set("places", Object.fromEntries(Object.entries(all).sort((a, b) => b[1][1] - a[1][1]).slice(0, 100)));
      document.removeEventListener("keydown", keys, true); ease(() => sheet.remove());
    }
    const keys = (e) => { if (e.key === "Escape") { e.stopPropagation(); leave(); } };
    document.addEventListener("keydown", keys, true);
    ease(() => { root.append(sheet); sheet.focus(); });
    ask("POST", "/read", { do: "open", url: r.url }, 40_000).then((got) => {
      if (!sheet.isConnected && !root.contains(sheet)) return;
      if (!got.body) return body.replaceChildren(h("h1", {}, r.title), h("p", { class: "about" }, got.why), h("button", { class: "go", onclick: () => outside(r.url) }, "Open the original"));
      body.replaceChildren(h("h1", {}, got.title), h("p", { class: "about" }, got.about), ...prose(got.body), h("div", { class: "end" }, h("button", { class: "go", onclick: async () => { await tick(r, true); leave(true); } }, "Done"), h("button", { onclick: () => outside(r.url) }, "Original")));
      if (places[r.url]) sheet.scrollTop = places[r.url][0] * sheet.scrollHeight;
    }, (e) => { body.querySelector(".about").textContent = e.message; });
  }
  show(head("To read"), wrong, list);
  fill();
}
