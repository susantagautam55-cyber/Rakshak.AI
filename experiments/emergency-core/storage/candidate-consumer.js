"use strict";
const { validate } = require("../events");
const { recordIncident } = require("./postgres");

// Only the synthetic incident-candidate stage is accepted.
function candidateCommand(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid candidate");
  const { stage, status, ...event } = value;
  if (stage !== "incident_candidate" || status !== "manual_review") throw new Error("Invalid candidate stage");
  const e = validate(event);
  return { isSimulated:true, incidentId:e.id, eventId:e.id, to:"detected",
    timestamp:e.timestamp, actor:"synthetic-consumer", reason:"Synthetic incident candidate" };
}

// Validate broker metadata before writing so malformed positions cannot create unacknowledgeable records.
function nextOffset(message, partition, commitOffsets) {
  if (!message || message.value == null) throw new Error("Missing candidate");
  if (!Number.isSafeInteger(partition) || partition < 0) throw new Error("Invalid Kafka partition");
  if (typeof message.offset !== "string" || !/^\d+$/.test(message.offset)) throw new Error("Invalid Kafka offset");
  if (typeof commitOffsets !== "function") throw new Error("Missing offset acknowledgement handler");
  return (BigInt(message.offset) + 1n).toString();
}

// Acknowledge only after the database transaction commits. Redelivery is expected.
async function consumeCandidate({ pool, message, partition, commitOffsets }) {
  const offset = nextOffset(message, partition, commitOffsets);
  const command = candidateCommand(JSON.parse(message.value.toString()));
  const result = await recordIncident(pool, command);
  await commitOffsets([{topic:"incidents",partition,offset}]);
  return result;
}
module.exports = { candidateCommand, consumeCandidate };
