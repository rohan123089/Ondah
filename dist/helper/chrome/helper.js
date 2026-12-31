// Talks to Ondah on this laptop, and to nothing else.
let here;
export async function ask(body, signal) {
  here ??= await (await fetch(chrome.runtime.getURL("here.json"))).json();
  const r = await fetch(`http://127.0.0.1:${here.port}/chrome`, { method: "POST", headers: { "x-ondah-key": here.key, "content-type": "application/json" }, body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(28_000)]) : AbortSignal.timeout(10_000) });
  const answer = await r.json();
  if (!r.ok) throw new Error(answer.problem || "Ondah didn't answer.");
  return answer;
}
