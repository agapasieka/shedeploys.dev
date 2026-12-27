import { describe, it, expect } from "vitest";
import { claimId, normalizeClaim, fetchClaims } from "../src/sources/ransomware.js";
import fixture from "./fixtures/recentvictims.json" with { type: "json" };

const decode = (id) => new TextDecoder().decode(
  Uint8Array.from(atob(id.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

describe("claimId", () => {
  it("matches ransomware.live's own /id/ scheme (base64url, no padding)", () => {
    expect(claimId("Blauer", "Global Secret Group")).toBe("QmxhdWVyQEdsb2JhbCBTZWNyZXQgR3JvdXA");
  });
  it("round-trips non-ASCII names as UTF-8", () => {
    expect(decode(claimId("Müller", "Qilin"))).toBe("Müller@Qilin");
  });
  it("is URL-safe", () => {
    expect(claimId("??>>", "~~~")).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

describe("normalizeClaim", () => {
  const c = normalizeClaim(fixture[0]);

  it("returns exactly the Claim keys", () => {
    expect(Object.keys(c).sort()).toEqual(
      ["attackdate", "country", "discovered", "domain", "group", "id", "sector", "url", "victim"]);
  });
  it("never carries leak-site fields", () => {
    for (const k of ["description", "data_size", "ransom", "screenshot", "claim_url", "press"]) {
      expect(c).not.toHaveProperty(k);
    }
  });
  it("normalises country, domain, sector and trims control chars", () => {
    expect(c.country).toBe("US");
    expect(c.domain).toBe("example.com");
    expect(c.sector).toBe("Manufacturing");
    expect(c.victim).toBe("Example Corp");
    expect(c.id).toBe(claimId("Example Corp", "Example Group"));
  });
  it("keeps ransomware.live record urls", () => {
    expect(c.url).toBe("https://www.ransomware.live/id/RXhhbXBsZSBDb3JwQEV4YW1wbGUgR3JvdXA=");
  });
  it("handles empty optional fields and rebuilds a non-ransomware.live url", () => {
    const m = normalizeClaim(fixture[1]);
    expect(m.country).toBe("");
    expect(m.sector).toBe("");
    expect(m.attackdate).toBe("");
    expect(m.domain).toBe("");
    expect(m.url.startsWith("https://www.ransomware.live/id/")).toBe(true);
    expect(m.victim).toBe("Müller & Söhne");
  });
  it("rejects invalid country codes", () => {
    expect(normalizeClaim({ ...fixture[0], country: "XX1" }).country).toBe("");
  });
  it("caps victim at 200 chars", () => {
    expect(normalizeClaim({ ...fixture[0], victim: "a".repeat(300) }).victim).toHaveLength(200);
  });
  it("returns null without victim, group, or a parseable discovered date", () => {
    expect(normalizeClaim(fixture[2])).toBeNull();
    expect(normalizeClaim(fixture[3])).toBeNull();
    expect(normalizeClaim({ victim: "X", discovered: "2026-12-22T12:00:00Z" })).toBeNull();
  });
  it("outputs discovered as ISO", () => {
    expect(c.discovered).toBe("2026-12-22T18:54:24.278Z");
  });
});

describe("fetchClaims", () => {
  it("fetches the legacy endpoint without a token and drops invalid records", async () => {
    let seen;
    const fetchFn = async (url, init) => { seen = { url, init }; return new Response(JSON.stringify(fixture)); };
    const out = await fetchClaims(fetchFn);
    expect(seen.url).toBe("https://api.ransomware.live/v2/recentvictims");
    expect(seen.init.headers["User-Agent"]).toBe("shedeploys.dev-feed (+https://shedeploys.dev)");
    expect(out).toHaveLength(2);
  });
  it("throws on non-2xx", async () => {
    await expect(fetchClaims(async () => new Response("slow down", { status: 429 }))).rejects.toThrow("HTTP 429");
  });
  it("throws when the body isn't a JSON array", async () => {
    await expect(fetchClaims(async () => new Response("<html>"))).rejects.toThrow();
    await expect(fetchClaims(async () => new Response("{}"))).rejects.toThrow("not an array");
  });
});

describe("bidi controls", () => {
  it("strips bidi override characters from displayed names", () => {
    expect(normalizeClaim({ victim: "Evil‮gnp.exe", group: "G⁦x", discovered: "2026-12-22T12:00:00Z" }).victim).toBe("Evilgnp.exe");
  });
});

describe("bounded ids", () => {
  it("keeps ids ≤150 chars and URL-safe for a 200-char multibyte victim", () => {
    const id = claimId("漢".repeat(200), "Some Very Long Ransomware Group Name ".repeat(3));
    expect(id.length).toBeLessThanOrEqual(150);
    expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
  });
  it("is deterministic and distinguishes long names", () => {
    const a = claimId("a".repeat(200), "Qilin"), b = claimId("a".repeat(199) + "b", "Qilin");
    expect(claimId("a".repeat(200), "Qilin")).toBe(a);
    expect(a).not.toBe(b);
  });
  it("keeps ransomware.live's scheme for short names", () => {
    expect(claimId("Blauer", "Global Secret Group")).toBe("QmxhdWVyQEdsb2JhbCBTZWNyZXQgR3JvdXA");
  });
});
