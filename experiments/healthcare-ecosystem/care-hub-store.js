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

  function createEmptyState() {
    const state = { schemaVersion: 1, syntheticOnly: true };
    for (const key of COLLECTIONS) state[key] = [];
    return state;
  }

  function count(value) {
    return Array.isArray(value) ? value.length : 0;
  }

  function summarize(state) {
    const current = state || createEmptyState();
    return {
      patients: count(current.patients),
      doctors: count(current.doctors),
      hospitals: count(current.hospitals),
      pharmacies: count(current.pharmacies),
      careRequests: count(current.careRequests),
      bloodRequests: count(current.bloodRequests),
      staffRoster: count(current.staffRoster),
      notificationPlans: count(current.notificationPlans),
      deliveryReceipts: count(current.deliveryReceipts),
      notices: count(current.notices),
      handoffs: count(current.handoffs),
      auditEvents: count(current.auditEvents)
    };
  }

  function isBlank(state) {
    const summary = summarize(state);
    return Object.values(summary).every(value => value === 0);
  }

  return Object.freeze({
    schemaVersion: 1,
    collections: COLLECTIONS,
    createEmptyState,
    summarize,
    isBlank
  });
}));
