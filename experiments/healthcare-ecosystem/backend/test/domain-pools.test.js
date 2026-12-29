import test from "node:test";
import assert from "node:assert/strict";
import {
  closeDomainPools, createDomainPools, createMigrationPools
} from "../src/storage/domain-pools.js";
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
    RAKSHAK_IDENTITY_DATABASE_URL: "postgres://identity:one@localhost:5432/rakshak_identity",
    RAKSHAK_ORGANISATION_DATABASE_URL: "postgres://organisation:two@localhost:5432/rakshak_organisation",
    RAKSHAK_BLOOD_PATIENT_DATABASE_URL: "postgres://blood_patient:three@localhost:5432/rakshak_blood",
    RAKSHAK_BLOOD_COORDINATOR_DATABASE_URL: "postgres://blood_coordinator:four@localhost:5432/rakshak_blood",
    RAKSHAK_BLOOD_HOSPITAL_DATABASE_URL: "postgres://blood_hospital:five@localhost:5432/rakshak_blood",
    RAKSHAK_BLOOD_OUTBOX_DATABASE_URL: "postgres://blood_outbox:six@localhost:5432/rakshak_blood",
    RAKSHAK_NOTIFICATION_RECIPIENT_DATABASE_URL: "postgres://notification_recipient:seven@localhost:5432/rakshak_notification",
    RAKSHAK_NOTIFICATION_WORKER_DATABASE_URL: "postgres://notification_worker:eight@localhost:5432/rakshak_notification",
    ...overrides
  };
}

test("domain pool factory creates distinct domain and workload pools", async () => {
  FakePool.created = [];
  const pools = createDomainPools({ env: environment(), PoolClass: FakePool });
  assert.deepEqual(Object.keys(pools), [
    "identity", "organisation", "bloodPatient", "bloodCoordinator",
    "bloodHospital", "bloodOutbox", "notificationRecipient", "notificationWorker"
  ]);
  assert.equal(new Set(Object.values(pools)).size, 8);
  assert.deepEqual(FakePool.created.map(pool => pool.options.application_name), [
    "rakshak-identity", "rakshak-organisation", "rakshak-blood-patient",
    "rakshak-blood-coordinator", "rakshak-blood-hospital", "rakshak-blood-outbox",
    "rakshak-notification-recipient", "rakshak-notification-worker"
  ]);
  await closeDomainPools(pools);
  assert.equal(FakePool.created.every(pool => pool.ended), true);
});

test("identity, organisation, blood and notification databases must be distinct", () => {
  assert.throws(() => createDomainPools({
    env: environment({
      RAKSHAK_ORGANISATION_DATABASE_URL:
        "postgres://another:credential@localhost:5432/rakshak_identity"
    }),
    PoolClass: FakePool
  }), /DOMAIN_DATABASES_MUST_BE_DISTINCT/);
  assert.throws(() => createDomainPools({
    env: environment({
      RAKSHAK_NOTIFICATION_WORKER_DATABASE_URL:
        "postgres://notification_worker:eight@localhost:5432/rakshak_blood"
    }),
    PoolClass: FakePool
  }), /DOMAIN_DATABASES_MUST_BE_DISTINCT/);
});

test("all runtime login names must be distinct across the cluster", () => {
  assert.throws(() => createDomainPools({
    env: environment({
      RAKSHAK_IDENTITY_DATABASE_URL:
        "postgres://blood_patient:other@localhost:5432/rakshak_identity"
    }),
    PoolClass: FakePool
  }), /ALL_RUNTIME_LOGINS_MUST_BE_DISTINCT/);
});

