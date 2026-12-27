"use strict";

const { getMessagePolicy } = typeof module === "object" && module.exports
  ? require("./message-contract") : globalThis.RakshakMessageContract;

const CHANNELS = Object.freeze(["in_app", "push", "sms", "voice"]);

function assertConsentRecord(consent) {
  if (!consent || typeof consent !== "object" || Array.isArray(consent)) {
    throw new TypeError("Plain channel consent required");
  }
  const prototype = Object.getPrototypeOf(consent);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError("Plain channel consent required");
  }
  for (const key of Reflect.ownKeys(consent)) {
    if (typeof key !== "string" || !CHANNELS.includes(key)) {
      throw new TypeError("Unknown consent channel");
    }
    const descriptor = Object.getOwnPropertyDescriptor(consent, key);
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, "value") ||
        !descriptor.enumerable || typeof descriptor.value !== "boolean") {
      throw new TypeError("Consent values must be explicit booleans");
    }
  }
}

function planNotification(message, channel, consent) {
  if (!message || typeof message.id !== "string" || !message.id.trim()) throw new TypeError("Message ID required");
  if (typeof message.recipientId !== "string" || !message.recipientId.trim()) throw new TypeError("Recipient required");
  if (!CHANNELS.includes(channel)) throw new TypeError("Unknown channel");
  assertConsentRecord(consent);
  if (!Object.prototype.hasOwnProperty.call(consent, channel) || consent[channel] !== true) {
    throw new Error("Channel consent required");
  }
  const policy = getMessagePolicy(message.type);
  if (message.deliveryState !== "queued") throw new Error("Message must be queued");
  return {
    messageId: message.id,
    recipientId: message.recipientId,
    channel,
    priority: policy.priority,
    idempotencyKey: JSON.stringify([message.id, message.recipientId, channel]),
    template: message.type,
    isSimulated: true
  };
}

function selectNotificationPlans(message, channels, consent) {
  if (!Array.isArray(channels) || channels.length === 0) throw new TypeError("Channels required");
  if (new Set(channels).size !== channels.length) throw new Error("Duplicate channels");
  return channels.map(channel => planNotification(message, channel, consent));
}

const api = { CHANNELS, assertConsentRecord, planNotification, selectNotificationPlans };
if (typeof module === "object" && module.exports) module.exports = api;
else globalThis.RakshakNotificationPlan = api;
