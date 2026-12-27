import { describe, it, expect } from "vitest";
import { markersFromClaims, stats, filterClaims } from "../public/js/cyber-page.js";

const NOW = new Date("2026-12-27T12:00:00Z");
const ago = (h) => new Date(+NOW - h * 3600e3).toISOString();
const c = (victim, group, country, hoursAgo) => ({ id: victim, victim, group, country, sector: "", discovered: ago(hoursAgo), attackdate: "", url: "" });
const CENTROIDS = { US: [37.09, -95.71], DE: [51.17, 10.45] };

describe("markersFromClaims", () => {
  it("makes one marker per country sized by share of the max count", () => {
    const m = markersFromClaims([c("a", "G", "US", 1), c("b", "G", "US", 2), c("c", "G", "DE", 3)], CENTROIDS, NOW);
    expect(m).toEqual([
      { location: [37.09, -95.71], size: 0.1 },
      { location: [51.17, 10.45], size: 0.065 },
    ]);
  });
  it("skips countries without a centroid or code", () => {
    expect(markersFromClaims([c("a", "G", "ZZ", 1), c("b", "G", "", 1)], CENTROIDS, NOW)).toEqual([]);
  });
  it("returns [] for no claims", () => expect(markersFromClaims([], CENTROIDS, NOW)).toEqual([]));
});

describe("stats", () => {
  it("counts 24h and 7d and finds the top group and country", () => {
    const s = stats([c("a", "Akira", "US", 1), c("b", "Qilin", "DE", 30), c("c", "Akira", "US", 50), c("d", "Qilin", "DE", 200)], NOW);
    expect(s).toEqual({ last24h: 1, last7d: 3, topGroup: "Akira", topCountry: "US" });
  });
  it("breaks ties alphabetically", () => {
    expect(stats([c("a", "Qilin", "US", 1), c("b", "Akira", "DE", 1)], NOW)).toMatchObject({ topGroup: "Akira", topCountry: "DE" });
  });
  it("ignores empty country codes for the top country", () => {
    expect(stats([c("a", "G", "", 1), c("b", "G", "", 1), c("c", "G", "US", 1)], NOW).topCountry).toBe("US");
  });
  it("returns zeros and empty strings for no claims", () => {
    expect(stats([], NOW)).toEqual({ last24h: 0, last7d: 0, topGroup: "", topCountry: "" });
  });
});

describe("filterClaims", () => {
  const list = [c("a", "Akira", "US", 1), c("b", "Qilin", "US", 1), c("c", "Akira", "DE", 1)];
  it("filters by group and country together", () => {
    expect(filterClaims(list, { group: "Akira", country: "US" }).map((x) => x.id)).toEqual(["a"]);
  });
  it("treats empty filters as all", () => {
    expect(filterClaims(list, { group: "", country: "" })).toHaveLength(3);
    expect(filterClaims(list, {})).toHaveLength(3);
  });
});

import { staleNotice } from "../public/js/cyber-page.js";
describe("staleNotice", () => {
  it("is empty while data is under 6 hours old", () => expect(staleNotice(ago(5), NOW)).toBe(""));
  it("says plainly when the claims feed hasn't updated for over 6 hours", () =>
    expect(staleNotice(ago(30), NOW)).toBe("The claims feed hasn't updated for 1d — Ransomware.live may be unavailable. Showing the last data we received."));
  it("treats a missing timestamp as unknown, not stale", () => expect(staleNotice(null, NOW)).toBe(""));
});
