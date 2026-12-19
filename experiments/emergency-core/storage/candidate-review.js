"use strict";

const { candidateCommand } = require("./candidate-consumer");
const { enqueueReview } = require("./review-queue");

async function queueCandidate({ pool, message, partition, commitOffsets }) {
  if (!message || message.value == null) throw new Error("Missing candidate");
  if (!Number.isSafeInteger(partition) || partition < 0 || partition > 2147483647 ||
      typeof message.offset !== "string" || !/^(0|[1-9][0-9]*)$/.test(message.offset)) {
    throw new Error("Invalid source position");
  }
  const payload = message.value.toString();
  candidateCommand(JSON.parse(payload));
  const result = await enqueueReview(pool, {
    topic: "incidents",
    partition,
    offset: message.offset,
    payload,
    classification: "manual_review"
  });
  await commitOffsets([{ topic: "incidents", partition, offset: (BigInt(message.offset) + 1n).toString() }]);
  return result;
}

module.exports = { queueCandidate };
