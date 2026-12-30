import { memoBox } from "./memo-box.js";
import { asPopup } from "seelen-place";

asPopup((place) => {
  let hold = false;
  const box = memoBox({ hint: "Type it and press Enter", onSaved: () => { hold = true; }, onSize: () => place.fit(), onEmpty: () => { if (hold) { hold = false; place.hide(); } } });
  document.getElementById("ondah").replaceChildren(box.el);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (box.checking) box.back(); else place.hide(); } });
  return box;
});
