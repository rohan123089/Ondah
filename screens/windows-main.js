import { allWindows } from "./windows.js";
import { asScreen } from "seelen-place";

asScreen((place) => allWindows(document.getElementById("ondah"), place));
