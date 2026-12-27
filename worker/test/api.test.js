import { describe, it, expect } from "vitest";
import { isAllowedOrigin, enrichClaim, handleRequest } from "../src/api.js";
import { claimId } from "../src/sources/ransomware.js";
import { kvStub } from "./kv-stub.js";

const NOW = new Date("2026-12-27T12:00:00Z");
const daysAgo = (d) => new Date(NOW - d * 864e5).toISOString();
const claim = (victim, group, d, extra = {}) =>
  ({ id: claimId(victim, group), victim, group, country: "US", sector: "", discovered: daysAgo(d), attackdate: "", url: "https://www.ransomware.live/id/x", domain: "", ...extra });
const headline = (title, ai = false) => ({ title, link: `https://n.example/${encodeURIComponent(title)}`, source: "The Record", published: daysAgo(1), ai });
const breach = (title, domain) => ({ name: title, title, domain, breachDate: "2026-12-01", addedDate: daysAgo(2), pwnCount: 5, dataClasses: [], url: `https://haveibeenpwned.com/Breach/${title}` });
const ORIGIN = "https://shedeploys.dev";

function env({ claims = [], headlines = [], breaches = [], ransomware = { ok: true, at: daysAgo(0.01), error: "" } } = {}) {
  const meta = { sources: { ransomware, hibp: { ok: true, at: daysAgo(0.2), error: "" }, news: { ok: true, at: daysAgo(0.02), error: "" } } };
  return { FEED: kvStub({ snapshot: { claims, headlines, breaches, meta } }) };
}
const get = (path, e, origin = ORIGIN, method = "GET") =>
  handleRequest(new Request(`https://feed.example${path}`, { method, headers: origin ? { Origin: origin } : {} }), e, NOW);

describe("isAllowedOrigin", () => {
  it.each(["https://shedeploys.dev", "https://shedeploys-dev--pr12-abc123.web.app", "https://shedeploys-dev.web.app",
    "http://localhost:5000", "http://127.0.0.1:5000"])("allows %s", (o) => expect(isAllowedOrigin(o)).toBe(true));
  it.each([null, "https://evil.com", "https://shedeploys.dev.evil.com", "http://shedeploys.dev"])(
    "rejects %s", (o) => expect(isAllowedOrigin(o)).toBe(false));
});

