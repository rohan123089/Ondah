// Small things every screen needs.

/** Makes an element: h("button", { class: "go", onclick }, "Start"). Text is always plain text. */
export function h(tag, props = {}, ...inside) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...inside.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

/** Private storage of this screen. It may be empty or refuse, and then the screen still works. */
export const kept = {
  get(name, or) { try { return JSON.parse(localStorage.getItem(`ondah-${name}`)) ?? or; } catch { return or; } },
  set(name, value) { try { localStorage.setItem(`ondah-${name}`, JSON.stringify(value)); return true; } catch { return false; } },
};

/** The helper can't be reached, so nothing was said yes or no to. */
export class Off extends Error {}

/** Where the helper is. In Seelen the installer fills these in; in a browser they come with the page. */
const helper = (() => {
  const port = "__ONDAH_PORT__", key = "__ONDAH_KEY__";
  if (typeof IN_SEELEN !== "undefined" && IN_SEELEN) return { at: `http://127.0.0.1:${port}`, key };
  const given = location.hash.slice(1);
  try { if (given) { sessionStorage.setItem("ondah-key", given); history.replaceState(null, "", location.pathname); } } catch { /* the key still works until this page closes */ }
  let old = ""; try { old = sessionStorage.getItem("ondah-key") ?? ""; } catch { /* same */ }
  return { at: location.origin, key: given || old };
})();

/** Newer browsers ask before a page may reach something on the same computer. */
async function blocked() {
  if (location.hostname === "127.0.0.1") return false;
  try { return (await navigator.permissions.query({ name: "loopback-network" })).state !== "granted"; } catch { return false; }
}

export async function ask(method, path, body, wait = 20_000, stop = null) {
  let r;
  try {
    r = await fetch(helper.at + path, { method, headers: { "x-ondah-key": helper.key, ...(body ? { "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body), signal: stop ? AbortSignal.any([stop, AbortSignal.timeout(wait)]) : AbortSignal.timeout(wait) });
  } catch (e) { if (stop?.aborted) throw e; throw new Off(await blocked() ? "Home isn't allowed to reach your notes on this laptop. If it asks at the top, choose Allow." : "Your notes can't be reached right now."); }
  const answer = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(answer.problem || "Something went wrong."), { status: r.status });
  return answer;
}

/** Eases from the old screen to the new one, where the browser can. */
export function ease(change) {
  if (!document.startViewTransition || document.visibilityState !== "visible" || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  const t = document.startViewTransition(change);
  // A newer change may cut this one short. That is fine.
  t.ready.catch(() => {});
  t.finished.catch(() => {});
}

/** Minutes and seconds left. */
export const clockLeft = (ms) => { const s = Math.ceil(Math.max(0, ms) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
