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

test("repeated events do not consume additional ledger capacity", () => {
  const ledger = new EventLedger(2);
  const first = { id: "first", kind: "impact" };
  const second = { id: "second", kind: "sos" };
  ledger.record(first);
  ledger.record(first);
  ledger.record(second);
  ledger.record(second);
  assert.equal(ledger.has(first), true);
  assert.equal(ledger.has(second), true);
  assert.throws(() => ledger.record({ id: "third" }), /full/);
});

test("conflicting repeats leave the original ledger entry unchanged", () => {
  const ledger = new EventLedger(1);
  const original = { id: "event", kind: "impact" };
  ledger.record(original);
  assert.throws(() => ledger.record({ id: "event", kind: "sos" }), /Conflicting/);
  assert.equal(ledger.has(original), true);
  assert.throws(() => ledger.has({ id: "event", kind: "sos" }), /Conflicting/);
});

test("a fresh ledger does not retain events across process restarts", () => {
  const event = { id: "event", kind: "impact" };
  const beforeRestart = new EventLedger();
  beforeRestart.record(event);
  const afterRestart = new EventLedger();
  assert.equal(beforeRestart.has(event), true);
  assert.equal(afterRestart.has(event), false);
  afterRestart.record(event);
  assert.equal(afterRestart.has(event), true);
});

test("rejects invalid ledger capacities", () => {
  for (const limit of [0, -1, 1.5, NaN, Infinity]) {
    assert.throws(() => new EventLedger(limit), /Invalid limit/);
  }
});
