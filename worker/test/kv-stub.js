// Minimal in-memory stand-in for a Workers KV namespace.
export function kvStub(initial = {}) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    store,
    async get(k, type) { const v = store.get(k); return v == null ? null : type === "json" ? JSON.parse(v) : v; },
    async put(k, v) { store.set(k, v); },
    json(k) { const v = store.get(k); return v == null ? null : JSON.parse(v); },
  };
}
