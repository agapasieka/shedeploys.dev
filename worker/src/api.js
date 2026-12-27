// Read API for shedeploys.dev only. Not a public API: requests without an allowed
// Origin are refused, only display fields are served, and there is no bulk export.
const DAY = 864e5;
const ORIGIN_RE = /^(https:\/\/shedeploys\.dev|https:\/\/shedeploys-dev(--[a-z0-9-]+)?\.web\.app|http:\/\/(localhost|127\.0\.0\.1):5000)$/;

export const isAllowedOrigin = (origin) => typeof origin === "string" && ORIGIN_RE.test(origin);

const toPublic = ({ domain, ...rest }) => rest;
const normDomain = (d) => String(d || "").toLowerCase().replace(/^www\./, "");
const within = (iso, now, days) => now - Date.parse(iso) <= days * DAY;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** @returns {{claim: import("./types.js").PublicClaim, hibp: import("./types.js").Breach|null, news: import("./types.js").Headline[], groupCount7d: number}} */
export function enrichClaim(claim, { claims, breaches, headlines }, now) {
  const domain = normDomain(claim.domain);
  const hibp = domain ? breaches.find((b) => normDomain(b.domain) === domain) ?? null : null;
  let news = [];
  if (claim.victim.length >= 4) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(claim.victim)}(?![\\p{L}\\p{N}])`, "iu");
    news = headlines.filter((h) => re.test(h.title)).slice(0, 5);
  }
  const groupCount7d = claims.filter((c) => c.group === claim.group && within(c.discovered, now, 7)).length;
  return { claim: toPublic(claim), hibp: hibp && toPublic(hibp), news, groupCount7d };
}

function json(body, status, origin) {
  const headers = { "Content-Type": "application/json; charset=utf-8", Vary: "Origin" };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    if (status === 200) headers["Cache-Control"] = "public, max-age=60";
  }
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

// In-isolate memo of the KV snapshot: requests landing on a warm isolate within 60s
// share one KV read (the Cache API can't be relied on for *.workers.dev).
const MEMO_MS = 60e3;
const memo = new WeakMap();
async function loadSnapshot(kv, now) {
  const hit = memo.get(kv);
  if (hit && now - hit.at < MEMO_MS && now >= hit.at) return hit.value;
  const value = (await kv.get("snapshot", "json")) ?? {};
  memo.set(kv, { at: +now, value });
  return value;
}

/** @returns {Promise<Response>} */
export async function handleRequest(request, env, now) {
  const origin = request.headers.get("Origin");
  if (!isAllowedOrigin(origin)) return json({ error: "forbidden" }, 403);
  if (request.method === "OPTIONS") {
    const res = json(null, 204, origin);
    res.headers.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.headers.set("Access-Control-Max-Age", "86400");
    return res;
  }
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, origin);

  const snap = await loadSnapshot(env.FEED, now);
  const load = async (k) => snap[k] ?? [];
  const meta = snap.meta ?? { sources: {} };
  const at = (s) => meta.sources?.[s]?.at || null;
  const { pathname } = new URL(request.url);

  if (pathname === "/v1/feed") {
    const claims = await load("claims");
    const rl = meta.sources?.ransomware ?? {};
    const stale = !rl.ok && (!rl.at || now - Date.parse(rl.at) > DAY);
    if (stale || !claims.length) {
      return json({ mode: "breaches", items: (await load("breaches")).slice(0, 5).map(toPublic), updatedAt: at("hibp") }, 200, origin);
    }
    return json({ mode: "claims", items: claims.slice(0, 5).map(toPublic), updatedAt: at("ransomware") }, 200, origin);
  }
  if (pathname === "/v1/claims") {
    const claims = (await load("claims")).filter((c) => within(c.discovered, now, 7)).map(toPublic);
    return json({ claims, updatedAt: at("ransomware") }, 200, origin);
  }
  const m = pathname.match(/^\/v1\/claims\/([A-Za-z0-9_-]{1,200})$/);
  if (m) {
    const claims = await load("claims");
    const claim = claims.find((c) => c.id === m[1]);
    if (!claim) return json({ error: "not_found" }, 404, origin);
    const enriched = enrichClaim(claim, { claims, breaches: await load("breaches"), headlines: await load("headlines") }, now);
    return json({ ...enriched, updatedAt: at("ransomware") }, 200, origin);
  }
  if (pathname === "/v1/news") {
    const headlines = (await load("headlines")).filter((h) => h.ai).slice(0, 30);
    return json({ headlines, updatedAt: at("news") }, 200, origin);
  }
  if (pathname === "/v1/breaches") {
    return json({ breaches: (await load("breaches")).slice(0, 20).map(toPublic), updatedAt: at("hibp") }, 200, origin);
  }
  return json({ error: "not_found" }, 404, origin);
}
