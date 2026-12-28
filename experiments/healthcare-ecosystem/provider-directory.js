"use strict";

const PROVIDER_TYPES = Object.freeze(["hospital", "clinician", "pharmacy"]);

const providers = [
  { id: "demo-hospital-1", isSimulated: true, type: "hospital", name: "Valley Community Hospital", location: "Central Valley", services: ["outpatient", "general care"] },
  { id: "demo-clinician-1", isSimulated: true, type: "clinician", name: "Central Family Clinic", location: "Central Valley", services: ["general care"] },
  { id: "demo-pharmacy-1", isSimulated: true, type: "pharmacy", name: "Community Pharmacy", location: "North Ridge", services: ["medicine information"] }
];

function listProviderLocations() {
  return [...new Set(providers.map(provider => provider.location))].sort();
}

function listProviders(filters = {}) {
  if (!filters || typeof filters !== "object" || Array.isArray(filters) || ![Object.prototype, null].includes(Object.getPrototypeOf(filters))) throw new TypeError("Invalid provider filters");
  const allowedFilters = new Set(["type", "location", "query", "medicineStatus"]);
  if (Reflect.ownKeys(filters).some(key => typeof key !== "string" || !allowedFilters.has(key))) throw new TypeError("Unknown provider filter");
  const { type, location, query, medicineStatus } = filters;
  if (type !== undefined && !PROVIDER_TYPES.includes(type)) throw new Error("Invalid provider type");
  if (location !== undefined && (typeof location !== "string" || !location.trim())) throw new Error("Invalid location");
  if (query !== undefined && typeof query !== "string") throw new Error("Invalid query");
  if (medicineStatus !== undefined && !["available", "unavailable"].includes(medicineStatus)) throw new Error("Invalid medicine status");
  const search = (query || "").trim().toLowerCase();
  return providers
    .filter(provider => {
      const medicines = medicineAvailability.filter(item => item.providerId === provider.id);
      const matchingMedicines = medicineStatus
        ? medicines.filter(item => item.status === medicineStatus)
        : medicines;
      const searchable = [provider.name, provider.location, provider.type, ...provider.services, ...matchingMedicines.map(item => item.name)];
      return (!type || provider.type === type) && (!location || provider.location === location) &&
        (!medicineStatus || matchingMedicines.length > 0) &&
        (!search || searchable.some(value => value.toLowerCase().includes(search)));
    })
    .map(provider => ({ ...provider, services: [...provider.services] }));
}

const medicineAvailability = [
  { id: "demo-medicine-1", providerId: "demo-pharmacy-1", name: "Medicine Listing A", status: "available", isSimulated: true },
  { id: "demo-medicine-2", providerId: "demo-pharmacy-1", name: "Medicine Listing B", status: "unavailable", isSimulated: true }
];

function getDirectorySummary(filters = {}) {
  const matches = listProviders(filters);
  const byType = Object.fromEntries(PROVIDER_TYPES.map(type => [type, 0]));
  const byLocation = Object.create(null);
  matches.forEach(provider => {
    byType[provider.type] += 1;
    byLocation[provider.location] = (byLocation[provider.location] || 0) + 1;
  });
  return { total: matches.length, byType, byLocation, isSimulated: true };
}

function listMedicineAvailability(providerId) {
  if (typeof providerId !== "string" || !providers.some(provider => provider.id === providerId && provider.type === "pharmacy")) {
    throw new Error("Invalid pharmacy");
  }
  return medicineAvailability.filter(item => item.providerId === providerId).map(item => ({ ...item }));
}

function getProvider(providerId) {
  if (typeof providerId !== "string" || !providerId.trim()) throw new TypeError("Invalid provider ID");
  const provider = providers.find(entry => entry.id === providerId);
  if (!provider) return null;
  return { ...provider, services: [...provider.services] };
}

function getPharmacySummary(providerId) {
  const provider = getProvider(providerId);
  if (!provider || provider.type !== "pharmacy") throw new Error("Invalid pharmacy");
  const medicines = listMedicineAvailability(providerId);
  return {
    provider,
    medicines,
    available: medicines.filter(item => item.status === "available").length,
    unavailable: medicines.filter(item => item.status === "unavailable").length,
    isSimulated: true
  };
}

const api = Object.freeze({ PROVIDER_TYPES, listProviders, listProviderLocations, getDirectorySummary, listMedicineAvailability, getProvider, getPharmacySummary });

if (typeof module === "object" && module.exports) {
  module.exports = api;
} else {
  globalThis.RakshakProviderDirectory = api;
}
