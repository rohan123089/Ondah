// The same screens in an ordinary browser window, for when Seelen can't show them.
const alone = { alone: true, poke() {}, show() {}, hide() {}, fit() {}, typing() {}, openMemo() {}, study() {} };
export const onDesktop = (start) => void start(alone);
export const onTop = (start) => { document.body.style.background = "var(--paper)"; start(alone); };
export function asPopup(start) { document.body.style.background = "var(--paper)"; start({ hide() {}, fit() {} }).start(); }