describe("handleRequest", () => {
  const many = Array.from({ length: 8 }, (_, i) => claim(`Victim ${i}`, "Akira", i * 0.1, { domain: `v${i}.com` }));

  it("403s without an allowed Origin", async () => {
    for (const o of [null, "https://evil.com"]) {
      const res = await get("/v1/feed", env({ claims: many }), o);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "forbidden" });
    }
  });

  it("serves /v1/feed with CORS + cache headers and 5 claims", async () => {
    const res = await get("/v1/feed", env({ claims: many }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    expect(res.headers.get("Vary")).toBe("Origin");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=60");
    const body = await res.json();
    expect(body.mode).toBe("claims");
    expect(body.items).toHaveLength(5);
    expect(body.updatedAt).toBeTruthy();
  });

  it("answers preflight from an allowed origin with 204", async () => {
    const res = await get("/v1/feed", env(), ORIGIN, "OPTIONS");
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
  });

  it("falls back to breaches when ransomware.live has failed for over 24h", async () => {
    const e = env({ claims: many, breaches: [breach("Ex", "ex.com")], ransomware: { ok: false, at: daysAgo(2), error: "HTTP 500" } });
    const body = await (await get("/v1/feed", e)).json();
    expect(body.mode).toBe("breaches");
    expect(body.items[0].name).toBe("Ex");
  });

  it("falls back to breaches when there are no claims", async () => {
    const body = await (await get("/v1/feed", env({ breaches: [breach("Ex", "ex.com")] }))).json();
    expect(body.mode).toBe("breaches");
  });

  it("/v1/claims returns only the last 7 days", async () => {
    const e = env({ claims: [claim("New", "G", 1), claim("Old", "G", 8)] });
    const body = await (await get("/v1/claims", e)).json();
    expect(body.claims.map((c) => c.victim)).toEqual(["New"]);
  });

  it("/v1/news returns AI headlines only", async () => {
    const body = await (await get("/v1/news", env({ headlines: [headline("AI thing", true), headline("Plain")] }))).json();
    expect(body.headlines.map((h) => h.title)).toEqual(["AI thing"]);
  });

  it("/v1/claims/:id returns 404 for an unknown id", async () => {
    const res = await get("/v1/claims/nope", env({ claims: many }));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  it("404s unknown routes", async () => {
    expect((await get("/v2/whatever", env())).status).toBe(404);
  });

  it("never exposes domain in any response", async () => {
    const e = env({ claims: many, breaches: [breach("Ex", "v0.com")], headlines: [headline("Victim 0 breach")] });
    const fb = env({ breaches: [breach("Ex", "v0.com")] });
    expect(await (await get("/v1/feed", fb)).text()).not.toContain('"domain"');
    for (const p of ["/v1/feed", "/v1/claims", `/v1/claims/${many[0].id}`, "/v1/breaches"]) {
      const text = await (await get(p, e)).text();
      expect(text, p).not.toContain('"domain"');
    }
  });
});

describe("enrichClaim", () => {
  const c = claim("Example Corp", "Akira", 1, { domain: "example.com" });
  const data = {
    claims: [c, claim("Other", "Akira", 2), claim("Older", "Akira", 9), claim("X", "Qilin", 1)],
    breaches: [breach("Example", "www.example.com"), breach("Nope", "other.com")],
    headlines: [headline("Example Corp confirms ransomware attack"), headline("Example Corporation unrelated"),
      headline("ExampleCorporate news")],
  };
  const out = enrichClaim(c, data, NOW);

  it("matches HIBP by normalised domain", () => expect(out.hibp.name).toBe("Example"));
  it("matches news on word boundaries only", () =>
    expect(out.news.map((h) => h.title)).toEqual(["Example Corp confirms ransomware attack"]));
  it("counts the group's claims in the last 7 days", () => expect(out.groupCount7d).toBe(2));
  it("returns a public claim without domain", () => expect(out.claim).not.toHaveProperty("domain"));
  it("gives no HIBP match for an empty domain", () =>
    expect(enrichClaim(claim("Y", "G", 1), { ...data, breaches: [breach("Blank", "")] }, NOW).hibp).toBeNull());
  it("skips news matching for victim names under 4 chars", () =>
    expect(enrichClaim(claim("Box", "G", 1), { ...data, headlines: [headline("Box hit by attack")] }, NOW).news).toEqual([]));
});

describe("KV read budget", () => {
  it("serves repeated requests from one snapshot read within 60s", async () => {
    const e = env({ claims: [claim("A Corp", "G", 1)] });
    let gets = 0;
    const realGet = e.FEED.get.bind(e.FEED);
    e.FEED.get = async (...a) => { gets++; return realGet(...a); };
    for (const p of ["/v1/feed", "/v1/claims", "/v1/news", "/v1/breaches", "/v1/claims/nope"]) await get(p, e);
    expect(gets).toBe(1);
    await handleRequest(new Request("https://feed.example/v1/feed", { headers: { Origin: ORIGIN } }), e, new Date(+NOW + 61e3));
    expect(gets).toBe(2);
  });
});

describe("scheduled routing", () => {
  it("runs HIBP only on its own cron and the feeds on the 30-min cron", async () => {
    const { default: worker } = await import("../src/index.js");
    const { HIBP_CRON } = await import("../src/refresh.js");
    expect(Object.keys(await import("../src/index.js"))).toEqual(["default"]);
    const { readFileSync } = await import("node:fs");
    const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
    expect(toml).toContain(`"${HIBP_CRON}"`);
    const seen = [];
    globalThis.fetch = async (url) => { seen.push(String(url)); return new Response("[]"); };
    const waits = [];
    const e = { FEED: kvStub() };
    await worker.scheduled({ cron: HIBP_CRON }, e, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    expect(seen).toEqual(["https://haveibeenpwned.com/api/v3/breaches"]);
  });
});
