import { studyBar } from "./study.js";
import { onTop } from "seelen-place";

onTop((place) => studyBar(document.getElementById("ondah"), place), { at: "center" });
