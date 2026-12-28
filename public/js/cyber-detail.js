// /cyberattacks/<id> detail page (served via a Firebase rewrite to /cyberattack.html).
const ID_RE = /^\/cyberattacks\/([A-Za-z0-9_-]{1,200})\/?$/;

/** @returns {string|null} */
export function idFromPath(pathname) {
  const m = ID_RE.exec(pathname);
  return m ? m[1] : null;
}

const fmtDate = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const regionName = (code) => {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code; } catch { return code; }
};

/** Detail page nodes for one enriched claim (no nulls: optional parts are filtered out). */
export function renderClaim({ claim: c, hibp, news, groupCount7d }, { h, relTime, flag, attribution }) {
  const attackDiffers = c.attackdate && Math.abs(Date.parse(c.attackdate) - Date.parse(c.discovered)) > 864e5;
  const facts = [
    ["claimed by", c.group],
    c.country ? ["country", `${flag(c.country)} ${regionName(c.country)}`] : null,
    c.sector ? ["sector", c.sector] : null,
    ["claimed", fmtDate(c.discovered), relTime(c.discovered)],
    attackDiffers ? ["reported attack date", fmtDate(c.attackdate)] : null,
  ].filter(Boolean);

  return [
    h("p", { class: "cy-crumb" }, h("a", { href: "/cyberattacks" }, "← all cyberattacks")),
    h("div", { class: "cy-live" }, h("span", { class: "live-dot", "aria-hidden": "true" }), "RANSOMWARE CLAIM"),
    h("h1", { class: "page-title cy-victim" }, c.victim),
    h("p", { class: "lede" }, "claimed by ", h("b", {}, c.group)),
    h("p", { class: "cy-disclaimer" }, "This is a claim published by a ransomware group on its leak site, collected by Ransomware.live. A claim is not confirmation that a breach happened."),
    hibp ? h("a", { class: "cy-badge", href: hibp.url, target: "_blank", rel: "noopener" },
      // Worded as a listing, not a confirmation: the HIBP breach may not be the one this group claims.
      `Have I Been Pwned lists a breach of this organisation · breached ${fmtDate(hibp.breachDate)} · ${Number(hibp.pwnCount).toLocaleString("en-GB")} accounts ↗`) : null,
    h("dl", { class: "cy-facts" }, ...facts.map(([k, v, sub]) =>
      h("div", { class: "tile" }, h("dt", {}, k), h("dd", { title: v }, v), sub ? h("small", { class: "sub" }, sub) : null))),
    h("p", { class: "cy-group" }, h("b", {}, c.group), ` has made ${groupCount7d} claim${groupCount7d === 1 ? "" : "s"} in the last 7 days.`),
    news?.length ? h("section", {},
      h("div", { class: "sec-head" }, h("h2", {}, h("span", { class: "sym" }, "//"), " in the news"), h("div", { class: "rule" })),
      h("ol", { class: "cy-news" }, ...news.map((n) => h("li", {},
        h("a", { class: "cy-row", href: n.link, target: "_blank", rel: "noopener" },
          h("span", { class: "t" }, n.title, " ↗"), h("span", { class: "m" }, `${n.source} · ${relTime(n.published)}`)))))) : null,
    h("p", { class: "cy-actions" },
      h("a", { class: "coffee", href: c.url, target: "_blank", rel: "noopener" }, "Full record on Ransomware.live →")),
    h("p", { class: "cy-removal" }, "Listed in error or want this removed? → ",
      h("a", { href: `/contact?topic=removal&ref=${encodeURIComponent(c.id)}` }, "contact")),
    h("p", { class: "cy-source" }, attribution("ransomware"), hibp ? " · " : null, hibp ? attribution("hibp") : null),
  ].filter(Boolean);
}

async function initDetail() {
  const { h, relTime, flag, attribution } = await import("./cyber-common.js?v=1");
  const root = document.getElementById("detail");
  const id = idFromPath(location.pathname);

  const gone = () => root.replaceChildren(
    h("h1", { class: "page-title" }, "Claim not found"),
    h("p", { class: "lede" }, "This claim is no longer in our 30-day window."),
    h("p", { class: "cy-actions" },
      h("a", { class: "coffee", href: "https://www.ransomware.live", target: "_blank", rel: "noopener" }, "Search Ransomware.live ↗"),
      h("a", { class: "coffee", href: "/cyberattacks" }, "← all cyberattacks")));

  if (!id) { gone(); return; }
  let data;
  try {
    const res = await fetch(`${(await import("./config.js?v=1")).API_BASE}/v1/claims/${id}`, { signal: AbortSignal.timeout(10000) });
    if (res.status === 404) { gone(); return; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch {
    root.replaceChildren(h("h1", { class: "page-title" }, "Unavailable right now"),
      h("p", { class: "lede" }, "The cyberattacks feed couldn't be reached. Please try again in a minute."),
      h("p", { class: "cy-actions" }, h("a", { class: "coffee", href: "/cyberattacks" }, "← all cyberattacks")));
    return;
  }

  document.title = `${data.claim.victim} — claimed by ${data.claim.group} · shedeploys`;
  root.replaceChildren(...renderClaim(data, { h, relTime, flag, attribution }));
}

if (typeof document !== "undefined" && document.getElementById("detail")) initDetail();
