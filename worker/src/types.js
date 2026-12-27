// Shared shapes (JSDoc only).
/** @typedef {{id:string, victim:string, group:string, country:string, sector:string, discovered:string, attackdate:string, url:string, domain:string}} Claim */
/** @typedef {Omit<Claim,"domain">} PublicClaim */
/** @typedef {{title:string, link:string, source:string, published:string, ai:boolean}} Headline */
/** @typedef {{name:string, title:string, domain:string, breachDate:string, addedDate:string, pwnCount:number, dataClasses:string[], url:string}} Breach */
/** @typedef {{ok:boolean, at:string, error:string}} SourceState */
/** @typedef {{sources:{ransomware:SourceState, hibp:SourceState, news:SourceState}}} Meta */
export const USER_AGENT = "shedeploys.dev-feed (+https://shedeploys.dev)";

/** Trim, strip control characters, cap length. */
export function cleanText(v, max = 300) {
  // Control chars and bidi embedding/override/isolate controls (text-spoofing in names).
  return String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u202A-\u202E\u2066-\u2069]/g, "").trim().slice(0, max);
}

/** Fetch JSON with a timeout; throws "HTTP <status>" on non-2xx. */
export async function getJson(fetchFn, url, headers = {}) {
  const res = await fetchFn(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...headers },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
