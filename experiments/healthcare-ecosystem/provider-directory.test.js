"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { listProviders, PROVIDER_TYPES } = require("./provider-directory");

test("directory contains only fictional providers", () => {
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
  assert.equal(listProviders({ location: "Demo Valley" }).length, 2);
  assert.equal(listProviders({ type: "pharmacy", location: "Demo Valley" }).length, 0);
  assert.deepEqual(listProviders({ location: "Unknown" }), []);
  assert.throws(() => listProviders({ type: "unknown" }), /Invalid provider type/);
  assert.throws(() => listProviders({ location: "" }), /Invalid location/);
});

test("directory results cannot change the source records", () => {
  const first = listProviders();
  first[0].name = "Changed";
  first[0].services.push("Changed");
  const second = listProviders();
  assert.equal(second[0].name, "Demo Valley Hospital");
  assert.equal(second[0].services.includes("Changed"), false);
});
