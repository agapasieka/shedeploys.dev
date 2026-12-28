// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { relTime, flag, mergeFeed, h } from "../public/js/cyber-common.js";

const NOW = new Date("2026-12-27T12:00:00Z");
const ago = (ms) => new Date(+NOW - ms).toISOString();

describe("relTime", () => {
  it("says just now under a minute and for future times", () => {
    expect(relTime(ago(30e3), NOW)).toBe("just now");
    expect(relTime(ago(-3600e3), NOW)).toBe("just now");
  });
  it("formats minutes, hours, days", () => {
    expect(relTime(ago(2 * 60e3), NOW)).toBe("2m ago");
    expect(relTime(ago(5 * 3600e3), NOW)).toBe("5h ago");
    expect(relTime(ago(3 * 864e5), NOW)).toBe("3d ago");
  });
  it("returns empty for an invalid date", () => expect(relTime("nope", NOW)).toBe(""));
});

describe("flag", () => {
  it("turns ISO-2 into a flag emoji", () => expect(flag("US")).toBe("🇺🇸"));
  it("returns empty for missing or invalid codes", () => {
    expect(flag("")).toBe("");
    expect(flag("ZZZ")).toBe("");
    expect(flag(undefined)).toBe("");
  });
  it("shows the UK flag for the non-ISO code UK", () => expect(flag("UK")).toBe("🇬🇧"));
  it("returns empty for user-assigned or unknown codes instead of boxed letters", () => {
    for (const code of ["ZZ", "XX", "AA", "QO", "XK"]) expect(flag(code)).toBe("");
  });
  it("still flags EU and UN", () => {
    expect(flag("EU")).toBe("🇪🇺");
    expect(flag("UN")).toBe("🇺🇳");
  });
});

describe("mergeFeed", () => {
  const c = (id) => ({ id });
  it("returns incoming order capped at 5 and marks unseen ids as added", () => {
    const out = mergeFeed([c("a"), c("b")], [c("x"), c("a"), c("b"), c("c"), c("d"), c("e")]);
    expect(out.items.map((i) => i.id)).toEqual(["x", "a", "b", "c", "d"]);
    expect([...out.added].sort()).toEqual(["c", "d", "x"]);
  });
  it("adds nothing when the feed hasn't changed", () => {
    const out = mergeFeed([c("a")], [c("a")]);
    expect(out.added.size).toBe(0);
    expect(out.changed).toBe(false);
  });
  it("does not re-mark an item already seen earlier in the visit", () => {
    const seen = new Set(["a", "b", "old"]);
    const out = mergeFeed([c("a"), c("b")], [c("old"), c("a"), c("b")], seen);
    expect(out.added.size).toBe(0);
    expect(out.changed).toBe(true);
  });
  it("reports a reorder with no new items as changed", () => {
    const out = mergeFeed([c("a"), c("b")], [c("b"), c("a")]);
    expect(out.added.size).toBe(0);
    expect(out.changed).toBe(true);
  });
});

describe("h", () => {
  it("renders children as text, never HTML", () => {
    expect(h("span", {}, "<img src=x onerror=alert(1)>").innerHTML).toBe("&lt;img src=x onerror=alert(1)&gt;");
  });
  it("refuses javascript: hrefs but keeps http(s) and site paths", () => {
    expect(h("a", { href: "javascript:alert(1)" }).hasAttribute("href")).toBe(false);
    expect(h("a", { href: "https://ransomware.live" }).getAttribute("href")).toBe("https://ransomware.live");
    expect(h("a", { href: "/cyberattacks" }).getAttribute("href")).toBe("/cyberattacks");
    expect(h("a", { href: "//evil.com" }).hasAttribute("href")).toBe(false);
  });
  it("sets class, attributes and nested nodes", () => {
    const el = h("li", { class: "row", "data-id": "x" }, h("b", {}, "G"), " tail");
    expect(el.className).toBe("row");
    expect(el.dataset.id).toBe("x");
    expect(el.textContent).toBe("G tail");
  });
});
