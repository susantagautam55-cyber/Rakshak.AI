"use strict";

function createCoordinatorBrowserClient(fetcher, base = "/preview/coordinator/notifications") {
  if (typeof fetcher !== "function") throw new TypeError("Fetch function required");
  if (typeof base !== "string" || !base.startsWith("/") || base.startsWith("//") || base.includes("?") || base.includes("#")) {
    throw new TypeError("Relative preview path required");
  }
  const root = base.replace(/\/$/, "");
  async function read(url, allowMissing = false) {
    const response = await fetcher(url, { method: "GET", headers: { Accept: "application/json" } });
    if (allowMissing && response.status === 404) return { isSimulated: true, found: false, item: null };
    if (!response.ok) throw new Error("Coordinator preview read failed");
    const body = await response.json();
    if (!body || body.isSimulated !== true) throw new Error("Expected simulated response");
    return body;
  }
  return {
    async list({ limit = 25, after = null, state = null } = {}) {
      const query = new URLSearchParams({ limit: String(limit) });
      if (after !== null) query.set("after", after);
      if (state !== null) query.set("state", state);
      return read(root + "?" + query.toString());
    },
    async detail(key, limit = 50) {
      if (typeof key !== "string" || !key.trim()) throw new TypeError("Notification key required");
      const query = new URLSearchParams({ limit: String(limit) });
      return read(root + "/" + encodeURIComponent(key) + "?" + query.toString(), true);
    }
  };
}

const api = { createCoordinatorBrowserClient };
if (typeof module === "object" && module.exports) module.exports = api;
else globalThis.RakshakCoordinatorBrowserClient = api;
