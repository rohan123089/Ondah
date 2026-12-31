// Makes ondah.pack, the small update: everything of ours, without the big programs. node tools/pack.mjs <where to write it>
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const root = path.resolve(import.meta.dirname, "..");
const files = {}, add = (as, from) => { files[as] = fs.readFileSync(path.join(root, from)).toString("base64"); };
for (const dir of ["dist", "theme", "licenses"]) for (const f of fs.readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true })) if (f.isFile()) { const rel = path.relative(root, path.join(f.parentPath, f.name)).split(path.sep).join("/"); add(rel, rel); }
add("install.ps1", "install.ps1"); add("LICENSE.txt", "licenses/Seelen-lib-AGPL.txt");
for (const f of ["setup.ps1", "switches.mjs", "VERSION", "ondah.ico", "back.ico"]) add(f, `setup/${f}`);
// The Node that Setup last brought along. An update that needs a newer one says so and asks for the whole Setup.
fs.writeFileSync(process.argv[2], gzipSync(JSON.stringify({ needs: { node: "24.24.0" }, files }), { level: 9 }));
console.log(`${Object.keys(files).length} files, ${Math.round(fs.statSync(process.argv[2]).size / 1024)} KB`);
