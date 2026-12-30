// The same screens in an ordinary browser window, for when Seelen can't show them.
export const onDesktop = (start) => start();
export function asPopup(start) { document.body.style.background = "var(--paper)"; start({ hide() {}, fit() {} }).start(); }
