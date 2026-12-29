import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createLocalKafka, startLocalBloodWorker } from "../src/events/local-kafka.js";

const broker = process.env.RAKSHAK_TEST_KAFKA_BROKER;

test("synthetic blood event travels through a local Kafka broker", { skip: !broker, timeout: 45000 }, async () => {
  const suffix = randomUUID();
  const topic = "test.healthcare.blood." + suffix;
  const kafka = createLocalKafka([broker]);
  const admin = kafka.admin();
  let worker;
  let timer;
  let received;
  const delivery = new Promise((resolve, reject) => {
    received = resolve;
    timer = setTimeout(() => reject(new Error("EVENT_TIMEOUT")), 30000);
  });
  const event = {
    id: "event-" + suffix,
    event_type: "healthcare.blood.request.submitted",
    schema_version: 1,
    aggregate_id: "request-" + suffix,
    aggregate_version: 1,
    created_at: new Date(),
    payload: { requestId: "request-" + suffix }
  };
  let marked = false;
  const pool = {
    async connect() {
      return {
        async query(sql) {
          if (sql.includes("claim_pending")) return { rows: marked ? [] : [event] };
          if (sql.includes("mark_published")) {
            marked = true;
            return { rows: [{ published: true }] };
          }
          return { rows: [] };
        },
        release() {}
      };
    }
  };
  await admin.connect();
  try {
    await admin.createTopics({ topics: [{ topic, numPartitions: 1, replicationFactor: 1 }] });
    worker = await startLocalBloodWorker({
      brokers: [broker], pool, topic, groupId: "test-" + suffix,
      resolveRecipients: async value => { received(value); return []; }
    });
    assert.equal(await worker.publishBatch(), 1);
    const result = await delivery;
    assert.equal(result.eventId, event.id);
    assert.equal(result.aggregateId, event.aggregate_id);
    assert.equal(result.eventType, event.event_type);
  } finally {
    clearTimeout(timer);
    if (worker) await worker.stop();
    try { await admin.deleteTopics({ topics: [topic] }); }
    finally { await admin.disconnect(); }
  }
});
