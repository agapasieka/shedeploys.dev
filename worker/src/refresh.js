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

const CLOCK_SKEW = 3600e3;

const emptySource = () => ({ ok: false, at: "", error: "" });
const byNewest = (key) => (a, b) => Date.parse(b[key]) - Date.parse(a[key]);
const due = (state, now, gap) => !state.at || now - Date.parse(state.at) >= gap;
// Bounded both ways: a future-dated item (bad feed or clock) must not pin itself forever.
const fresh = (iso, now, retention) => { const age = now - Date.parse(iso); return age >= -CLOCK_SKEW && age <= retention; };

/** One canonical form for blocklist entries and the fields they match. */
export const canon = (s) => String(s ?? "").normalize("NFKC")
  .replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu, "").normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase().replace(/^www\./, "");

function blocker(blocklist) {
  const ids = new Set(blocklist.map(String));
  const names = new Set(blocklist.map(canon).filter(Boolean));
  return { ids, has: (v) => !!v && names.has(canon(v)) };
}

/** @returns {import("./types.js").Claim[]} */
export function mergeClaims(existing, incoming, now) {
  const map = new Map(existing.map((c) => [c.id, c]));
  for (const c of incoming) map.set(c.id, c);
  return [...map.values()]
    .filter((c) => fresh(c.discovered, now, CLAIM_RETENTION))
    .sort(byNewest("discovered"));
}

/** Blocklist entries are claim ids (exact), victim names or domains (canonicalised). */
export function applyBlocklist(claims, blocklist) {
  const b = blocker(blocklist);
  return claims.filter((c) => !b.ids.has(c.id) && !b.has(c.victim) && !b.has(c.domain));
}

/**
 * Cron job: refresh every source that is due, keep last good data on failure.
 * @returns {Promise<import("./types.js").Meta>}
 */
// Must match worker/wrangler.toml [triggers].crons.
export const HIBP_CRON = "15 */6 * * *";
export const ALL_SOURCES = ["ransomware", "hibp", "news"];

export async function refresh(env, now, fetchFn, sources = ALL_SOURCES) {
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
  const want = new Set(sources);

  // Claims — always re-apply the blocklist, so removals take effect on the next run.
  let incoming = [];
  if (want.has("ransomware") && due(meta.sources.ransomware, now, RANSOMWARE_MIN_GAP)) {
    try { incoming = await fetchClaims(fetchFn); succeed("ransomware"); } catch (e) { fail("ransomware", e); }
  }
  const claims = applyBlocklist(mergeClaims((await kv.get("claims", "json")) ?? [], incoming, now), blocklist);
  await kv.put("claims", JSON.stringify(claims));

  // Breaches — blocklist and window re-applied to stored data on every run.
  const b = blocker(blocklist);
  let breaches = (await kv.get("breaches", "json")) ?? [];
  if (want.has("hibp") && due(meta.sources.hibp, now, HIBP_MIN_GAP)) {
    try { breaches = await fetchBreaches(fetchFn); succeed("hibp"); } catch (e) { fail("hibp", e); }
  }
  breaches = breaches
    .filter((x) => fresh(x.addedDate, now, BREACH_WINDOW) && !b.has(x.title) && !b.has(x.name) && !b.has(x.domain))
    .sort(byNewest("addedDate"));
  await kv.put("breaches", JSON.stringify(breaches));

  let headlines = (await kv.get("headlines", "json")) ?? [];
  if (want.has("news")) try {
    const latest = await fetchHeadlines(fetchFn);
    const map = new Map(headlines.map((h) => [h.link, h]));
    for (const h of latest) map.set(h.link, h);
    headlines = [...map.values()]
      .filter((h) => fresh(h.published, now, HEADLINE_RETENTION))
      .sort(byNewest("published"))
      .slice(0, HEADLINE_MAX);
    await kv.put("headlines", JSON.stringify(headlines));
    succeed("news");
  } catch (e) { fail("news", e); }

  // meta is written once per run (KV allows 1 write/s per key). HIBP's large download runs in
  // its own cron invocation (see index.js), keeping each run well inside the 10 ms CPU budget.
  await kv.put("meta", JSON.stringify(meta));
  // One key for the read API: a visitor request costs a single KV read.
  await kv.put("snapshot", JSON.stringify({ claims, breaches, headlines, meta }));
  return meta;
}
