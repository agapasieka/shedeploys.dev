import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { refresh, mergeClaims, applyBlocklist, canon } from "../src/refresh.js";
import { RECENT_URL, claimId } from "../src/sources/ransomware.js";
import { BREACHES_URL } from "../src/sources/hibp.js";
import { NEWS_FEEDS } from "../src/sources/news.js";
import { kvStub } from "./kv-stub.js";

const NOW = new Date("2026-12-27T12:00:00Z");
const daysAgo = (d) => new Date(NOW - d * 864e5).toISOString();
const claim = (victim, group, discovered, extra = {}) =>
  ({ id: claimId(victim, group), victim, group, country: "US", sector: "", discovered, attackdate: "", url: "https://www.ransomware.live/id/x", domain: "", ...extra });
const raw = (victim, group, discovered) => ({ victim, group, discovered, country: "US" });
const rss = readFileSync(new URL("./fixtures/thehackernews.xml", import.meta.url), "utf8");

function fetcher({ ransomware, hibp = [], calls = [] } = {}) {
  return async (url) => {
    calls.push(url);
    if (url === RECENT_URL) return typeof ransomware === "function" ? ransomware() : new Response(JSON.stringify(ransomware ?? []));
    if (url === BREACHES_URL) return new Response(JSON.stringify(hibp));
    if (NEWS_FEEDS.some((f) => f.url === url)) return new Response(rss);
    throw new Error(`unexpected ${url}`);
  };
}

describe("mergeClaims", () => {
  it("dedupes by id with incoming winning, drops >30 days, sorts newest first", () => {
    const a = claim("A", "G", daysAgo(1), { sector: "old" });
    const out = mergeClaims(
      [a, claim("Old", "G", daysAgo(31)), claim("B", "G", daysAgo(3))],
      [{ ...a, sector: "new" }, claim("C", "G", daysAgo(0.1))],
      NOW,
    );
    expect(out.map((c) => c.victim)).toEqual(["C", "A", "B"]);
    expect(out[1].sector).toBe("new");
  });
});

describe("applyBlocklist", () => {
  it("removes by id and by case-insensitive victim name", () => {
    const list = [claim("Keep", "G", daysAgo(1)), claim("ById", "G", daysAgo(1)), claim("ByName Ltd", "G", daysAgo(1))];
    expect(applyBlocklist(list, [claimId("ById", "G"), "byname ltd"]).map((c) => c.victim)).toEqual(["Keep"]);
  });
});

describe("refresh", () => {
  it("stores claims, headlines, breaches and a healthy meta", async () => {
    const FEED = kvStub();
    const meta = await refresh({ FEED }, NOW, fetcher({
      ransomware: [raw("Example Corp", "Akira", daysAgo(0.5))],
      hibp: [{ Name: "Ex", Title: "Ex", Domain: "ex.com", BreachDate: "2026-12-01", AddedDate: daysAgo(2), PwnCount: 1, DataClasses: [] },
             { Name: "Ancient", Title: "Ancient", Domain: "", BreachDate: "2020-01-01", AddedDate: daysAgo(400), PwnCount: 1, DataClasses: [] }],
    }));
    expect(FEED.json("claims").map((c) => c.victim)).toEqual(["Example Corp"]);
    expect(FEED.json("headlines").length).toBeGreaterThan(0);
    expect(FEED.json("breaches").map((b) => b.name)).toEqual(["Ex"]);
    expect(meta.sources.ransomware).toEqual({ ok: true, at: NOW.toISOString(), error: "" });
    expect(FEED.json("meta")).toEqual(meta);
  });

  it.each([
    ["HTTP 429", () => new Response("slow down", { status: 429 })],
    ["HTML body", () => new Response("<html>maintenance</html>")],
  ])("keeps last good claims when ransomware.live fails (%s)", async (_, failing) => {
    const prevAt = daysAgo(1);
    const existing = [claim("Prev", "G", daysAgo(1))];
    const FEED = kvStub({ claims: existing, meta: { sources: { ransomware: { ok: true, at: prevAt, error: "" } } } });
    const meta = await refresh({ FEED }, NOW, fetcher({ ransomware: failing }));
    expect(FEED.json("claims")).toEqual(existing);
    expect(meta.sources.ransomware.ok).toBe(false);
    expect(meta.sources.ransomware.at).toBe(prevAt);
    expect(meta.sources.ransomware.error).not.toBe("");
    expect(meta.sources.news.ok).toBe(true);
  });

  it("records the HTTP status in the error", async () => {
    const FEED = kvStub();
    const meta = await refresh({ FEED }, NOW, fetcher({ ransomware: () => new Response("", { status: 429 }) }));
    expect(meta.sources.ransomware.error).toBe("HTTP 429");
  });

  it("skips ransomware.live within 29 minutes and HIBP within 6 hours of the last success", async () => {
    const calls = [];
    const FEED = kvStub({ meta: { sources: {
      ransomware: { ok: true, at: new Date(NOW - 10 * 60e3).toISOString(), error: "" },
      hibp: { ok: true, at: new Date(NOW - 3 * 3600e3).toISOString(), error: "" },
    } } });
    await refresh({ FEED }, NOW, fetcher({ calls }));
    expect(calls).not.toContain(RECENT_URL);
    expect(calls).not.toContain(BREACHES_URL);
  });

  it("never stores a blocklisted victim", async () => {
    const FEED = kvStub({ blocklist: ["removed inc"] });
    await refresh({ FEED }, NOW, fetcher({ ransomware: [raw("Removed Inc", "G", daysAgo(0.2)), raw("Kept", "G", daysAgo(0.2))] }));
    expect(FEED.json("claims").map((c) => c.victim)).toEqual(["Kept"]);
  });

  it("applies a new blocklist entry to already-stored claims even when the fetch is skipped", async () => {
    const FEED = kvStub({
      claims: [claim("Gone", "G", daysAgo(1)), claim("Stay", "G", daysAgo(1))],
      blocklist: [claimId("Gone", "G")],
      meta: { sources: { ransomware: { ok: true, at: new Date(NOW - 60e3).toISOString(), error: "" } } },
    });
    await refresh({ FEED }, NOW, fetcher());
    expect(FEED.json("claims").map((c) => c.victim)).toEqual(["Stay"]);
  });
});

