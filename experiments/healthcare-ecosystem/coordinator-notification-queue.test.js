"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { listCoordinatorNotifications } = require("./coordinator-notification-queue");

test("queue validates page inputs before querying", async () => {
  const pool = { query: () => { throw new Error("unexpected query"); } };
  for (const options of [{ limit: 0 }, { limit: 101 }, { limit: 1.5 }, { after: "" }, { state: "unknown" }]) {
    await assert.rejects(listCoordinatorNotifications(pool, options), /invalid/i);
  }
});

test("queue uses an extra row to determine the next cursor", async () => {
  let args;
  const pool = { query: async (sql, params) => {
    args = params;
    return { rows: ["a", "b", "c"].map(key => ({
      idempotency_key: key, message_id: key, recipient_id: "demo",
      channel: "push", priority: "urgent", template: "blood.request",
      delivery_state: "queued", attempt_count: 1
    })) };
  } };
  const page = await listCoordinatorNotifications(pool, { limit: 2, after: "0", state: "queued" });
  assert.deepEqual(args, ["0", "queued", 3]);
  assert.equal(page.isSimulated, true);
  assert.deepEqual(page.items.map(item => item.key), ["a", "b"]);
  assert.equal(page.nextCursor, "b");
});

test("empty queue has no next cursor", async () => {
  const page = await listCoordinatorNotifications({ query: async () => ({ rows: [] }) });
  assert.deepEqual(page, { isSimulated: true, items: [], nextCursor: null });
});
