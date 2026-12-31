// Gets one web page for reading. Asked with no account and no cookies, and never anything on this laptop or its network.
import dns from "node:dns/promises";
import net from "node:net";

const MOST = 3_000_000;
/** Addresses that belong to this laptop, the home network or nobody. */
export function own(ip) {
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/i.exec(ip);
  if (v4) { const [a, b] = v4.slice(1).map(Number); return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19)); }
  return !/^[23]/.test(ip); // only public IPv6 starts with 2 or 3
}
async function safe(url) {
  const u = new URL(url.replace(/^http:/i, "https:"));
  if (u.protocol !== "https:" || (u.port && u.port !== "443") || u.username) return null;
  const name = u.hostname.replace(/^\[|]$/g, "");
  const all = net.isIP(name) ? [name] : (await dns.lookup(name, { all: true })).map((a) => a.address);
  return all.length && !all.some(own) ? u.href : null;
}
/** `{url, text}` with where the page really is, or null. */
export async function getPage(address, { get = fetch, check = safe } = {}) {
  let url = address;
  for (let hop = 0; hop < 6; hop++) {
    url = await check(url).catch(() => null);
    if (!url) return null;
    const r = await get(url, { redirect: "manual", headers: { "user-agent": "Ondah", accept: "text/html" }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!r) return null;
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { url = new URL(r.headers.get("location"), url).href; await r.body?.cancel(); continue; }
    const type = r.headers.get("content-type") ?? "";
    if (r.status !== 200 || !type.includes("html") || !r.body) { await r.body?.cancel(); return null; }
    const parts = []; let size = 0;
    try { for await (const c of r.body) { parts.push(c); size += c.length; if (size > MOST) break; } } catch { return null; }
    const bytes = Buffer.concat(parts), set = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(bytes.subarray(0, 2000).toString("latin1"))?.[1] ?? "utf-8";
    let text; try { text = new TextDecoder(set).decode(bytes); } catch { text = bytes.toString("utf8"); }
    return { url, text };
  }
  return null;
}
