import { fetchClaims } from "./sources/ransomware.js";
import { fetchBreaches } from "./sources/hibp.js";
import { fetchHeadlines } from "./sources/news.js";

const DAY = 864e5;
const CLAIM_RETENTION = 30 * DAY;
const HEADLINE_RETENTION = 14 * DAY;
const HEADLINE_MAX = 300;
const BREACH_WINDOW = 90 * DAY;
// ransomware.live caches 30 min and asks clients not to poll faster.
const RANSOMWARE_MIN_GAP = 29 * 60e3;
const HIBP_MIN_GAP = 6 * 3600e3;

const emptySource = () => ({ ok: false, at: "", error: "" });
const byNewest = (key) => (a, b) => Date.parse(b[key]) - Date.parse(a[key]);
const due = (state, now, gap) => !state.at || now - Date.parse(state.at) >= gap;

/** @returns {import("./types.js").Claim[]} */
export function mergeClaims(existing, incoming, now) {
  const map = new Map(existing.map((c) => [c.id, c]));
  for (const c of incoming) map.set(c.id, c);
  return [...map.values()]
    .filter((c) => now - Date.parse(c.discovered) <= CLAIM_RETENTION)
    .sort(byNewest("discovered"));
}

/** Blocklist entries are claim ids or lowercase victim names. */
export function applyBlocklist(claims, blocklist) {
  const set = new Set(blocklist.map((b) => String(b).toLowerCase()));
  return claims.filter((c) => !set.has(c.id.toLowerCase()) && !set.has(c.victim.toLowerCase()));
}

/**
 * Cron job: refresh every source that is due, keep last good data on failure.
 * @returns {Promise<import("./types.js").Meta>}
 */
export async function refresh(env, now, fetchFn) {
  const kv = env.FEED;
  const prev = (await kv.get("meta", "json")) ?? {};
  const meta = { sources: {
    ransomware: { ...emptySource(), ...prev.sources?.ransomware },
    hibp: { ...emptySource(), ...prev.sources?.hibp },
    news: { ...emptySource(), ...prev.sources?.news },
  } };
  const blocklist = (await kv.get("blocklist", "json")) ?? [];
  const nowIso = now.toISOString();
  const fail = (name, err) => { meta.sources[name] = { ...meta.sources[name], ok: false, error: String(err?.message ?? err).slice(0, 200) }; };
  const succeed = (name) => { meta.sources[name] = { ok: true, at: nowIso, error: "" }; };

  // Claims — always re-apply the blocklist, so removals take effect on the next run.
  let incoming = [];
  if (due(meta.sources.ransomware, now, RANSOMWARE_MIN_GAP)) {
    try { incoming = await fetchClaims(fetchFn); succeed("ransomware"); } catch (e) { fail("ransomware", e); }
  }
  const existing = (await kv.get("claims", "json")) ?? [];
  await kv.put("claims", JSON.stringify(applyBlocklist(mergeClaims(existing, incoming, now), blocklist)));

  if (due(meta.sources.hibp, now, HIBP_MIN_GAP)) {
    try {
      const blocked = new Set(blocklist.map((b) => String(b).toLowerCase()));
      const breaches = (await fetchBreaches(fetchFn))
        .filter((b) => now - Date.parse(b.addedDate) <= BREACH_WINDOW && !blocked.has(b.title.toLowerCase()))
        .sort(byNewest("addedDate"));
      await kv.put("breaches", JSON.stringify(breaches));
      succeed("hibp");
    } catch (e) { fail("hibp", e); }
  }

  try {
    const fresh = await fetchHeadlines(fetchFn);
    const map = new Map(((await kv.get("headlines", "json")) ?? []).map((h) => [h.link, h]));
    for (const h of fresh) map.set(h.link, h);
    const headlines = [...map.values()]
      .filter((h) => now - Date.parse(h.published) <= HEADLINE_RETENTION)
      .sort(byNewest("published"))
      .slice(0, HEADLINE_MAX);
    await kv.put("headlines", JSON.stringify(headlines));
    succeed("news");
  } catch (e) { fail("news", e); }

  await kv.put("meta", JSON.stringify(meta));
  return meta;
}
