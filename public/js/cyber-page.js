// /cyberattacks page: pure helpers (unit-tested) + page init.
const DAY = 864e5;

const countBy = (items, key) => {
  const m = new Map();
  for (const it of items) if (it[key]) m.set(it[key], (m.get(it[key]) ?? 0) + 1);
  return m;
};
/** Highest count, ties broken alphabetically; "" when empty. */
const top = (m) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? "";

/** One globe marker per country, sized 0.03–0.1 by share of the busiest country. */
export function markersFromClaims(claims, centroids, _now) {
  const counts = countBy(claims, "country");
  const max = Math.max(0, ...counts.values());
  return [...counts]
    .filter(([code]) => centroids[code])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([code, n]) => ({ location: centroids[code], size: Math.round((0.03 + 0.07 * n / max) * 1000) / 1000 }));
}

/** @returns {{last24h:number, last7d:number, topGroup:string, topCountry:string}} */
export function stats(claims, now) {
  const age = (c) => now - Date.parse(c.discovered);
  const week = claims.filter((c) => age(c) <= 7 * DAY);
  return {
    last24h: claims.filter((c) => age(c) <= DAY).length,
    last7d: week.length,
    topGroup: top(countBy(week, "group")),
    topCountry: top(countBy(week, "country")),
  };
}

/** Plain-language notice when the claims feed is over 6 h old; "" otherwise. */
export function staleNotice(updatedAt, now) {
  const t = Date.parse(updatedAt ?? "");
  if (Number.isNaN(t)) return "";
  const hrs = Math.floor((now - t) / 3600e3);
  if (hrs < 6) return "";
  const age = hrs < 24 ? `${hrs}h` : `${Math.floor(hrs / 24)}d`;
  return `The claims feed hasn't updated for ${age} — Ransomware.live may be unavailable. Showing the last data we received.`;
}

export function filterClaims(claims, { group = "", country = "" } = {}) {
  return claims.filter((c) => (!group || c.group === group) && (!country || c.country === country));
}

// ---------- page ----------
const regionName = (code) => {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code; } catch { return code; }
};

async function initPage() {
  const { h, relTime, flag, getJson, attribution } = await import("./cyber-common.js?v=1");
  const $ = (id) => document.getElementById(id);
  const now = new Date();
  const unavailable = (el) => el.replaceChildren(h("li", { class: "cy-empty" }, "Unavailable right now."));

  const [claimsR, newsR, breachR, centroidsR] = await Promise.allSettled([
    getJson("/v1/claims"), getJson("/v1/news"), getJson("/v1/breaches"),
    fetch("/data/country-centroids.json").then((r) => r.json()),
  ]);

  // Claims, stats, filters, globe
  $("claimsSource").replaceChildren(attribution("ransomware"));
  $("stats").removeAttribute("aria-busy");
  if (claimsR.status === "fulfilled") {
    const claims = claimsR.value.claims ?? [];
    const s = stats(claims, now);
    const show = { last24h: String(s.last24h), last7d: String(s.last7d), topGroup: s.topGroup || "—",
      topCountry: s.topCountry ? `${flag(s.topCountry)} ${regionName(s.topCountry)}` : "—" };
    for (const dd of document.querySelectorAll("[data-stat]")) { dd.textContent = show[dd.dataset.stat]; dd.title = dd.textContent; }
    if (claimsR.value.updatedAt) $("claimsSource").append(` · updated ${relTime(claimsR.value.updatedAt, now)}`);
    const stale = staleNotice(claimsR.value.updatedAt, now);
    if (stale) { $("staleNote").textContent = stale; $("staleNote").hidden = false; }

    const fill = (sel, values, label) => sel.append(...values.map((v) => h("option", { value: v }, label(v))));
    fill($("fGroup"), [...new Set(claims.map((c) => c.group))].sort((a, b) => a.localeCompare(b)), (v) => v);
    fill($("fCountry"), [...new Set(claims.map((c) => c.country).filter(Boolean))].sort((a, b) => regionName(a).localeCompare(regionName(b))),
      (v) => `${flag(v)} ${regionName(v)}`);

    const renderList = () => {
      const list = filterClaims(claims, { group: $("fGroup").value, country: $("fCountry").value });
      $("claimsCount").textContent = `${list.length} claim${list.length === 1 ? "" : "s"}`;
      if (!list.length) {
        const msg = claims.length ? "No claims match these filters." : "No ransomware claims in the last 7 days yet — the feed refreshes every 30 minutes.";
        $("claimsList").replaceChildren(h("li", { class: "cy-empty" }, msg));
        return;
      }
      $("claimsList").replaceChildren(...list.slice(0, 300).map((c) => h("li", {},
        h("a", { class: "cy-row", href: `/cyberattacks/${encodeURIComponent(c.id)}` },
          h("span", { class: "t", title: c.victim }, c.victim, c.country ? ` ${flag(c.country)}` : ""),
          h("span", { class: "r" }, h("time", { datetime: c.discovered }, relTime(c.discovered, now))),
          h("span", { class: "m" }, "claimed by ", h("b", {}, c.group),
            c.country ? ` · ${regionName(c.country)}` : "", c.sector ? h("span", { class: "chip-s" }, c.sector) : null)))));
    };
    $("fGroup").addEventListener("change", renderList);
    $("fCountry").addEventListener("change", renderList);
    renderList();

  } else {
    unavailable($("claimsList"));
  }
  // The globe spins even when claims are unavailable — it just has no markers.
  const mapped = claimsR.status === "fulfilled" ? claimsR.value.claims ?? [] : [];
  if (centroidsR.status === "fulfilled") startGlobe(mapped, centroidsR.value, now, h, flag);

  // AI breach news
  if (newsR.status === "fulfilled") {
    const items = newsR.value.headlines ?? [];
    $("newsList").replaceChildren(...(items.length ? items.map((n) => h("li", {},
      h("a", { class: "cy-row", href: n.link, target: "_blank", rel: "noopener" },
        h("span", { class: "t" }, n.title, " ↗"),
        h("span", { class: "m" }, n.source, " · ", relTime(n.published, now))))) : [h("li", { class: "cy-empty" }, "No AI-related breach news in the last two weeks.")]));
  } else unavailable($("newsList"));

  // HIBP confirmed breaches
  $("breachSource").replaceChildren(attribution("hibp"));
  if (breachR.status === "fulfilled") {
    const items = breachR.value.breaches ?? [];
    $("breachList").replaceChildren(...(items.length ? items.map((b) => h("li", {},
      h("a", { class: "cy-row", href: b.url, target: "_blank", rel: "noopener" },
        h("span", { class: "t" }, b.title, " ↗"),
        h("span", { class: "r" }, `${Number(b.pwnCount).toLocaleString("en-GB")} accounts`),
        h("span", { class: "m" }, `added ${relTime(b.addedDate, now)}`, b.dataClasses?.length ? ` · ${b.dataClasses.slice(0, 3).join(", ")}` : "")))) : [h("li", { class: "cy-empty" }, "No newly confirmed breaches in the last 90 days.")]));
  } else unavailable($("breachList"));
}

