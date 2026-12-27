(function exposeCareHubStore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.RakshakCareHub = api;
  }
}(typeof globalThis === "object" ? globalThis : this, () => {
  "use strict";

  const COLLECTIONS = Object.freeze([
    "patients",
    "doctors",
    "hospitals",
    "pharmacies",
    "careRequests",
    "bloodRequests",
    "staffRoster",
    "notificationPlans",
    "deliveryReceipts",
    "notices",
    "handoffs",
    "auditEvents"
  ]);

  const STATE_FIELDS = Object.freeze(["schemaVersion", "syntheticOnly", ...COLLECTIONS]);

  function createEmptyState() {
    const state = { schemaVersion: 1, syntheticOnly: true };
    for (const key of COLLECTIONS) state[key] = Object.freeze([]);
    return Object.freeze(state);
  }

  function validateState(state) {
    if (!state || typeof state !== "object" || Array.isArray(state)) {
      throw new TypeError("Healthcare state must be an object");
    }
    const prototype = Object.getPrototypeOf(state);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError("Healthcare state must be a plain object");
    }
    const keys = Reflect.ownKeys(state);
    if (keys.length !== STATE_FIELDS.length ||
        keys.some(key => typeof key !== "string" || !STATE_FIELDS.includes(key))) {
      throw new TypeError("Healthcare state has missing or unknown fields");
    }
    for (const field of STATE_FIELDS) {
      const descriptor = Object.getOwnPropertyDescriptor(state, field);
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, "value") ||
          !descriptor.enumerable) {
        throw new TypeError("Healthcare state fields must be plain values");
      }
    }
    if (state.schemaVersion !== 1 || state.syntheticOnly !== true) {
      throw new TypeError("Unsupported or non-synthetic healthcare state");
    }
    for (const collection of COLLECTIONS) {
      if (!Array.isArray(state[collection])) {
        throw new TypeError("Invalid healthcare collection: " + collection);
      }
    }
    return true;
  }

  function summarize(state) {
    const current = state === undefined ? createEmptyState() : state;
    validateState(current);
    const summary = {};
    for (const key of COLLECTIONS) summary[key] = current[key].length;
    return summary;
  }

  function isBlank(state) {
    return Object.values(summarize(state)).every(value => value === 0);
  }

  return Object.freeze({
    schemaVersion: 1,
    collections: COLLECTIONS,
    createEmptyState,
    validateState,
    summarize,
    isBlank
  });
}));