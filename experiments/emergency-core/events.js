"use strict";
const TOPICS = Object.freeze(["raw.incoming", "decoded.events", "incidents", "dispatch.commands", "telemetry"]);
const ID = /^[a-zA-Z0-9_-]{1,80}$/;
function validate(event) {
  if (!event || typeof event !== "object" || Array.isArray(event) ||
      event.schemaVersion !== 1 || event.isSimulated !== true ||
      typeof event.id !== "string" || !ID.test(event.id) ||
      typeof event.deviceId !== "string" || !ID.test(event.deviceId) ||
      typeof event.timestamp !== "string" || !Number.isFinite(Date.parse(event.timestamp)) ||
      !["impact", "sos"].includes(event.kind)) throw new Error("Invalid synthetic event");
  const allowed = ["schemaVersion","isSimulated","id","deviceId","timestamp","kind"];
  if (Object.keys(event).some(k => !allowed.includes(k))) throw new Error("Unexpected event fields");
  return {schemaVersion:1,isSimulated:true,id:event.id,deviceId:event.deviceId,timestamp:event.timestamp,kind:event.kind};
}
function stages(input) {
  const e = validate(input);
  return [
    {topic:TOPICS[1], value:{...e, stage:"decoded"}},
    {topic:TOPICS[2], value:{...e, stage:"incident_candidate", status:"manual_review"}},
    {topic:TOPICS[3], value:{...e, stage:"dispatch_proposal", status:"manual_review", automatedDispatch:false}},
    {topic:TOPICS[4], value:{id:e.id, isSimulated:true, stage:"simulation_complete", automatedDispatch:false}}
  ];
}
module.exports = {TOPICS, validate, stages};
