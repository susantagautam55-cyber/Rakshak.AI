"use strict";

const { getProvider } = require("./provider-directory");
const { summarizeHospitalVisits } = require("./hospital-visit-queue");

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
  const pending = matching.filter(request => request.status === "requested").length;
  return {
    hospitalId, service, slot, capacity, confirmed, pending,
    available: Math.max(0, capacity - confirmed),
    overCapacity: confirmed > capacity,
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

module.exports = { getSlotCapacity, listSlotCandidates };
