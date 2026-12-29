import test from "node:test";
import assert from "node:assert/strict";
import { publishPending } from "../src/events/publisher.js";

const event = {
  id: "event-001",
  event_type: "healthcare.blood.request.submitted",
  schema_version: 1,
  aggregate_id: "request-001",
  aggregate_version: 1,
  created_at: "2026-01-01T00:00:00Z",
  payload: { status: "submitted" }
};

function poolFor(rows) {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push({ sql: sql.trim(), values });
      if (sql.includes("outbox.mark_published")) return { rows: [{ published: true }] };
      return { rows: sql.includes("SELECT") ? rows : [] };
    },
    release() { calls.push({ sql: "RELEASE" }); }
  };
  return { calls, async connect() { return client; } };
}

test("publication sends the event envelope and marks it published", async () => {
  const pool = poolFor([event]);
  const sent = [];
  const count = await publishPending(pool, async value => sent.push(value));
  assert.equal(count, 1);
  assert.deepEqual(sent[0], {
    eventId: event.id,
    eventType: event.event_type,
    schemaVersion: 1,
    aggregateId: event.aggregate_id,
    aggregateVersion: 1,
    occurredAt: "2026-01-01T00:00:00.000Z",
    payload: event.payload
  });
  assert.match(pool.calls[1].sql, /outbox\.claim_pending/);
  assert.match(pool.calls[2].sql, /outbox\.mark_published/);
  assert.deepEqual(pool.calls[2].values, [event.id]);
  assert.equal(pool.calls[3].sql, "COMMIT");
  assert.equal(pool.calls[4].sql, "RELEASE");
});

test("empty outbox completes without publishing", async () => {
  const pool = poolFor([]);
  let called = false;
  assert.equal(await publishPending(pool, async () => { called = true; }), 0);
  assert.equal(called, false);
});

test("a later failure rolls back the batch", async () => {
  const pool = poolFor([event, { ...event, id: "event-002" }]);
  const sent = [];
  await assert.rejects(publishPending(pool, async value => {
    if (value.eventId === "event-002") throw new Error("offline");
    sent.push(value.eventId);
  }), /offline/);
  assert.deepEqual(sent, ["event-001"]);
  assert.equal(pool.calls.at(-2).sql, "ROLLBACK");
  assert.equal(pool.calls.at(-1).sql, "RELEASE");
});

test("a restarted publisher retries events after a partially sent batch", async () => {
  const events = [event, { ...event, id: "event-002" }];
  const published = new Set();
  const deliveries = [];
  const pool = {
    async connect() {
      let pending = [];
      return {
        async query(sql, values) {
          if (sql === "BEGIN") pending = [];
          if (sql.includes("claim_pending")) {
            return { rows: events.filter(item => !published.has(item.id)) };
          }
          if (sql.includes("mark_published")) {
            pending.push(values[0]);
            return { rows: [{ published: true }] };
          }
          if (sql === "COMMIT") pending.forEach(id => published.add(id));
          if (sql === "ROLLBACK") pending = [];
          return { rows: [] };
        },
        release() {}
      };
    }
  };

  await assert.rejects(publishPending(pool, async value => {
    if (value.eventId === "event-002") throw new Error("broker unavailable");
    deliveries.push(value.eventId);
  }), /broker unavailable/);
  assert.equal(published.size, 0);

  assert.equal(await publishPending(pool, async value => {
    deliveries.push(value.eventId);
  }), 2);
  assert.deepEqual(deliveries, ["event-001", "event-001", "event-002"]);
  assert.equal(await publishPending(pool, async () => {
    throw new Error("unexpected publication");
  }), 0);
});
