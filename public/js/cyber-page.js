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

export function filterClaims(claims, { group = "", country = "" } = {}) {
  return claims.filter((c) => (!group || c.group === group) && (!country || c.country === country));
}
