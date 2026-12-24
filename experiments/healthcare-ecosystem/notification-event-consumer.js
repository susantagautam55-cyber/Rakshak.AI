"use strict";

const { TextDecoder } = require("node:util");
const { getMessagePolicy } = require("./message-contract");

const MAX_EVENT_BYTES = 65536;
const EVENT_KEYS = ["data", "eventId", "eventType", "isSimulated", "occurredAt", "schemaVersion"];
const DATA_KEYS = ["channel", "messageId", "priority", "recipientId", "template"];
const CHANNELS = ["in_app", "push", "sms", "voice"];

function hasExactKeys(value, expected) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).sort().join("|") === expected.slice().sort().join("|");
}

function decodeEvent({ topic, partition, message }) {
  if (topic !== "healthcare.notifications") throw new TypeError("Unexpected healthcare event topic");
  if (!Number.isSafeInteger(partition) || partition < 0 || partition > 2147483647) throw new TypeError("Invalid Kafka partition");
  if (!message || !Buffer.isBuffer(message.value) || !Buffer.isBuffer(message.key)) {
    throw new TypeError("Kafka message key and value buffers required");
  }
  if (message.value.length === 0 || message.value.length > MAX_EVENT_BYTES) {
    throw new RangeError("Healthcare event size is invalid");
  }
  if (typeof message.offset !== "string" || !/^(0|[1-9][0-9]*)$/.test(message.offset)) {
    throw new TypeError("Invalid Kafka offset");
  }
  if (BigInt(message.offset) > 9223372036854775807n) throw new RangeError("Kafka offset exceeds PostgreSQL BIGINT");

  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(message.value);
  } catch (_) {
    throw new TypeError("Healthcare event must be valid UTF-8");
  }

  let event;
  try {
    event = JSON.parse(text);
  } catch (_) {
    throw new TypeError("Healthcare event must contain valid JSON");
  }
  if (!hasExactKeys(event, EVENT_KEYS) || !hasExactKeys(event.data, DATA_KEYS)) {
    throw new TypeError("Unexpected healthcare event fields");
  }
  if (event.schemaVersion !== 1 || event.isSimulated !== true ||
      event.eventType !== "healthcare.notification.queued") {
    throw new TypeError("Unsupported healthcare event contract");
  }
  if (typeof event.eventId !== "string" || !/^[a-f0-9]{64}$/.test(event.eventId) ||
      message.key.toString("utf8") !== event.eventId) {
    throw new TypeError("Healthcare event key does not match its event ID");
  }
  if (typeof event.occurredAt !== "string" || !Number.isFinite(Date.parse(event.occurredAt))) {
    throw new TypeError("Healthcare event timestamp is invalid");
  }

  const data = event.data;
  for (const field of ["messageId", "recipientId", "channel", "priority", "template"]) {
    if (typeof data[field] !== "string" || !data[field].trim()) {
      throw new TypeError("Invalid healthcare event routing metadata");
    }
  }
  if (!CHANNELS.includes(data.channel)) throw new TypeError("Unsupported healthcare event channel");
  if (data.priority !== getMessagePolicy(data.template).priority) {
    throw new TypeError("Healthcare event priority does not match its template");
  }

  return event;
}

async function consumeNotificationEvent({ pool, topic, partition, message, commitOffsets }) {
  if (typeof commitOffsets !== "function") throw new TypeError("Kafka offset commit function required");
  const event = decodeEvent({ topic, partition, message });
  const client = await pool.connect();
  let duplicate = false;

  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO healthcare.notification_event_inbox
        (event_id, source_topic, source_partition, source_offset, payload, is_simulated)
       VALUES ($1, $2, $3, $4, $5::jsonb, true)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING event_id`,
      [event.eventId, topic, partition, message.offset, JSON.stringify(event)]
    );

    if (!inserted.rowCount) {
      const existing = await client.query(
        "SELECT payload = $2::jsonb AS matches FROM healthcare.notification_event_inbox WHERE event_id = $1 FOR UPDATE",
        [event.eventId, JSON.stringify(event)]
      );
      if (!existing.rowCount || existing.rows[0].matches !== true) {
        throw new Error("Conflicting healthcare event ID");
      }
      duplicate = true;
    }

    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}
    throw error;
  } finally {
    client.release();
  }

  await commitOffsets([{
    topic,
    partition,
    offset: (BigInt(message.offset) + 1n).toString()
  }]);

  return { duplicate, eventId: event.eventId };
}

module.exports = { consumeNotificationEvent, decodeEvent };
