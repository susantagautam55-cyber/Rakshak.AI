import test from "node:test";
import assert from "node:assert/strict";
import { closeDomainPools, createDomainPools } from "../src/storage/domain-pools.js";
import { createHealthcareDomainServices } from "../src/platform/domain-services.js";

class FakePool {
  static created = [];
  constructor(options) {
    this.options = options;
    this.ended = false;
    FakePool.created.push(this);
  }
  async end() { this.ended = true; }
}

function environment(overrides = {}) {
  return {
    RAKSHAK_IDENTITY_DATABASE_URL: "postgres://identity:secret@localhost:5432/rakshak_identity",
    RAKSHAK_ORGANISATION_DATABASE_URL: "postgres://organisation:secret@localhost:5432/rakshak_organisation",
    RAKSHAK_BLOOD_DATABASE_URL: "postgres://blood:secret@localhost:5432/rakshak_blood",
    ...overrides
  };
}

test("domain pool factory creates three separately targeted pools", async () => {
  FakePool.created = [];
  const pools = createDomainPools({ env: environment(), PoolClass: FakePool });
  assert.deepEqual(Object.keys(pools), ["identity", "organisation", "blood"]);
  assert.equal(new Set(Object.values(pools)).size, 3);
  assert.deepEqual(FakePool.created.map(pool => pool.options.application_name),
    ["rakshak-identity", "rakshak-organisation", "rakshak-blood"]);
  await closeDomainPools(pools);
  assert.equal(FakePool.created.every(pool => pool.ended), true);
});

test("domain pool factory rejects two domains configured for the same database", () => {
  assert.throws(() => createDomainPools({
    env: environment({
      RAKSHAK_ORGANISATION_DATABASE_URL:
        "postgres://another:credential@localhost:5432/rakshak_identity"
    }),
    PoolClass: FakePool
  }), /DOMAIN_DATABASES_MUST_BE_DISTINCT/);
});

test("domain pool factory rejects a missing domain URL", () => {
  assert.throws(() => createDomainPools({
    env: environment({ RAKSHAK_BLOOD_DATABASE_URL: "" }),
    PoolClass: FakePool
  }), /MISSING_DATABASE_CONFIGURATION/);
});

test("domain services refuse a shared pool object", () => {
  const shared = { query() {}, connect() {} };
  assert.throws(() => createHealthcareDomainServices({
    pools: { identity: shared, organisation: shared, blood: shared },
    verifySession: async () => ({})
  }), /DOMAIN_DATABASE_POOLS_MUST_BE_DISTINCT/);
});
