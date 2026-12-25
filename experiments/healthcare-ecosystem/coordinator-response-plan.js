"use strict";

const { updateResponse, getEscalationStage } = require("./message-contract");

function planCoordinatorResponse(message, action, at, backupCreatedAt = null) {
  if (!message || message.isSimulated !== true) throw new TypeError("Simulated message required");
  if (!["acknowledge", "check"].includes(action)) throw new TypeError("Unknown coordinator action");
  const stage = getEscalationStage(message, at, backupCreatedAt);

  if (action === "acknowledge") {
    if (message.responseState === "acknowledged") {
      return { message, stage: "none", duplicate: true, action: "none" };
    }
    return {
      message: updateResponse(message, "acknowledged"),
      stage: "none",
      duplicate: false,
      action: "record_acknowledgement"
    };
  }

  if (stage === "alert_backup" && message.responseState === "pending") {
    return {
      message: updateResponse(message, "escalated"),
      stage,
      duplicate: false,
      action: "request_backup"
    };
  }
  if (stage === "manual_review") {
    return { message, stage, duplicate: false, action: "request_manual_review" };
  }
  return { message, stage, duplicate: false, action: "none" };
}

module.exports = { planCoordinatorResponse };
