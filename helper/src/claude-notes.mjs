// The only thing Claude is given for a job: a way to find and read notes. It can't change, open or run anything,
// and private notes and folders are not there for it. Claude Code starts this and talks to it over MCP, one JSON line at a time.
import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { Search } from "./search.mjs";
import { closedTo, isPrivate, kulaRules } from "./privacy.mjs";

const PIECE = 60_000;
const TOOLS = [
  { name: "find", description: "Find notes by name or by words in them. Returns up to 20 with their path and a matching line. Use a few plain words.", inputSchema: { type: "object", properties: { words: { type: "string" } }, required: ["words"] } },
  { name: "read", description: "Read one note by its path. A long note comes in pieces: pass the 'from' number it gives to read on.", inputSchema: { type: "object", properties: { path: { type: "string" }, from: { type: "integer" } }, required: ["path"] } },
  { name: "list", description: "List what is in a folder of the notes. Leave 'folder' empty for the main folder.", inputSchema: { type: "object", properties: { folder: { type: "string" } } } },
].map((t) => ({ ...t, annotations: { readOnlyHint: true } }));

export async function notesFor(root, rules) {
  root = path.resolve(root);
  const search = new Search(root, { skip: closedTo(rules ?? (await kulaRules()), root), hide: isPrivate });
  return {
    async find({ words }) {
      const hits = await search.find(String(words ?? "").slice(0, 200), 20);
      return hits.length ? hits.map((h) => `${h.rel}${h.line ? `\n  ${h.line}` : ""}`).join("\n") : "Nothing found.";
    },
    async read({ path: rel, from = 0 }) {
      rel = String(rel ?? "").replaceAll("\\", "/").replace(/^\/+/, "");
      if (!(await search.has(rel))) return "There is no such note, or it is private.";
      if (!/\.(?:md|txt|csv)$/i.test(rel)) return "Only notes can be read here, not PDFs, pictures or Office files.";
      const text = await fs.readFile(path.join(root, rel), "utf8");
      // It may have been made private since the search looked.
      if (isPrivate(text)) return "There is no such note, or it is private.";
      const at = Math.max(0, Math.trunc(Number(from)) || 0);
      return `${text.slice(at, at + PIECE)}${at + PIECE < text.length ? `\n\n[There is more. Read on from ${at + PIECE}.]` : ""}`;
    },
    async list({ folder = "" }) {
      const f = String(folder ?? "").replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
      const all = new Set((await search.all()).filter((r) => !f || r.startsWith(`${f}/`)).map((r) => { const rest = f ? r.slice(f.length + 1) : r; const cut = rest.indexOf("/"); return cut < 0 ? rest : rest.slice(0, cut + 1); }));
      const names = [...all].sort();
      return names.length ? `${names.slice(0, 500).join("\n")}${names.length > 500 ? `\n[and ${names.length - 500} more]` : ""}` : "Nothing there.";
    },
  };
}

/** Answers one message, or null when none is needed. */
export async function answer(notes, m) {
  if (m.id === undefined || m.id === null) return null;
  const ok = (result) => ({ jsonrpc: "2.0", id: m.id, result });
  if (m.method === "initialize") return ok({ protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "notes", version: "1.0.0" } });
  if (m.method === "ping") return ok({});
  if (m.method === "tools/list") return ok({ tools: TOOLS });
  if (m.method === "tools/call") {
    const say = (text, isError = false) => ok({ content: [{ type: "text", text }], isError });
    if (!TOOLS.some((t) => t.name === m.params?.name)) return say("There is no such tool.", true);
    try { return say(await notes[m.params.name](m.params.arguments ?? {})); } catch (e) { console.error(e); return say("That couldn't be read.", true); }
  }
  return { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Not known" } };
}

export async function talk(root) {
  const notes = await notesFor(root);
  for await (const line of readline.createInterface({ input: process.stdin })) {
    let m; try { m = JSON.parse(line); } catch { continue; }
    answer(notes, m).then((a) => a && process.stdout.write(`${JSON.stringify(a)}\n`));
  }
}