describe("security hardening", () => {
  it("drops future-dated claims and headlines beyond 1h clock skew", () => {
    const out = mergeClaims([], [claim("Future", "G", new Date(+NOW + 5 * 3600e3).toISOString()), claim("Now", "G", daysAgo(0))], NOW);
    expect(out.map((c) => c.victim)).toEqual(["Now"]);
  });

  it("drops future-dated headlines", async () => {
    const future = rss.replace("Tue, 22 Dec 2026", "Tue, 22 Dec 2099");
    const FEED = kvStub();
    await refresh({ FEED }, NOW, async (url) => NEWS_FEEDS.some((f) => f.url === url) ? new Response(future)
      : url === RECENT_URL ? new Response("[]") : new Response("[]"));
    expect(FEED.json("headlines")).toEqual([]);
  });

  it("compares ids exactly (case-sensitive base64url)", () => {
    const a = claim("A", "G", daysAgo(1));
    expect(applyBlocklist([a], [a.id.toLowerCase()])).toHaveLength(a.id === a.id.toLowerCase() ? 0 : 1);
    expect(applyBlocklist([a], [a.id])).toHaveLength(0);
  });

  it("canonicalises names: NFKC, zero-width chars, extra whitespace", () => {
    const list = [claim("Acme  Holdings", "G", daysAgo(1)), claim("Ｂｅｔａ Ltd", "G", daysAgo(1))];
    expect(applyBlocklist(list, [" acme​ holdings ", "beta ltd"])).toEqual([]);
  });

  it("matches a blocklisted domain", () => {
    const list = [claim("Renamed Co", "G", daysAgo(1), { domain: "renamed.com" })];
    expect(applyBlocklist(list, ["www.Renamed.com"])).toEqual([]);
  });

  it("applies the blocklist to stored breaches even when HIBP isn't due", async () => {
    const b = (name) => ({ name, title: name, domain: "", breachDate: "2026-12-01", addedDate: daysAgo(2), pwnCount: 1, dataClasses: [], url: "" });
    const FEED = kvStub({
      breaches: [b("Gone"), b("Stay")], blocklist: ["gone"],
      meta: { sources: { hibp: { ok: true, at: daysAgo(0.01), error: "" } } },
    });
    await refresh({ FEED }, NOW, fetcher());
    expect(FEED.json("breaches").map((x) => x.name)).toEqual(["Stay"]);
  });
});

describe("canon", () => {
  it.each(["⁦", "‮", "️", "͏"])("strips invisible U+%s", (ch) => {
    expect(canon(`Acme${ch} Holdings`)).toBe("acme holdings");
  });
});

describe("canon recomposition", () => {
  it("recomposes after stripping an ignorable between a letter and a combining mark", () => {
    expect(canon("Cafe​́ Ltd")).toBe(canon("Café Ltd"));
  });
});

describe("review fixes", () => {
  it("treats a 200 whose records all fail to normalise as an error", async () => {
    const FEED = kvStub();
    const meta = await refresh({ FEED }, NOW, fetcher({ ransomware: [{ name: "renamed field", grp: "x" }] }));
    expect(meta.sources.ransomware.ok).toBe(false);
    expect(meta.sources.ransomware.error).toMatch(/no valid records/);
  });

  it("a failing KV write for one source does not lose the other sources' meta", async () => {
    const FEED = kvStub();
    const realPut = FEED.put.bind(FEED);
    FEED.put = async (k, v) => { if (k === "headlines") throw new Error("kv down"); return realPut(k, v); };
    await expect(refresh({ FEED }, NOW, fetcher({ ransomware: [raw("A Corp", "G", daysAgo(0.1))] }))).resolves.toBeTruthy();
    expect(FEED.json("meta").sources.ransomware.ok).toBe(true);
    expect(FEED.json("meta").sources.news.ok).toBe(false);
  });

  it("refreshes only the requested sources", async () => {
    const calls = [];
    await refresh({ FEED: kvStub() }, NOW, fetcher({ calls }), ["hibp"]);
    expect(calls).toEqual([BREACHES_URL]);
  });

  it("writes a single snapshot key the API can read in one go", async () => {
    const FEED = kvStub();
    await refresh({ FEED }, NOW, fetcher({ ransomware: [raw("A Corp", "G", daysAgo(0.1))] }));
    const snap = FEED.json("snapshot");
    expect(Object.keys(snap).sort()).toEqual(["breaches", "claims", "headlines", "meta"]);
    expect(snap.claims[0].victim).toBe("A Corp");
  });
});