async function startGlobe(claims, centroids, now, h, flag) {
  const canvas = document.getElementById("globe");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const recent = new Set(claims.filter((c) => now - Date.parse(c.discovered) <= DAY).map((c) => c.country));
  const byLoc = new Map(Object.entries(centroids).map(([k, v]) => [v.join(","), k]));
  const markers = markersFromClaims(claims, centroids, now).map((m) => ({
    ...m, color: recent.has(byLoc.get(m.location.join(","))) ? [1, 0.37, 0.62] : [0.7, 0.36, 1],
  }));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = () => Math.round(canvas.offsetWidth * dpr);
  let phi = 0.6;
  const theta = 0.28;

  const probe = document.createElement("canvas");
  const webgl = !!(probe.getContext("webgl2") || probe.getContext("webgl"));
  let globe;
  if (webgl) {
    const { default: createGlobe } = await import("../vendor/cobe-2.2.1.js");
    globe = createGlobe(canvas, {
      devicePixelRatio: dpr, width: size(), height: size(), phi, theta,
      dark: 1, diffuse: 1.4, mapSamples: 20000, mapBrightness: 10, mapBaseBrightness: 0.04,
      baseColor: [0.36, 0.3, 0.56], markerColor: [0.7, 0.36, 1], glowColor: [0.42, 0.24, 0.62],
      markers, markerElevation: 0.02,
    });
  } else if (canvas.getContext("2d")) {
    // No WebGL (e.g. Chrome with graphics acceleration off): same globe drawn with Canvas 2D.
    const [{ createGlobe2D }, dots] = await Promise.all([
      import("./globe2d.js?v=1"),
      fetch("/data/land-dots.json").then((r) => r.json()).catch(() => []),
    ]);
    canvas.width = size(); canvas.height = size();
    globe = createGlobe2D(canvas, { dots, markers, phi, theta });
  } else {
    // Last resort: a plain list of the most targeted countries.
    const counts = new Map();
    for (const c of claims) if (c.country) counts.set(c.country, (counts.get(c.country) ?? 0) + 1);
    const top10 = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const list = document.getElementById("countryList");
    list.append(
      h("li", { class: "cy-countries-head" }, h("span", {}, "most targeted countries · 7 days"), h("span", {}, "claims")),
      ...(top10.length
        ? top10.map(([code, n]) => h("li", {}, h("span", {}, `${flag(code)} ${regionName(code)}`), h("span", {}, String(n))))
        : [h("li", { class: "cy-empty" }, "No claims to map yet.")]));
    list.hidden = false;
    canvas.hidden = true;
    return;
  }

  addEventListener("resize", () => globe.update({ width: size(), height: size() }));
  if (reduced) return;
  const spin = () => {
    if (document.visibilityState === "visible") { phi += 0.003; globe.update({ phi }); }
    requestAnimationFrame(spin);
  };
  requestAnimationFrame(spin);
}

if (typeof document !== "undefined" && document.getElementById("claimsList")) initPage();
