import { cleanText, USER_AGENT } from "../types.js";

export const NEWS_FEEDS = [
  { source: "The Record", url: "https://therecord.media/feed" },
  { source: "The Hacker News", url: "https://feeds.feedburner.com/TheHackersNews" },
  { source: "DataBreaches.net", url: "https://databreaches.net/feed/" },
];

// "AI" only as a capitalised word, so "Fair"/"Maine" never match.
const AI_UPPER = /\bAI\b|\bGenAI\b/;
const AI_TERMS = /artificial intelligence|machine learning|\bLLMs?\b|chatgpt|openai|anthropic|\bclaude\b|google gemini|gemini ai|copilot|deepfakes?|prompt injection|chatbots?|agentic|generative ai/i;

export const isAiRelated = (text) => AI_UPPER.test(text) || AI_TERMS.test(text);

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
// Strip until nothing changes: one pass can leave fragments of nested tags.
function stripTags(s) {
  let prev;
  do {
    prev = s;
    s = s.replace(/<[^>]*>/g, "");
  } while (s !== prev);
  return s;
}
function decode(s) {
  const text = stripTags(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
  // Entity-encoded tags only appear after decoding. Headlines are plain text,
  // so drop them, then any stray brackets.
  return stripTags(text).replace(/[<>]/g, "");
}
const tag = (item, name) => {
  const m = item.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decode(m[1]) : "";
};

/** @returns {import("../types.js").Headline[]} */
export function parseRss(xml, source) {
  const out = [];
  for (const [, item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const title = cleanText(tag(item, "title"), 300);
    const link = cleanText(tag(item, "link"), 1000);
    const t = Date.parse(tag(item, "pubDate"));
    if (!title || !/^https?:\/\//i.test(link) || Number.isNaN(t)) continue;
    // Title only: summaries/roundups mention AI incidentally (false positives on live data).
    out.push({ title, link, source, published: new Date(t).toISOString(), ai: isAiRelated(title) });
  }
  return out;
}

/** Fetch all feeds; one failing feed doesn't block the others. Throws only if all fail. */
export async function fetchHeadlines(fetchFn) {
  const results = await Promise.allSettled(NEWS_FEEDS.map(async ({ source, url }) => {
    const res = await fetchFn(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`${source}: HTTP ${res.status}`);
    return parseRss(await res.text(), source);
  }));
  const ok = results.filter((r) => r.status === "fulfilled");
  if (!ok.length) throw new Error(results.map((r) => r.reason?.message).join("; "));
  return ok.flatMap((r) => r.value);
}
