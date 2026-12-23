"use strict";

const { listReviews, getReview } = require("./review-reader");
const { decideReview } = require("./review-queue");
const { validateReviewId, validateReviewer, validateReason } = require("./review-validation");

function parseCommand(args) {
  const [command, ...values] = args;
  if (command === "list" && values.length <= 2) {
    const [status = "pending", rawLimit = "50"] = values;
    if (!["pending", "approved", "rejected"].includes(status)) throw new Error("Invalid status");
    if (!/^[1-9][0-9]*$/.test(rawLimit) || Number(rawLimit) > 100) throw new Error("Invalid limit");
    return { command, status, limit: Number(rawLimit) };
  }
  if (command === "get" && values.length === 1) {
    return { command, id: validateReviewId(values[0]) };
  }
  if (command === "decide" && values.length === 4) {
    const [id, reviewer, decision, reason] = values;
    if (!["approved", "rejected"].includes(decision)) throw new Error("Invalid decision");
    return {
      command,
      id: validateReviewId(id),
      reviewer: validateReviewer(reviewer),
      decision,
      reason: validateReason(reason)
    };
  }
  throw new Error("Usage: list [status] [limit] | get <id> | decide <id> <reviewer> <approved|rejected> <reason>");
}

async function runCommand(pool, args) {
  const input = parseCommand(args);
  if (input.command === "list") return listReviews(pool, input);
  if (input.command === "get") return getReview(pool, input.id);
  return decideReview(pool, input);
}

module.exports = { parseCommand, runCommand };
