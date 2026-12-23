"use strict";

const { TextDecoder } = require("node:util");
const { enqueueEvent } = require("./worker-outbox");
const {
  MAX_PAYLOAD_BYTES,
  validateSourcePosition,
  validatePayload
} = require("./review-validation");

const utf8 = new TextDecoder("utf-8", { fatal: true });

function validateRawMessage(message, partition, commitOffsets) {
  if (!message || !Buffer.isBuffer(message.value)) throw new Error("Invalid raw event message");
  const source = validateSourcePosition(partition, message.offset);
  if (typeof commitOffsets !== "function") throw new Error("Missing offset acknowledgement handler");
  if (message.value.byteLength > MAX_PAYLOAD_BYTES) throw new Error("Invalid payload");
  const payload = validatePayload(utf8.decode(message.value));
  return { source, payload };
}

// Acknowledge only after the canonical event and its outbox messages commit.
async function consumeRaw({ pool, partition, message, commitOffsets }) {
  const { source, payload } = validateRawMessage(message, partition, commitOffsets);
  const result = await enqueueEvent(pool, JSON.parse(payload));
  await commitOffsets([{
    topic: "raw.incoming",
    partition: source.partition,
    offset: (BigInt(source.offset) + 1n).toString()
  }]);
  return result;
}

module.exports = { consumeRaw, validateRawMessage };
