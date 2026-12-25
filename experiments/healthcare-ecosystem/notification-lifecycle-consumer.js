"use strict";

const { TextDecoder } = require("node:util");
const { getMessagePolicy } = require("./message-contract");

const states = {
  "healthcare.notification.sent": "sent",
  "healthcare.notification.delivered": "delivered",
  "healthcare.notification.failed": "failed",
  "healthcare.notification.retried": "queued",
  "healthcare.notification.cancelled": "cancelled"
};

function exact(value, keys) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).sort().join("|") === keys.slice().sort().join("|");
}

function decodeLifecycle({ topic, partition, message }) {
  if (topic !== "healthcare.notification.lifecycle") throw new TypeError("Unexpected lifecycle topic");
  if (!Number.isSafeInteger(partition) || partition < 0 || partition > 2147483647) throw new TypeError("Invalid partition");
  if (!message || !Buffer.isBuffer(message.key) || !Buffer.isBuffer(message.value) ||
      message.value.length < 1 || message.value.length > 65536) throw new TypeError("Invalid message buffers");
  if (typeof message.offset !== "string" || !/^(0|[1-9][0-9]*)$/.test(message.offset) ||
      BigInt(message.offset) > 9223372036854775807n) throw new TypeError("Invalid offset");
  let event;
  try {
    event = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(message.value));
  } catch (_) {
    throw new TypeError("Invalid lifecycle JSON");
  }
  if (!exact(event, ["schemaVersion", "eventId", "eventType", "occurredAt", "isSimulated", "data"]) ||
      !exact(event.data, ["messageId", "recipientId", "channel", "priority", "template", "attempt", "deliveryState"])) {
    throw new TypeError("Unexpected lifecycle fields");
  }
  if (event.schemaVersion !== 1 || event.isSimulated !== true ||
      !Object.hasOwn(states, event.eventType) || typeof event.eventId !== "string" ||
      !/^[a-f0-9]{64}$/.test(event.eventId) || message.key.toString("utf8") !== event.eventId ||
      typeof event.occurredAt !== "string" || !Number.isFinite(Date.parse(event.occurredAt))) {
    throw new TypeError("Invalid lifecycle contract");
  }
  const d = event.data;
  for (const key of ["messageId", "recipientId", "channel", "priority", "template"]) {
    if (typeof d[key] !== "string" || !d[key].trim()) throw new TypeError("Invalid routing metadata");
  }
  if (!["in_app", "push", "sms", "voice"].includes(d.channel) ||
      d.priority !== getMessagePolicy(d.template).priority ||
      !Number.isInteger(d.attempt) || d.attempt < 1 || d.attempt > 3 ||
      d.deliveryState !== states[event.eventType]) throw new TypeError("Invalid lifecycle state");
  return event;
}

async function consumeLifecycle({ pool, topic, partition, message, commitOffsets }) {
  if (typeof commitOffsets !== "function") throw new TypeError("Offset commit function required");
  const event = decodeLifecycle({ topic, partition, message });
  const client = await pool.connect();
  let duplicate = false;
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO healthcare.notification_lifecycle_inbox
       (event_id, source_topic, source_partition, source_offset, payload)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
      [event.eventId, topic, partition, message.offset, JSON.stringify(event)]
    );
    if (!inserted.rowCount) {
      const existing = await client.query(
        "SELECT payload = $2::jsonb AS matches FROM healthcare.notification_lifecycle_inbox WHERE event_id = $1 FOR UPDATE",
        [event.eventId, JSON.stringify(event)]
      );
      if (!existing.rowCount || existing.rows[0].matches !== true) throw new Error("Conflicting lifecycle event ID");
      duplicate = true;
    }
    await client.query("COMMIT");
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    throw error;
  } finally {
    client.release();
  }
  await commitOffsets([{ topic, partition, offset: (BigInt(message.offset) + 1n).toString() }]);
  return { duplicate, eventId: event.eventId };
}

module.exports = { decodeLifecycle, consumeLifecycle };
