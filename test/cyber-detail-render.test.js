// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { renderClaim } from "../public/js/cyber-detail.js";
import * as common from "../public/js/cyber-common.js";

const NOW = new Date();
const data = {
  claim: { id: "QQ", victim: "Example Corp", group: "Akira", country: "", sector: "", discovered: NOW.toISOString(), attackdate: "", url: "https://www.ransomware.live/id/QQ" },
  hibp: null, news: [], groupCount7d: 1,
};

describe("renderClaim", () => {
  it("never renders a literal null/undefined when optional parts are missing", () => {
    const root = document.createElement("main");
    root.replaceChildren(...renderClaim(data, common));
    expect(root.textContent).not.toMatch(/\bnull\b|\bundefined\b/);
  });
  it("links removal to the pre-filled contact form", () => {
    const root = document.createElement("main");
    root.replaceChildren(...renderClaim(data, common));
    expect(root.querySelector(".cy-removal a").getAttribute("href")).toBe("/contact?topic=removal&ref=QQ");
    expect(root.textContent).toContain("Akira has made 1 claim in the last 7 days.");
  });
});

describe("HIBP wording", () => {
  it("says HIBP lists a breach of the organisation, never that it confirms the claim", () => {
    const root = document.createElement("main");
    const hibp = { name: "Ex", title: "Example Corp", breachDate: "2026-12-01", addedDate: "2026-12-20T10:00:00.000Z", pwnCount: 84944, dataClasses: [], url: "https://haveibeenpwned.com/Breach/Ex" };
    root.replaceChildren(...renderClaim({ ...data, hibp }, common));
    const badge = root.querySelector(".cy-badge").textContent;
    expect(badge).toBe("Have I Been Pwned lists a breach of this organisation · breached 1 Dec 2026 · 84,944 accounts ↗");
    expect(root.textContent).not.toMatch(/Confirmed by/);
  });
});
