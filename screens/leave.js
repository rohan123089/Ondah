// Leaving early is always possible, after ten seconds to think about it.
import { h } from "./tools.js";

export function leaveButton(leave) {
  const button = h("button", { class: "quiet", type: "button" }, "Leave");
  let left = 0, timer = 0;
  const reset = () => { clearInterval(timer); timer = 0; button.textContent = "Leave"; };
  button.addEventListener("click", () => {
    if (timer) return reset(); // a second press stays
    left = 10;
    const show = () => { button.textContent = `Stay (leaving in ${left})`; };
    show();
    timer = setInterval(() => {
      if (!button.isConnected) return clearInterval(timer);
      if (--left <= 0) { reset(); button.disabled = true; leave(); } else show();
    }, 1000);
  });
  return button;
}
