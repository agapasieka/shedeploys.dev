import { handleRequest } from "./api.js";
import { refresh, HIBP_CRON } from "./refresh.js";
// Note: the entry module may only export handlers — workerd treats named exports as entrypoints.

export default {
  // Visitor requests only read the KV snapshot; they never trigger upstream fetches.
  async fetch(request, env) {
    return handleRequest(request, env, new Date());
  },
  // Every 30 min: ransomware.live + news. Every 6 h (own invocation, own CPU budget): HIBP.
  async scheduled(event, env, ctx) {
    const sources = event.cron === HIBP_CRON ? ["hibp"] : ["ransomware", "news"];
    ctx.waitUntil(refresh(env, new Date(), fetch, sources));
  },
};
