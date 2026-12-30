import { finder } from "./find.js";
import { asPopup } from "seelen-place";

asPopup((place) => finder(document.getElementById("ondah"), place), { down: 0.16 });
