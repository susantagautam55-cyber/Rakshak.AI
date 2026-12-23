"use strict";

const { TextDecoder } = require("node:util");
const { validate } = require("../events");
const { recordIncident } = require("./postgres");
const {
  MAX_PAYLOAD_BYTES,
  validateSourcePosition,
  validatePayload
} = require("./review-validation");

const utf8 = new TextDecoder("utf-8", { fatal: true });

// Only the synthetic incident-candidate stage is accepted.
function candidateCommand(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid candidate");
  const { stage, status, ...event } = value;
  if (stage !== "incident_candidate" || status !== "manual_review") throw new Error("Invalid candidate stage");
  const e = validate(event);
  return { isSimulated:true, incidentId:e.id, eventId:e.id, to:"detected",
    timestamp:e.timestamp, actor:"synthetic-consumer", reason:"Synthetic incident candidate" };
}

function validateCandidateMessage(message, partition, commitOffsets) {
  if (!message || !Buffer.isBuffer(message.value)) throw new Error("Invalid candidate message");
  const source = validateSourcePosition(partition, message.offset);
  if (typeof commitOffsets !== "function") throw new Error("Missing offset acknowledgement handler");
  if (message.value.byteLength > MAX_PAYLOAD_BYTES) throw new Error("Invalid payload");
  const payload = validatePayload(utf8.decode(message.value));
  return { source, payload };
}

// Acknowledge only after the database transaction commits. Redelivery is expected.
async function consumeCandidate({ pool, message, partition, commitOffsets }) {
  const { source, payload } = validateCandidateMessage(message, partition, commitOffsets);
  const command = candidateCommand(JSON.parse(payload));
  const result = await recordIncident(pool, command);
  await commitOffsets([{
    topic:"incidents",
    partition:source.partition,
    offset:(BigInt(source.offset) + 1n).toString()
  }]);
  return result;
}
module.exports = { candidateCommand, consumeCandidate, validateCandidateMessage };
