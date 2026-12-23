"use strict";

const ID = /^[a-zA-Z0-9_-]{1,80}$/;
const RULE_VERSION = "synthetic-v1";
const TRANSITIONS = Object.freeze({
  detected: Object.freeze(["under_review"]),
  under_review: Object.freeze(["confirmed", "dismissed"]),
  confirmed: Object.freeze(["resolved"]),
  dismissed: Object.freeze([]),
  resolved: Object.freeze([])
});

function validId(value) {
  return typeof value === "string" && ID.test(value);
}

function validateCommand(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid command");
  const keys = ["isSimulated", "incidentId", "eventId", "to", "timestamp", "actor", "reason"];
  if (Object.keys(input).some(k => !keys.includes(k)) || input.isSimulated !== true ||
      !validId(input.incidentId) || !validId(input.eventId) || !validId(input.actor) ||
      !Object.hasOwn(TRANSITIONS, input.to) ||
      typeof input.timestamp !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(input.timestamp) ||
      !Number.isFinite(Date.parse(input.timestamp)) ||
      typeof input.reason !== "string" || !input.reason.trim() || input.reason.length > 200) {
    throw new Error("Invalid command");
  }
  const normalized = new Date(input.timestamp).toISOString();
  if (normalized !== input.timestamp && normalized !== input.timestamp.replace("Z", ".000Z")) throw new Error("Invalid timestamp");
  return Object.freeze({isSimulated:true, incidentId:input.incidentId, eventId:input.eventId,
    to:input.to, timestamp:normalized, actor:input.actor, reason:input.reason.trim()});
}

// Pure, in-memory simulation. No Kafka publication or real-world actions.
function applyTransition(state, input) {
  const command = validateCommand(input);
  if (state && state.incidentId !== command.incidentId) throw new Error("Incident ID mismatch");
  const history = state ? state.history : [];
  const previous = history.find(entry => entry.eventId === command.eventId);
  if (previous) {
    if (JSON.stringify(previous.command) !== JSON.stringify(command)) throw new Error("Conflicting event ID");
    return state;
  }
  const from = state ? state.status : null;
  if (from === null ? command.to !== "detected" : !TRANSITIONS[from]?.includes(command.to)) {
    throw new Error("Invalid transition");
  }
  if (state && Date.parse(command.timestamp) < Date.parse(state.timestamp)) throw new Error("Out-of-order transition");
  const entry = Object.freeze({eventId:command.eventId, from, to:command.to,
    timestamp:command.timestamp, actor:command.actor, reason:command.reason,
    ruleVersion:RULE_VERSION, command});
  return Object.freeze({isSimulated:true, incidentId:command.incidentId, status:command.to,
    timestamp:command.timestamp, ruleVersion:RULE_VERSION, automatedDispatch:false,
    history:Object.freeze([...history, entry])});
}

module.exports = { RULE_VERSION, TRANSITIONS, validateCommand, applyTransition };
