// Where the cyberattacks data comes from. Local previews (Firebase emulator) use `wrangler dev`.
const PROD_API = "https://shedeploys-feed.REPLACE_WITH_SUBDOMAIN.workers.dev";
const isLocal = typeof location !== "undefined" && ["localhost", "127.0.0.1"].includes(location.hostname);
export const API_BASE = isLocal ? "http://localhost:8787" : PROD_API;
