"use strict";

function parseLimit(value, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value)) throw new RangeError("Invalid limit");
  const limit = Number(value);
  if (!Number.isSafeInteger(limit) || limit > 100) throw new RangeError("Invalid limit");
  return limit;
}

function createCoordinatorReadHandlers(adapter) {
  if (!adapter || typeof adapter.list !== "function" || typeof adapter.detail !== "function") {
    throw new TypeError("Coordinator read adapter required");
  }
  return {
    async list(req, res, next) {
      let limit;
      try {
        limit = parseLimit(req.query.limit, 25);
      } catch {
        return res.status(400).json({ error: "Invalid limit" });
      }
      const { after = null, state = null } = req.query;
      if ((after !== null && (typeof after !== "string" || !after.trim())) ||
          (state !== null && !["queued", "sent", "delivered", "failed", "cancelled"].includes(state))) {
        return res.status(400).json({ error: "Invalid queue options" });
      }
      try {
        return res.json(await adapter.list({ limit, after, state }));
      } catch (error) {
        return next(error);
      }
    },
    async detail(req, res, next) {
      let limit;
      try {
        limit = parseLimit(req.query.limit, 50);
      } catch {
        return res.status(400).json({ error: "Invalid limit" });
      }
      const key = req.params.key;
      if (typeof key !== "string" || !key.trim()) return res.status(400).json({ error: "Invalid key" });
      try {
        const result = await adapter.detail(key, limit);
        return res.status(result.found ? 200 : 404).json(result);
      } catch (error) {
        return next(error);
      }
    }
  };
}

module.exports = { createCoordinatorReadHandlers };
