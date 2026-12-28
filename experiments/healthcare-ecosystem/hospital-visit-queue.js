(function exposeHospitalVisitQueue(root, factory) {
  const directory = typeof module === "object" && module.exports
    ? require("./provider-directory") : root.RakshakProviderDirectory;
  const api = factory(directory);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RakshakHospitalVisitQueue = api;
}(typeof globalThis === "object" ? globalThis : this, directory => {
"use strict";

const { getProvider } = directory;

const VISIT_STATES = Object.freeze(["requested", "confirmed", "completed", "cancelled"]);

function createVisitRequest({ id, hospitalId, service, slot, recipientId = null }) {
  if (![id, hospitalId, service, slot].every(value => typeof value === "string" && value.trim())) {
    throw new TypeError("Visit details required");
  }
  if (recipientId !== null && (typeof recipientId !== "string" || !recipientId.trim())) {
    throw new TypeError("Synthetic recipient ID must be non-empty when supplied");
  }
  const hospital = getProvider(hospitalId);
  if (!hospital || hospital.type !== "hospital") throw new Error("Hospital required");
  if (!hospital.services.includes(service)) throw new Error("Unknown hospital service");
  return { id, hospitalId, service, slot, recipientId, status: "requested", isSimulated: true };
}

function updateVisitRequest(request, status) {
  if (!request || request.isSimulated !== true || !VISIT_STATES.includes(status)) {
    throw new TypeError("Simulated visit and valid status required");
  }
  const allowed = {
    requested: ["confirmed", "cancelled"],
    confirmed: ["completed", "cancelled"],
    completed: [],
    cancelled: []
  };
  if (!allowed[request.status] || !allowed[request.status].includes(status)) {
    throw new Error("Invalid visit transition");
  }
  return { ...request, status };
}

function summarizeHospitalVisits(hospitalId, requests) {
  const hospital = getProvider(hospitalId);
  if (!hospital || hospital.type !== "hospital" || !Array.isArray(requests)) {
    throw new TypeError("Hospital and simulated visits required");
  }
  const counts = Object.fromEntries(VISIT_STATES.map(state => [state, 0]));
  const ids = new Set();
  for (const request of requests) {
    if (!request || request.isSimulated !== true || !VISIT_STATES.includes(request.status)) {
      throw new TypeError("Invalid simulated visit");
    }
    if (request.hospitalId !== hospitalId) continue;
    if (ids.has(request.id)) throw new Error("Duplicate visit ID");
    ids.add(request.id);
    counts[request.status]++;
  }
  return { hospitalId, total: ids.size, counts, isSimulated: true };
}

function listPendingHospitalVisits(hospitalId, requests) {
  summarizeHospitalVisits(hospitalId, requests);
  return requests
    .filter(request => request.hospitalId === hospitalId && request.status === "requested")
    .map(request => ({ ...request }));
}

return { VISIT_STATES, createVisitRequest, updateVisitRequest, summarizeHospitalVisits, listPendingHospitalVisits };
}));
