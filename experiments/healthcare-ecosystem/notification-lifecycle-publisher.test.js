"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { publishLifecycleNext } = require("./notification-lifecycle-publisher");

test("publisher validates producer and lease before accessing storage", async () => {
  const pool = { query() { throw new Error("unexpected query"); } };
  await assert.rejects(publishLifecycleNext(pool, null), /producer/i);
  await assert.rejects(publishLifecycleNext(pool, { send() {} }, 999), /lease/i);
});

test("publisher claims, sends and completes with the same lease token", async () => {
  const calls = [];
  const event = { event_id: "a".repeat(64), payload: { eventType: "healthcare.notification.failed" }, publish_attempts: 1 };
  const pool = { async query(sql, args) {
    calls.push({ sql, args });
    return calls.length === 1 ? { rowCount: 1, rows: [event] } : { rowCount: 1 };
  } };
  const sent = [];
  const result = await publishLifecycleNext(pool, { async send(message) { sent.push(message); } });
  assert.equal(result.eventId, event.event_id);
  assert.equal(sent[0].topic, "healthcare.notification.lifecycle");
  assert.equal(sent[0].acks, -1);
  assert.equal(sent[0].messages[0].key, event.event_id);
  assert.deepEqual(JSON.parse(sent[0].messages[0].value), event.payload);
  assert.equal(calls[0].args[0], calls[1].args[1]);
});

test("failed send does not mark the journal published", async () => {
  let queries = 0;
  const pool = { async query() {
    queries++;
    return { rowCount: 1, rows: [{ event_id: "a".repeat(64), payload: {}, publish_attempts: 1 }] };
  } };
  await assert.rejects(publishLifecycleNext(pool, { async send() { throw new Error("broker unavailable"); } }), /broker unavailable/);
  assert.equal(queries, 1);
});

test("empty journal returns null", async () => {
  const pool = { async query() { return { rowCount: 0, rows: [] }; } };
  assert.equal(await publishLifecycleNext(pool, { async send() { throw new Error("unexpected send"); } }), null);
});
