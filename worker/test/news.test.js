import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseRss, isAiRelated, fetchHeadlines, NEWS_FEEDS } from "../src/sources/news.js";

const xml = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8");

describe("parseRss", () => {
  const items = parseRss(xml("therecord.xml"), "The Record");
  it("extracts title, link, source, ISO date and ai flag", () => {
    expect(items[0]).toEqual({
      title: "OpenAI confirms data exposure at vendor & partner",
      link: "https://therecord.media/openai-vendor",
      source: "The Record",
      published: "2026-12-21T14:00:00.000Z",
      ai: true,
    });
  });
  it("decodes numeric entities and marks non-AI items", () => {
    expect(items[1].title).toBe("Example Corp hit by ransomware ’attack’");
    expect(items[1].ai).toBe(false);
  });
  it("skips items without an http(s) link", () => {
    expect(items).toHaveLength(2);
  });
  it("flags AI from the title only, not an incidental summary mention", () => {
    const x = '<rss><channel><item><title>PaperCut warns of exploited flaws</title><link>https://a.example/p</link>' +
      '<pubDate>Tue, 22 Dec 2026 08:00:00 +0000</pubDate><description>Also: AI news roundup</description></item></channel></rss>';
    expect(parseRss(x, "X")[0].ai).toBe(false);
  });
  it("leaves no angle brackets from nested or entity-encoded tags", () => {
    const x = '<rss><channel><item><title>&lt;scr&lt;script&gt;ipt&gt;alert(1)&lt;/script&gt; Breach at <b>Acme</b></title>' +
      '<link>https://a.example/p</link><pubDate>Tue, 22 Dec 2026 08:00:00 +0000</pubDate></item></channel></rss>';
    const [i] = parseRss(x, "X");
    expect(i.title).not.toMatch(/[<>]/);
    expect(i.title).toContain("Breach at Acme");
  });
  it("unwraps CDATA and strips tags", () => {
    const [i] = parseRss(xml("thehackernews.xml"), "The Hacker News");
    expect(i.title).toBe("Prompt injection flaw in Copilot exposes secrets");
    expect(i.ai).toBe(true);
  });
});

describe("isAiRelated", () => {
  it.each([
    "Hackers abuse ChatGPT plugins", "Prompt injection flaw in Copilot", "Deepfake CFO scam",
    "OpenAI confirms data exposure", "New AI agent leaks secrets",
  ])("true: %s", (t) => expect(isAiRelated(t)).toBe(true));
  it.each([
    "Airline breach", "Maine school district hit", "Fair and balanced", "Model railway club",
  ])("false: %s", (t) => expect(isAiRelated(t)).toBe(false));
});

describe("fetchHeadlines", () => {
  it("isolates a failing feed", async () => {
    const fetchFn = async (url) => url === NEWS_FEEDS[0].url
      ? new Response("forbidden", { status: 403 })
      : new Response(xml("thehackernews.xml"));
    const out = await fetchHeadlines(fetchFn);
    expect(out.length).toBe(NEWS_FEEDS.length - 1);
    expect(out.every((h) => h.source !== NEWS_FEEDS[0].source)).toBe(true);
  });
  it("throws when every feed fails", async () => {
    await expect(fetchHeadlines(async () => new Response("", { status: 500 }))).rejects.toThrow();
  });
});
