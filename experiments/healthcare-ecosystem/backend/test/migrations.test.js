import test from "node:test";
import assert from "node:assert/strict";
import { applyMigrations } from "../src/storage/migrations.js";

function makePool(rows = [], failOn = "") {
  const calls = [];
  let released = false;
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (failOn && sql.includes(failOn)) throw new Error("QUERY_FAILED");
      if (sql.startsWith("SELECT name, checksum")) return { rows };
      return { rows: [] };
    },
    release() { released = true; }
  };
  return { pool: { async connect() { return client; } }, calls, released: () => released };
}

test("empty migration history applies all files in order", async () => {
  const state = makePool();
  const applied = await applyMigrations(state.pool);
  assert.deepEqual(applied, [
    "001_foundation.sql", "002_notifications.sql",
    "003_notification_reads.sql", "004_public_content.sql",
    "005_person_access_status.sql", "006_application_sessions.sql",
    "007_rate_limit_buckets.sql", "008_audit_outbox.sql"
  ]);
  assert.equal(state.calls[0].sql, "BEGIN");
  assert.equal(state.calls.at(-1).sql, "COMMIT");
  assert.equal(state.calls.filter(c => c.sql.startsWith("INSERT INTO public.rakshak_migration")).length, 8);
  assert.equal(state.released(), true);
});

test("changed migration history rolls back", async () => {
  const state = makePool([{ name: "001_foundation.sql", checksum: "changed" }]);
  await assert.rejects(applyMigrations(state.pool), /MIGRATION_CHECKSUM_MISMATCH/);
  assert.equal(state.calls.at(-1).sql, "ROLLBACK");
  assert.equal(state.released(), true);
});

test("migration failure rolls back and releases the connection", async () => {
  const state = makePool([], "CREATE SCHEMA integration");
  await assert.rejects(applyMigrations(state.pool), /QUERY_FAILED/);
  assert.equal(state.calls.at(-1).sql, "ROLLBACK");
  assert.equal(state.released(), true);
});
