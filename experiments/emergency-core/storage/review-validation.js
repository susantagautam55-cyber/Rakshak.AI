"use strict";

const MAX_BIGINT = 9223372036854775807n;
const MAX_PAYLOAD_BYTES = 256 * 1024;

function boundedText(value, name, maxBytes, pattern) {
  if (typeof value !== "string" || !value || value !== value.trim() ||
      Buffer.byteLength(value, "utf8") > maxBytes || /[\u0000-\u001f\u007f]/.test(value) ||
      (pattern && !pattern.test(value))) {
    throw new Error("Invalid " + name);
  }
  return value;
}

function validateReviewId(id) {
  if (typeof id !== "string" || !/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > MAX_BIGINT) {
    throw new Error("Invalid id");
  }
  return id;
}

function validateSourcePosition(partition, offset) {
  if (!Number.isSafeInteger(partition) || partition < 0 || partition > 2147483647 ||
      typeof offset !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(offset) ||
      BigInt(offset) > MAX_BIGINT) {
    throw new Error("Invalid source position");
  }
  return { partition, offset };
}

function validatePayload(payload) {
  if (typeof payload !== "string" || !payload || payload.includes("\0") ||
      Buffer.byteLength(payload, "utf8") > MAX_PAYLOAD_BYTES) {
    throw new Error("Invalid payload");
  }
  return payload;
}

function validateTopic(topic) {
  const value = boundedText(topic, "topic", 249, /^[A-Za-z0-9._-]+$/);
  if (value === "." || value === "..") throw new Error("Invalid topic");
  return value;
}

function validateClassification(classification) {
  return boundedText(classification, "classification", 64, /^[A-Za-z0-9._-]+$/);
}

function validateReviewer(reviewer) {
  return boundedText(reviewer, "reviewer", 120);
}

function validateReason(reason) {
  return boundedText(reason, "reason", 1000);
}

module.exports = {
  MAX_PAYLOAD_BYTES,
  validateReviewId,
  validateSourcePosition,
  validatePayload,
  validateTopic,
  validateClassification,
  validateReviewer,
  validateReason
};
