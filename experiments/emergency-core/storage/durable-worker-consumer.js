"use strict";
const { enqueueEvent } = require("./worker-outbox");

// Synthetic-only input adapter. Acknowledge after durable enqueue, not publication.
async function consumeRaw({ pool, partition, message, commitOffsets }) {
  if (!message || message.value == null) throw new Error("Missing raw event");
  const result = await enqueueEvent(pool, JSON.parse(message.value.toString()));
  await commitOffsets([{topic:"raw.incoming",partition,offset:(BigInt(message.offset)+1n).toString()}]);
  return result;
}
module.exports = { consumeRaw };
