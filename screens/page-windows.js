// Which open window is which of your pages, and where it belongs. No drawing here, so it can be tested on its own.
const browser = (w) => /\\(?:chrome|msedge|brave)\.exe$/i.test(w.process?.path ?? "");
/** A web page in a window of its own, which Windows keeps apart from the browser itself. */
export const ownPage = (w) => browser(w) && Boolean(w.umid) && !/^(?:chrome|msedge|brave)(?:\.(?:userdata\.)?(?!_crx_)[\w ]+)?$/i.test(w.umid);

/** An ordinary browser window ends its title with the browser's name, so an equal title means the page's own window. */
export function pageOf(w, pages) {
  if (!browser(w)) return null;
  const named = pages.find((p) => p.title && p.title === w.title);
  if (named || !ownPage(w)) return named ?? null;
  const here = pages.filter((p) => w.umid.toLowerCase().includes(p.host));
  return here.length === 1 ? here[0] : null;
}

/** Shelves for All windows: your groups first come out of the spaces, each with the pages of it that are open. */
export function byGroup(shelves, pages) {
  const groups = new Map();
  const rest = shelves.map((s) => ({ ...s, windows: s.windows.filter((w) => {
    const p = pageOf(w, pages);
    if (p) groups.set(p.group, [...(groups.get(p.group) ?? []), { ...w, title: p.name, at: p.at }]);
    return !p;
  }) }));
  // A space with the same name is where they belong.
  for (const s of rest) { const g = [...groups.keys()].find((n) => n.toLowerCase() === s.name.split(",")[0].toLowerCase()); if (g) { s.windows = [...s.windows, ...groups.get(g).sort((a, b) => a.at - b.at)]; groups.delete(g); } }
  const order = [...new Set(pages.map((p) => p.group))].filter((g) => groups.has(g));
  return [...rest, ...order.map((name) => ({ id: `group ${name}`, name, group: true, windows: groups.get(name).sort((a, b) => a.at - b.at) }))];
}
