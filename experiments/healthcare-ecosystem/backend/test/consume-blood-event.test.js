import test from "node:test";
import assert from "node:assert/strict";
import { consumeBloodEvent } from "../src/notifications/consume-blood-event.js";

const event = {
  eventId: "event-1",
  eventType: "healthcare.blood.request.submitted",
  schemaVersion: 1,
  aggregateId: "request-1",
  payload: { requestId: "request-1" }
};

function poolFor() {
  const stored = new Set();
  let connections = 0;
  return {
    stored,
    get connections() { return connections; },
    async connect() {
      connections++;
      return {
        async query(sql, params) {
          if (!sql.includes("INSERT INTO notification.attempt")) return { rows: [] };
          const key = JSON.stringify(params.slice(1));
          if (stored.has(key)) return { rows: [] };
          stored.add(key);
          return { rows: [{ id: params[0] }] };
        },
        release() {}
      };
    }
  };
}

test("repeated events do not create duplicate notification plans", async () => {
  const pool = poolFor();
  const resolve = async () => ["staff-1", "staff-1", "staff-2"];
  assert.deepEqual(await consumeBloodEvent(pool, event, resolve), { created: 2, existing: 0 });
  assert.deepEqual(await consumeBloodEvent(pool, event, resolve), { created: 0, existing: 2 });
  assert.equal(pool.stored.size, 2);
});

test("invalid events and recipients do not write plans", async () => {
  const pool = poolFor();
  await assert.rejects(consumeBloodEvent(pool, { ...event, schemaVersion: 2 }, async () => ["staff-1"]), /INVALID_EVENT/);
  await assert.rejects(consumeBloodEvent(pool, event, async () => ["staff-1", ""]), /INVALID_RECIPIENTS/);
  assert.equal(pool.connections, 0);
});

test("empty recipient lists leave the queue unchanged", async () => {
  const pool = poolFor();
  assert.deepEqual(await consumeBloodEvent(pool, event, async () => []), { created: 0, existing: 0 });
  assert.equal(pool.connections, 0);
});

test("recipient lookup failures propagate for retry", async () => {
  const pool = poolFor();
  await assert.rejects(consumeBloodEvent(pool, event, async () => { throw new Error("lookup failed"); }), /lookup failed/);
  assert.equal(pool.connections, 0);
});
