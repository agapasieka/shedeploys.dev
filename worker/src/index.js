import { handleRequest } from "./api.js";
import { refresh } from "./refresh.js";

export default {
  // Visitor requests only read KV (through the edge cache); they never trigger upstream fetches.
  async fetch(request, env, ctx) {
    if (request.method !== "GET") return handleRequest(request, env, new Date());
    const cacheUrl = new URL(request.url);
    cacheUrl.searchParams.set("__origin", request.headers.get("Origin") ?? "");
    const key = new Request(cacheUrl.toString(), { method: "GET" });
    const cache = caches.default;
    const hit = await cache.match(key);
    if (hit) return hit;
    const res = await handleRequest(request, env, new Date());
    if (res.status === 200) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(refresh(env, new Date(), fetch));
  },
};
