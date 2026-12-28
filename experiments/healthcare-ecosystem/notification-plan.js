(function exposeNotificationPlan(root, factory) {
  const messages = typeof module === "object" && module.exports
    ? require("./message-contract") : root.RakshakMessageContract;
  const api = factory(messages);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RakshakNotificationPlan = api;
}(typeof globalThis === "object" ? globalThis : this, messages => {
"use strict";

const { getMessagePolicy } = messages;

const CHANNELS = Object.freeze(["in_app", "push", "sms", "voice"]);

function planNotification(message, channel, consent) {
  if (!message || typeof message.id !== "string" || !message.id.trim()) throw new TypeError("Message ID required");
  if (typeof message.recipientId !== "string" || !message.recipientId.trim()) throw new TypeError("Recipient required");
  if (!CHANNELS.includes(channel)) throw new TypeError("Unknown channel");
  if (!consent || consent[channel] !== true) throw new Error("Channel consent required");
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

return { CHANNELS, planNotification, selectNotificationPlans };
}));
