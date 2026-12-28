import { describe, it, expect } from "vitest";
import { normalizeBreach, fetchBreaches } from "../src/sources/hibp.js";
import fixture from "./fixtures/breaches.json" with { type: "json" };

describe("normalizeBreach", () => {
  it("maps HIBP fields and links to the HIBP breach page", () => {
    expect(normalizeBreach(fixture[0])).toEqual({
      name: "ExampleCorp", title: "Example Corp", domain: "example.com",
      breachDate: "2026-12-01", addedDate: "2026-12-20T10:00:00.000Z", pwnCount: 84944,
      dataClasses: ["Email addresses", "Names"], url: "https://haveibeenpwned.com/Breach/ExampleCorp",
    });
  });
  it("never includes the Description HTML", () => {
    expect(JSON.stringify(normalizeBreach(fixture[0]))).not.toContain("Leaked");
  });
  it("excludes sensitive, spam-list, fabricated and retired breaches", () => {
    expect(fixture.slice(1).map(normalizeBreach)).toEqual([null, null, null, null]);
  });
});

describe("fetchBreaches", () => {
  it("fetches the public breaches endpoint and filters", async () => {
    let url;
    const out = await fetchBreaches(async (u) => { url = u; return new Response(JSON.stringify(fixture)); });
    expect(url).toBe("https://haveibeenpwned.com/api/v3/breaches");
    expect(out.map((b) => b.name)).toEqual(["ExampleCorp"]);
  });
});
