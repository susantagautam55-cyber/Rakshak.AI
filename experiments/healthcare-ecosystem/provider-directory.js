"use strict";

const PROVIDER_TYPES = Object.freeze(["hospital", "clinician", "pharmacy"]);

const providers = [
  { id: "demo-hospital-1", isSimulated: true, type: "hospital", name: "Demo Valley Hospital", location: "Demo Valley", services: ["outpatient", "general care"] },
  { id: "demo-clinician-1", isSimulated: true, type: "clinician", name: "Demo General Clinician", location: "Demo Valley", services: ["general care"] },
  { id: "demo-pharmacy-1", isSimulated: true, type: "pharmacy", name: "Demo Community Pharmacy", location: "Demo Ridge", services: ["medicine information"] }
];

function listProviders({ type, location } = {}) {
  if (type !== undefined && !PROVIDER_TYPES.includes(type)) throw new Error("Invalid provider type");
  if (location !== undefined && (typeof location !== "string" || !location.trim())) throw new Error("Invalid location");
  return providers
    .filter(provider => (!type || provider.type === type) && (!location || provider.location === location))
    .map(provider => ({ ...provider, services: [...provider.services] }));
}

const medicineAvailability = [
  { id: "demo-medicine-1", providerId: "demo-pharmacy-1", name: "Sample Medicine A", status: "available", isSimulated: true },
  { id: "demo-medicine-2", providerId: "demo-pharmacy-1", name: "Sample Medicine B", status: "unavailable", isSimulated: true }
];

function listMedicineAvailability(providerId) {
  if (typeof providerId !== "string" || !providers.some(provider => provider.id === providerId && provider.type === "pharmacy")) {
    throw new Error("Invalid pharmacy");
  }
  return medicineAvailability.filter(item => item.providerId === providerId).map(item => ({ ...item }));
}

const api = Object.freeze({ PROVIDER_TYPES, listProviders, listMedicineAvailability });

if (typeof module === "object" && module.exports) {
  module.exports = api;
} else {
  globalThis.RakshakProviderDirectory = api;
}
