// Home page "● LIVE CYBERATTACKS" widget: latest 5 ransomware claims, real pace.
import { relTime, flag, mergeFeed, h, getJson, attribution } from "./cyber-common.js?v=2";

const POLL_MS = 60_000;
const TICK_MS = 30_000;
const NEW_BADGE_MS = 10_000;
const STALE_MS = 6 * 3600e3;

const aside = document.querySelector(".live");
const list = document.getElementById("liveList");
const note = document.getElementById("liveNote");
const sourceSlot = document.getElementById("liveSource");
const age = document.getElementById("liveAge");

let shown = [];       // items currently rendered (with .id)
const seenIds = new Set(); // every id shown this visit, so NEW never repeats
let mode = null;      // "claims" | "breaches"
let updatedAt = null;
let lastFetch = 0;
let loaded = false;

function claimRow(c) {
  return h("li", {},
    h("a", { class: "live-row", href: `/cyberattacks/${encodeURIComponent(c.id)}`, "data-id": c.id },
      h("div", { class: "lv-top" },
        h("span", { class: "lv-victim", title: c.victim }, c.victim),
        c.country ? h("span", { class: "lv-flag", title: c.country, "aria-label": c.country }, flag(c.country)) : null),
      h("div", { class: "lv-meta" },
        "claimed by ", h("b", { title: c.group }, c.group), " · ",
        h("time", { datetime: c.discovered, "data-iso": c.discovered }, relTime(c.discovered)),
        c.sector ? h("span", { class: "lv-chip" }, c.sector) : null)));
}

function breachRow(b) {
  return h("li", {},
    h("a", { class: "live-row", href: b.url, target: "_blank", rel: "noopener", "data-id": b.id },
      h("div", { class: "lv-top" }, h("span", { class: "lv-victim", title: b.title }, b.title)),
      h("div", { class: "lv-meta" },
        `${Number(b.pwnCount).toLocaleString("en-GB")} accounts · confirmed breach · `,
        h("time", { datetime: b.addedDate, "data-iso": b.addedDate }, relTime(b.addedDate)))));
}

function render(items, added, firstLoad) {
  const rows = items.map((it, i) => {
    const li = mode === "breaches" ? breachRow(it) : claimRow(it);
    const a = li.firstChild;
    if (firstLoad || added.has(it.id)) {
      a.classList.add("enter");
      a.style.setProperty("--d", `${firstLoad ? i * 80 : 0}ms`);
    }
    if (!firstLoad && added.has(it.id)) {
      const badge = h("span", { class: "lv-new" }, "NEW");
      a.querySelector(".lv-top").append(badge);
      setTimeout(() => badge.remove(), NEW_BADGE_MS);
    }
    return li;
  });
  list.replaceChildren(...rows);
}

function renderFooter() {
  sourceSlot.replaceChildren(attribution(mode === "breaches" ? "hibp" : "ransomware"));
  if (!updatedAt) { age.textContent = ""; return; }
  const stale = Date.now() - Date.parse(updatedAt) > STALE_MS;
  age.classList.toggle("stale", stale);
  age.textContent = `${stale ? "last updated" : "updated"} ${relTime(updatedAt)}`;
}

async function load() {
  lastFetch = Date.now();
  try {
    const data = await getJson("/v1/feed");
    const items = (data.items ?? []).map((it) => data.mode === "breaches" ? { ...it, id: `hibp:${it.name}` } : it);
    const modeChanged = data.mode !== mode;
    mode = data.mode;
    updatedAt = data.updatedAt;
    note.hidden = mode !== "breaches";
    note.textContent = mode === "breaches" ? "Live claims feed paused — showing recently confirmed breaches." : "";
    if (modeChanged) seenIds.clear();
    const { added, changed } = mergeFeed(modeChanged ? [] : shown, items, seenIds);
    if (!items.length) {
      list.replaceChildren(h("li", { class: "live-empty" }, "No recent cyberattacks to show."));
    } else if (!loaded || modeChanged || changed) {
      render(items, added, !loaded || modeChanged);
    }
    shown = items;
    for (const it of items) seenIds.add(it.id);
    loaded = true;
  } catch {
    if (!loaded) list.replaceChildren(h("li", { class: "live-empty" }, "Feed unavailable right now."));
  } finally {
    aside.removeAttribute("aria-busy");
    renderFooter();
  }
}

function tick() {
  for (const t of list.querySelectorAll("time[data-iso]")) t.textContent = relTime(t.dataset.iso);
  renderFooter();
}

load();
setInterval(() => { if (document.visibilityState === "visible") load(); }, POLL_MS);
setInterval(tick, TICK_MS);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && Date.now() - lastFetch >= POLL_MS) load();
});
