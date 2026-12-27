import { cleanText, getJson } from "../types.js";

// Legacy free endpoint (no token). The terms point to api-pro.ransomware.live with a
// free personal token; switch once that endpoint's path/header are verified.
export const RECENT_URL = "https://api.ransomware.live/v2/recentvictims";
const RL_PREFIX = "https://www.ransomware.live/";

const MAX_ID = 150;

/** Two FNV-1a passes with different offsets → 16 hex chars (sync; ids must be computed in normalizeClaim). */
function fnv64hex(bytes) {
  let a = 0x811c9dc5, b = 0x050c5d1f;
  for (const x of bytes) {
    a = Math.imul(a ^ x, 0x01000193) >>> 0;
    b = Math.imul(b ^ x, 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

/**
 * base64url (no padding) of UTF-8 "victim@group" — ransomware.live's own /id/ scheme.
 * Long or multibyte names would exceed URL/route limits, so ids over 150 chars become
 * "h" + a deterministic hash (still URL-safe, still stable across fetches).
 */
export function claimId(victim, group) {
  const bytes = new TextEncoder().encode(`${victim}@${group}`);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const id = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return id.length <= MAX_ID ? id : `h${fnv64hex(bytes)}${bytes.length.toString(36)}`;
}

const iso = (v) => {
  const t = Date.parse(v);
  return Number.isNaN(t) ? "" : new Date(t).toISOString();
};

/** @returns {import("../types.js").Claim|null} */
export function normalizeClaim(raw) {
  const victim = cleanText(raw?.victim, 200);
  const group = cleanText(raw?.group, 100);
  const discovered = iso(raw?.discovered);
  if (!victim || !group || !discovered) return null;
  const country = cleanText(raw.country, 2).toUpperCase();
  const id = claimId(victim, group);
  const url = typeof raw.url === "string" && raw.url.startsWith(RL_PREFIX)
    ? raw.url
    : `${RL_PREFIX}id/${btoa(String.fromCharCode(...new TextEncoder().encode(`${victim}@${group}`)))}`;
  return {
    id,
    victim,
    group,
    country: /^[A-Z]{2}$/.test(cleanText(raw.country, 10).toUpperCase()) ? country : "",
    sector: cleanText(raw.activity, 80),
    discovered,
    attackdate: raw.attackdate ? iso(raw.attackdate) : "",
    url,
    domain: cleanText(raw.domain, 253).toLowerCase().replace(/^www\./, ""),
  };
}

/** @returns {Promise<import("../types.js").Claim[]>} */
export async function fetchClaims(fetchFn) {
  const data = await getJson(fetchFn, RECENT_URL);
  if (!Array.isArray(data)) throw new Error("ransomware.live: response is not an array");
  const claims = data.map(normalizeClaim).filter(Boolean);
  // A 200 whose records all fail to normalise means the schema changed — not a success.
  if (data.length && !claims.length) throw new Error("ransomware.live: no valid records (schema changed?)");
  return claims;
}
