(function exposeHospitalSlotCapacity(root, factory) {
  const directory = typeof module === "object" && module.exports
    ? require("./provider-directory") : root.RakshakProviderDirectory;
  const visits = typeof module === "object" && module.exports
    ? require("./hospital-visit-queue") : root.RakshakHospitalVisitQueue;
  const api = factory(directory, visits);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RakshakHospitalSlotCapacity = api;
}(typeof globalThis === "object" ? globalThis : this, (directory, visits) => {
"use strict";

const { getProvider } = directory;
const { summarizeHospitalVisits, updateVisitRequest } = visits;

function getSlotCapacity({ hospitalId, service, slot, capacity }, requests) {
  if (![hospitalId, service, slot].every(value => typeof value === "string" && value.trim())) {
    throw new TypeError("Hospital, service and slot required");
  }
  const hospital = getProvider(hospitalId);
  if (!hospital || hospital.type !== "hospital" || !hospital.services.includes(service)) {
    throw new Error("Unknown hospital or service");
  }
  if (!Number.isSafeInteger(capacity) || capacity < 0) throw new TypeError("Invalid capacity");
  summarizeHospitalVisits(hospitalId, requests);
  const matching = requests.filter(request =>
    request.hospitalId === hospitalId && request.service === service && request.slot === slot
  );
  const confirmed = matching.filter(request => request.status === "confirmed").length;
  const completed = matching.filter(request => request.status === "completed").length;
  const pending = matching.filter(request => request.status === "requested").length;
  const occupied = confirmed + completed;
  return {
    hospitalId, service, slot, capacity, confirmed, completed, occupied, pending,
    available: Math.max(0, capacity - occupied),
    requestable: Math.max(0, capacity - occupied - pending),
    pendingOverCapacity: pending > Math.max(0, capacity - occupied),
    overCapacity: occupied > capacity,
    isSimulated: true
  };
}

function listSlotCandidates(slot, requests) {
  getSlotCapacity(slot, requests);
  return requests.filter(request =>
    request.hospitalId === slot.hospitalId && request.service === slot.service &&
    request.slot === slot.slot && request.status === "requested"
  ).map(request => ({ ...request }));
}

function confirmSlotRequests(slot, requests, selectedIds) {
  const capacity = getSlotCapacity(slot, requests);
  if (!Array.isArray(selectedIds) || selectedIds.some(id => typeof id !== "string" || !id.trim())) {
    throw new TypeError("Selected visit IDs required");
  }
  if (new Set(selectedIds).size !== selectedIds.length) throw new Error("Duplicate selection");
  if (capacity.overCapacity || selectedIds.length > capacity.available) throw new Error("Insufficient capacity");
  const candidates = new Set(listSlotCandidates(slot, requests).map(request => request.id));
  if (selectedIds.some(id => !candidates.has(id))) throw new Error("Unknown or ineligible visit");
  const selected = new Set(selectedIds);
  return requests.map(request =>
    request.hospitalId === slot.hospitalId && selected.has(request.id)
      ? updateVisitRequest(request, "confirmed")
      : { ...request }
  );
}

return { getSlotCapacity, listSlotCandidates, confirmSlotRequests };
}));
