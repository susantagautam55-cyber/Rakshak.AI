"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventLedger } = require("./dedup");

test("detects repeated events and rejects conflicting IDs", () => {
  const ledger = new EventLedger(2);
  const event = { id: "one", kind: "impact" };
  assert.equal(ledger.has(event), false);
  ledger.record(event);
  assert.equal(ledger.has(event), true);
  assert.throws(() => ledger.has({ ...event, kind: "sos" }), /Conflicting/);
});

test("does not silently evict events when full", () => {
  const ledger = new EventLedger(1);
  ledger.record({ id: "one" });
  assert.throws(() => ledger.record({ id: "two" }), /full/);
  assert.equal(ledger.has({ id: "one" }), true);
});
