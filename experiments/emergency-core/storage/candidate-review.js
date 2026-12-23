"use strict";

const { TextDecoder } = require("node:util");
const { candidateCommand } = require("./candidate-consumer");
const { enqueueReview } = require("./review-queue");
const { validateSourcePosition, validatePayload } = require("./review-validation");

const utf8 = new TextDecoder("utf-8", { fatal: true });

async function queueCandidate({ pool, message, partition, commitOffsets }) {
  if (!message || !Buffer.isBuffer(message.value)) throw new Error("Invalid candidate message");
  const source = validateSourcePosition(partition, message.offset);
  if (typeof commitOffsets !== "function") throw new Error("Missing offset acknowledgement handler");
  if (message.value.byteLength > require("./review-validation").MAX_PAYLOAD_BYTES) {
    throw new Error("Invalid payload");
  }
  const payload = validatePayload(utf8.decode(message.value));
  const parsed = JSON.parse(payload);
  candidateCommand(parsed);
  const result = await enqueueReview(pool, {
    topic: "incidents",
    partition: source.partition,
    offset: source.offset,
    payload,
    classification: "manual_review"
  });
  await commitOffsets([{
    topic: "incidents",
    partition: source.partition,
    offset: (BigInt(source.offset) + 1n).toString()
  }]);
  return result;
}

module.exports = { queueCandidate };
