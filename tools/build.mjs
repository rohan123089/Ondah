// Builds everything the laptop needs into dist/. Run with: npm run build
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
const at = (...p) => path.join(root, ...p);
const read = (...p) => fs.readFileSync(at(...p), "utf8");
fs.rmSync(at("dist"), { recursive: true, force: true });
fs.mkdirSync(at("dist/helper/pages"), { recursive: true });

await build({ entryPoints: [at("helper/src/main.mjs")], outfile: at("dist/helper/helper.mjs"), bundle: true, platform: "node", format: "esm", target: "node20", define: { ONDAH_VERSION: JSON.stringify(read("setup/VERSION").trim()) }, banner: { js: 'import { createRequire as ondahRequire } from "node:module"; const require = ondahRequire(import.meta.url);' }, legalComments: "eof" });

const fonts = read("theme/shared/_fonts.scss").replace(/^\/\/.*\n/, "");
for (const name of ["home", "memo", "study", "notes", "find", "windows", "edge"]) {
  const css = `${fonts}\n${read("screens/base.css")}\n${read("screens", `${name}.css`)}`;
  for (const where of ["find", "windows", "edge"].includes(name) ? ["seelen"] : ["seelen", "browser"]) {
    const { outputFiles } = await build({
      entryPoints: [at("screens", `${name}-main.js`)], bundle: true, write: false, format: "esm", target: "chrome120", minify: where === "browser", legalComments: "eof",
      alias: { "seelen-place": at("screens", `place-${where}.js`) }, define: { IN_SEELEN: String(where === "seelen") },
    });
    const js = outputFiles[0].text;
    if (where === "browser") {
      const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${name[0].toUpperCase() + name.slice(1)} - Ondah</title><style>${css}</style><body><div id="ondah"></div><script type="module">${js.replaceAll("</script", "<\\/script")}</script></body></html>`;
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
console.log("built");
