import { stickyNotes } from "./notes.js";
import { onTop } from "seelen-place";

onTop((place) => stickyNotes(document.getElementById("ondah"), place), { at: "left" });
