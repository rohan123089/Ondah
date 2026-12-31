// Builds everything the laptop needs into dist/. Run with: npm run build
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
const at = (...p) => path.join(root, ...p);
const read = (...p) => fs.readFileSync(at(...p), "utf8");
fs.rmSync(at("dist"), { recursive: true, force: true });
fs.mkdirSync(at("dist/helper/pages"), { recursive: true });

// The helper, and the program beside it that reads files for Find.
for (const [from, to] of [["main", "helper"], ["reader-main", "reader"]]) await build({ entryPoints: [at(`helper/src/${from}.mjs`)], outfile: at(`dist/helper/${to}.mjs`), bundle: true, platform: "node", format: "esm", target: "node20", define: { ONDAH_VERSION: JSON.stringify(read("setup/VERSION").trim()) }, banner: { js: 'import { createRequire as ondahRequire } from "node:module"; const require = ondahRequire(import.meta.url);' }, legalComments: "eof" });

const fonts = read("theme/shared/_fonts.scss").replace(/^\/\/.*\n/, "");
for (const name of ["home", "memo", "study", "notes", "find", "windows", "edge", "pages"]) {
  const css = `${fonts}\n${read("screens/base.css")}\n${read("screens", `${name}.css`)}`;
  for (const where of ["find", "windows", "edge"].includes(name) ? ["seelen"] : name === "pages" ? ["browser"] : ["seelen", "browser"]) {
    const { outputFiles } = await build({
      entryPoints: [at("screens", `${name}-main.js`)], bundle: true, write: false, format: "esm", target: "chrome120", minify: where === "browser", legalComments: "eof",
      alias: { "seelen-place": at("screens", `place-${where}.js`) }, define: { IN_SEELEN: String(where === "seelen") },
    });
    const js = outputFiles[0].text;
    if (where === "browser") {
      const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${name[0].toUpperCase() + name.slice(1)}${name === "pages" ? "" : " - Ondah"}</title>${name === "pages" ? `<link rel="icon" href="data:image/png;base64,${fs.readFileSync(at("chrome/icon-48.png")).toString("base64")}">` : ""}<style>${css}</style><body><div id="ondah"></div><script type="module">${js.replaceAll("</script", "<\\/script")}</script></body></html>`;
      fs.writeFileSync(at("dist/helper/pages", `${name}.html`), page);
      continue;
    }
    const to = at("dist/widgets", `ondah-${name}`);
    fs.mkdirSync(to, { recursive: true });
    fs.copyFileSync(at("widgets", name, "metadata.yml"), path.join(to, "metadata.yml"));
    fs.writeFileSync(path.join(to, "index.html"), '<div id="ondah"></div>\n');
    fs.writeFileSync(path.join(to, "index.css"), css);
    fs.writeFileSync(path.join(to, "index.js"), js);
  }
}
// The extension for Chrome. The helper puts it where Chrome loads it from.
fs.mkdirSync(at("dist/helper/chrome"), { recursive: true });
for (const f of fs.readdirSync(at("chrome"))) fs.copyFileSync(at("chrome", f), at("dist/helper/chrome", f));
fs.writeFileSync(at("dist/helper/chrome/manifest.json"), `${JSON.stringify({ ...JSON.parse(read("chrome/manifest.json")), version: read("setup/VERSION").trim() }, null, 2)}\n`);
fs.writeFileSync(at("dist/helper/chrome/look.css"), `${fonts}\n${read("screens/base.css").split("/* ---- Memo")[0]}\n.row { display: flex; align-items: center; gap: 8px; }\n${read("chrome/look.css")}`);
fs.writeFileSync(at("dist/helper/chrome/tools.js"), `${read("screens/tools.js").split("/** Private storage")[0]}`);
console.log("built");
