// Shared helpers for the cyberattacks widget and pages. All scraped text goes
// through h() → textContent; nothing from the feed is ever parsed as HTML.
import { API_BASE } from "./config.js?v=1";

/** "just now" | "2m ago" | "5h ago" | "3d ago" */
export function relTime(iso, now = new Date()) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const s = Math.floor((now - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** ISO-2 → regional-indicator flag; "" for anything else. */
const FLAG_ALIASES = { UK: "GB" };
// User-assigned ISO ranges have no flag emoji and render as boxed letters.
const NO_FLAG = /^(AA|Q[M-Z]|X[A-Z]|ZZ)$/;
let regionNames;
try { regionNames = new Intl.DisplayNames(["en"], { type: "region" }); } catch { regionNames = null; }

export function flag(code) {
  if (!/^[A-Z]{2}$/.test(code ?? "")) return "";
  const cc = FLAG_ALIASES[code] ?? code;
  if (NO_FLAG.test(cc)) return "";
  if (regionNames && regionNames.of(cc) === cc) return "";
  return String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/**
 * Latest 5 from incoming. `added` = ids never seen this visit (`seen` defaults to
 * the ids currently shown); `changed` = the shown list differs, in content or order.
 */
export function mergeFeed(current, incoming, seen = new Set(current.map((c) => c.id))) {
  const items = incoming.slice(0, 5);
  const added = new Set(items.filter((c) => !seen.has(c.id)).map((c) => c.id));
  const changed = items.length !== current.length || items.some((c, i) => c.id !== current[i].id);
  return { items, added, changed };
}

const SAFE_HREF = /^(https?:\/\/|\/(?!\/))/i;

/** Tiny DOM builder. Strings become text nodes; href only for http(s) or site paths. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "href") { if (SAFE_HREF.test(String(v))) el.setAttribute("href", v); }
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** GET API_BASE + path as JSON; throws on non-2xx or after 10 s. */
export async function getJson(path) {
  const res = await fetch(API_BASE + path, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Required attribution lines. */
export function attribution(kind) {
  return kind === "hibp"
    ? h("span", { class: "attrib" }, "Source: ", h("a", { href: "https://haveibeenpwned.com", target: "_blank", rel: "noopener" }, "Have I Been Pwned"), " (CC BY 4.0)")
    : h("span", { class: "attrib" }, "Source: ", h("a", { href: "https://ransomware.live", target: "_blank", rel: "noopener" }, "Ransomware.live"));
}
