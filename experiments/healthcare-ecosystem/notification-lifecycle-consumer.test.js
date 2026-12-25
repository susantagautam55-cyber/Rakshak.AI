"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { decodeLifecycle, consumeLifecycle } = require("./notification-lifecycle-consumer");
const { lifecycleEvent } = require("./notification-lifecycle-events");
const { createMessage } = require("./message-contract");
const { planNotification } = require("./notification-plan");
const { registerPlan } = require("./notification-tracking");

function fixture() {
  const message = createMessage({ id: "synthetic-lifecycle", type: "blood.request", recipientId: "synthetic-staff", createdAt: "2026-12-24T00:00:00.000Z" });
  const plan = planNotification(message, "push", { push: true });
  const record = registerPlan([], plan).records[0];
  return lifecycleEvent(record, "receipt", { id: "receipt-1", state: "failed", attempt: 1, at: "2026-12-24T00:00:01.000Z" }).event;
}

function envelope(event) {
  return { topic: "healthcare.notification.lifecycle", partition: 0,
    message: { key: Buffer.from(event.eventId), value: Buffer.from(JSON.stringify(event)), offset: "12" } };
}

test("decodes a planned lifecycle event and rejects malformed state or topic", () => {
  const event = fixture();
  assert.deepEqual(decodeLifecycle(envelope(event)), event);
  assert.throws(() => decodeLifecycle({ ...envelope(event), topic: "other" }));
  assert.throws(() => decodeLifecycle(envelope({ ...event, isSimulated: false })));
  assert.throws(() => decodeLifecycle(envelope({ ...event, data: { ...event.data, deliveryState: "delivered" } })));
  assert.throws(() => decodeLifecycle(envelope({ ...event, data: { ...event.data, attempt: 0 } })));
});

test("commits offsets only after the inbox transaction", async () => {
  const event = fixture();
  const calls = [];
  const client = { async query(sql) { calls.push(sql); return { rowCount: 1 }; }, release() { calls.push("release"); } };
  const result = await consumeLifecycle({ ...envelope(event), pool: { async connect() { return client; } },
    async commitOffsets(offsets) { calls.push("offset"); assert.equal(offsets[0].offset, "13"); } });
  assert.equal(result.duplicate, false);
  assert.equal(calls[0], "BEGIN");
  assert.deepEqual(calls.slice(-3), ["COMMIT", "release", "offset"]);
});

test("failed inbox writes roll back without committing offsets", async () => {
  const calls = [];
  const client = { async query(sql) { calls.push(sql); if (sql.includes("INSERT INTO")) throw new Error("database unavailable"); return {}; }, release() {} };
  await assert.rejects(consumeLifecycle({ ...envelope(fixture()), pool: { async connect() { return client; } },
    async commitOffsets() { throw new Error("unexpected offset"); } }), /database unavailable/);
  assert.equal(calls.at(-1), "ROLLBACK");
});
