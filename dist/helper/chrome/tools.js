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

