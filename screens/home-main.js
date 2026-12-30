import { home } from "./home.js";
import { onDesktop } from "seelen-place";

onDesktop((place) => home(document.getElementById("ondah"), place));
