"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createMessage } = require("./message-contract");
const { planNotification } = require("./notification-plan");
const { registerNotification } = require("./notification-postgres");
const { listCoordinatorNotifications } = require("./coordinator-notification-queue");

test("synthetic queue pages and filters persisted notifications", {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 30000
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const plans = Array.from({ length: 3 }, () => planNotification(createMessage({
    id: "queue-" + randomUUID(), type: "blood.request",
    recipientId: "synthetic-staff", createdAt: "2026-12-24T00:00:00.000Z"
  }), "push", { push: true }));
  try {
    for (const file of ["001_notification_outbox.sql", "002_notification_events_outbox.sql"]) {
      await pool.query(fs.readFileSync(path.join(__dirname, file), "utf8"));
    }
    for (const plan of plans) await registerNotification(pool, plan);
    const found = [];
    let after = null;
    do {
      const page = await listCoordinatorNotifications(pool, { limit: 2, after, state: "queued" });
      assert.equal(page.isSimulated, true);
      assert.ok(page.items.length <= 2);
      assert.ok(page.items.every(item => item.deliveryState === "queued"));
      found.push(...page.items.map(item => item.key));
      assert.notEqual(page.nextCursor, after === null ? "" : after);
      after = page.nextCursor;
    } while (after !== null);
    assert.equal(new Set(found).size, found.length);
    for (const plan of plans) assert.ok(found.includes(plan.idempotencyKey));
  } finally {
    for (const plan of plans) {
      for (const table of ["notification_events_outbox", "notification_outbox"]) {
        await pool.query("DELETE FROM healthcare." + table + " WHERE idempotency_key = $1", [plan.idempotencyKey]).catch(() => {});
      }
    }
    await pool.end();
  }
});
