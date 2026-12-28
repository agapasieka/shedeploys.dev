import { cleanText, getJson } from "../types.js";

export const BREACHES_URL = "https://haveibeenpwned.com/api/v3/breaches";

/** @returns {import("../types.js").Breach|null} */
export function normalizeBreach(raw) {
  if (!raw?.Name || raw.IsSensitive || raw.IsSpamList || raw.IsFabricated || raw.IsRetired) return null;
  const added = Date.parse(raw.AddedDate);
  if (Number.isNaN(added)) return null;
  return {
    name: cleanText(raw.Name, 120),
    title: cleanText(raw.Title || raw.Name, 200),
    domain: cleanText(raw.Domain, 253).toLowerCase().replace(/^www\./, ""),
    breachDate: cleanText(raw.BreachDate, 10),
    addedDate: new Date(added).toISOString(),
    pwnCount: Number(raw.PwnCount) || 0,
    dataClasses: Array.isArray(raw.DataClasses) ? raw.DataClasses.map((d) => cleanText(d, 80)).slice(0, 20) : [],
    url: `https://haveibeenpwned.com/Breach/${encodeURIComponent(raw.Name)}`,
  };
}

/** @returns {Promise<import("../types.js").Breach[]>} */
export async function fetchBreaches(fetchFn) {
  const data = await getJson(fetchFn, BREACHES_URL);
  if (!Array.isArray(data)) throw new Error("HIBP: response is not an array");
  return data.map(normalizeBreach).filter(Boolean);
}