test("blood workload pools reject a shared login or database mismatch", () => {
  assert.throws(() => createDomainPools({
    env: environment({
      RAKSHAK_BLOOD_COORDINATOR_DATABASE_URL:
        "postgres://blood_patient:other@localhost:5432/rakshak_blood"
    }),
    PoolClass: FakePool
  }), /BLOOD_RUNTIME_LOGINS_MUST_BE_DISTINCT/);
  assert.throws(() => createDomainPools({
    env: environment({
      RAKSHAK_BLOOD_HOSPITAL_DATABASE_URL:
        "postgres://blood_hospital:three@localhost:5432/other_blood"
    }),
    PoolClass: FakePool
  }), /BLOOD_RUNTIME_DATABASE_MISMATCH/);
});

test("notification workloads require one database and different logins", () => {
  assert.throws(() => createDomainPools({
    env: environment({
      RAKSHAK_NOTIFICATION_WORKER_DATABASE_URL:
        "postgres://notification_worker:eight@localhost:5432/other_notification"
    }),
    PoolClass: FakePool
  }), /NOTIFICATION_RUNTIME_DATABASE_MISMATCH/);
  assert.throws(() => createDomainPools({
    env: environment({
      RAKSHAK_NOTIFICATION_WORKER_DATABASE_URL:
        "postgres://notification_recipient:other@localhost:5432/rakshak_notification"
    }),
    PoolClass: FakePool
  }), /NOTIFICATION_RUNTIME_LOGINS_MUST_BE_DISTINCT/);
});

test("runtime pool factory rejects a missing workload URL", () => {
  assert.throws(() => createDomainPools({
    env: environment({ RAKSHAK_BLOOD_COORDINATOR_DATABASE_URL: "" }),
    PoolClass: FakePool
  }), /MISSING_DATABASE_CONFIGURATION/);
});

test("migration pool factory creates four distinct domain migration pools", async () => {
  FakePool.created = [];
  const pools = createMigrationPools({
    env: {
      RAKSHAK_IDENTITY_MIGRATION_DATABASE_URL: "postgres://identity_migration:one@localhost:5432/rakshak_identity",
      RAKSHAK_ORGANISATION_MIGRATION_DATABASE_URL: "postgres://organisation_migration:two@localhost:5432/rakshak_organisation",
      RAKSHAK_BLOOD_MIGRATION_DATABASE_URL: "postgres://blood_migration:three@localhost:5432/rakshak_blood",
      RAKSHAK_NOTIFICATION_MIGRATION_DATABASE_URL: "postgres://notification_migration:four@localhost:5432/rakshak_notification"
    },
    PoolClass: FakePool
  });
  assert.deepEqual(Object.keys(pools), ["identity", "organisation", "blood", "notification"]);
  await closeDomainPools(pools);
  assert.equal(FakePool.created.every(pool => pool.ended), true);
});

test("migration pool factory rejects a shared migration login", () => {
  assert.throws(() => createMigrationPools({
    env: {
      RAKSHAK_IDENTITY_MIGRATION_DATABASE_URL: "postgres://same_migration:one@localhost:5432/rakshak_identity",
      RAKSHAK_ORGANISATION_MIGRATION_DATABASE_URL: "postgres://same_migration:two@localhost:5432/rakshak_organisation",
      RAKSHAK_BLOOD_MIGRATION_DATABASE_URL: "postgres://blood_migration:three@localhost:5432/rakshak_blood",
      RAKSHAK_NOTIFICATION_MIGRATION_DATABASE_URL: "postgres://notification_migration:four@localhost:5432/rakshak_notification"
    },
    PoolClass: FakePool
  }), /MIGRATION_LOGINS_MUST_BE_DISTINCT/);
});

test("domain services reject a shared pool across security boundaries", () => {
  const shared = { query() {}, connect() {} };
  assert.throws(() => createHealthcareDomainServices({
    pools: {
      identity: shared, organisation: shared, bloodPatient: shared,
      bloodCoordinator: shared, bloodHospital: shared, bloodOutbox: shared,
      notificationRecipient: shared, notificationWorker: shared
    },
    verifySession: async () => ({})
  }), /DOMAIN_RUNTIME_POOLS_MUST_BE_DISTINCT/);
});
