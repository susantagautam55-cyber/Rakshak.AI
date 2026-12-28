"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { listProviders, PROVIDER_TYPES, listMedicineAvailability } = require("./provider-directory");

test("directory contains only listed providers", () => {
  const providers = listProviders();
  assert.equal(providers.length, 3);
  assert.equal(new Set(providers.map(provider => provider.id)).size, providers.length);
  for (const provider of providers) {
    assert.equal(provider.isSimulated, true);
    assert.ok(PROVIDER_TYPES.includes(provider.type));
    assert.ok(provider.id.startsWith("demo-"));
    assert.ok(provider.name && provider.location && provider.services.length);
  }
});

test("directory filters by type and location", () => {
  assert.equal(listProviders({ type: "hospital" }).length, 1);
  assert.equal(listProviders({ location: "Central Valley" }).length, 2);
  assert.equal(listProviders({ type: "pharmacy", location: "Central Valley" }).length, 0);
  assert.deepEqual(listProviders({ location: "Unknown" }), []);
  assert.throws(() => listProviders({ type: "unknown" }), /Invalid provider type/);
  assert.throws(() => listProviders({ location: "" }), /Invalid location/);
});

test("directory results cannot change the source records", () => {
  const first = listProviders();
  first[0].name = "Changed";
  first[0].services.push("Changed");
  const second = listProviders();
  assert.equal(second[0].name, "Valley Community Hospital");
  assert.equal(second[0].services.includes("Changed"), false);
});

test("care portal uses the shared directory module", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.resolve(__dirname, "../..");
  const frontend = path.join(root, "experiments/accident-detection/frontend");
  const html = fs.readFileSync(path.join(frontend, "care-portal.html"), "utf8");
  const script = fs.readFileSync(path.join(frontend, "js/care-portal.js"), "utf8");
  const pages = fs.readFileSync(path.join(root, ".github/workflows/pages.yml"), "utf8");
  assert.ok(html.includes("../../healthcare-ecosystem/provider-directory.js"));
  assert.ok(html.includes('id="provider-list"'));
  assert.ok(script.includes("RakshakProviderDirectory.listProviders"));
  assert.ok(pages.includes("cp experiments/healthcare-ecosystem/provider-directory.js"));
});

test("pharmacy availability is not live and isolated from callers", () => {
  const medicines = listMedicineAvailability("demo-pharmacy-1");
  assert.equal(medicines.length, 2);
  assert.ok(medicines.every(item => item.isSimulated && item.providerId === "demo-pharmacy-1"));
  assert.deepEqual(medicines.map(item => item.status), ["available", "unavailable"]);
  medicines[0].status = "changed";
  assert.equal(listMedicineAvailability("demo-pharmacy-1")[0].status, "available");
  assert.throws(() => listMedicineAvailability("demo-hospital-1"), /Invalid pharmacy/);
  assert.throws(() => listMedicineAvailability("unknown"), /Invalid pharmacy/);
});

test("directory searches provider and medicine catalogue names with combined filters", () => {
  assert.deepEqual(listProviders({ query: "  medicine a  " }).map(item => item.id), ["demo-pharmacy-1"]);
  assert.deepEqual(listProviders({ query: "OUTPATIENT" }).map(item => item.id), ["demo-hospital-1"]);
  assert.deepEqual(listProviders({ query: "medicine", type: "hospital" }), []);
  assert.deepEqual(listProviders({ medicineStatus: "available" }).map(item => item.id), ["demo-pharmacy-1"]);
  assert.deepEqual(listProviders({ medicineStatus: "unavailable", location: "Central Valley" }), []);
  assert.deepEqual(listProviders({ query: "not found" }), []);
  assert.throws(() => listProviders({ query: 3 }), /Invalid query/);
  assert.throws(() => listProviders({ medicineStatus: "unknown" }), /Invalid medicine status/);
});

test("provider lookup returns isolated directory records", () => {
  const { getProvider } = require("./provider-directory");
  const provider = getProvider("demo-pharmacy-1");
  assert.equal(provider.type, "pharmacy");
  provider.services.push("changed");
  assert.equal(getProvider("demo-pharmacy-1").services.includes("changed"), false);
  assert.equal(getProvider("missing"), null);
  assert.throws(() => getProvider(""), /Invalid provider ID/);
});

test("pharmacy summary reports fictional availability without sharing records", () => {
  const { getPharmacySummary } = require("./provider-directory");
  const summary = getPharmacySummary("demo-pharmacy-1");
  assert.equal(summary.isSimulated, true);
  assert.equal(summary.available, 1);
  assert.equal(summary.unavailable, 1);
  summary.medicines[0].status = "changed";
  summary.provider.services.push("changed");
  const next = getPharmacySummary("demo-pharmacy-1");
  assert.equal(next.medicines[0].status, "available");
  assert.equal(next.provider.services.includes("changed"), false);
  assert.throws(() => getPharmacySummary("demo-hospital-1"), /Invalid pharmacy/);
  assert.throws(() => getPharmacySummary("missing"), /Invalid pharmacy/);
});

test("provider directory rejects unknown filter keys rather than ignoring them", () => {
  assert.throws(() => listProviders({ loction: "Central Valley" }), /Unknown provider filter/);
  assert.deepEqual(listProviders({ location: "Central Valley", type: "hospital" }).map(provider => provider.id), ["demo-hospital-1"]);
});

test("provider directory rejects inherited filter values", () => {
  const filters = Object.create({ type: "hospital" });
  assert.throws(() => listProviders(filters), /Invalid provider filters/);
});

test("provider directory rejects symbol filter keys", () => {
  const filters = { type: "hospital" };
  filters[Symbol("unexpected")] = "ignored";
  assert.throws(() => listProviders(filters), /Unknown provider filter/);
});
