"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const store = require("./care-hub-store");

test("empty state contains only the declared synthetic collections", () => {
  const state = store.createEmptyState();
  assert.equal(state.schemaVersion, 1);
  assert.equal(state.syntheticOnly, true);
  assert.deepEqual(Object.keys(state).sort(), ["schemaVersion", "syntheticOnly", ...store.collections].sort());
  assert.equal(store.validateState(state), true);
  assert.equal(store.isBlank(state), true);
  assert.deepEqual(Object.values(store.summarize(state)), store.collections.map(() => 0));
});

test("empty states do not share mutable collection references", () => {
  const first = store.createEmptyState();
  const second = store.createEmptyState();
  assert.notEqual(first, second);
  for (const collection of store.collections) {
    assert.notEqual(first[collection], second[collection]);
    assert.equal(Object.isFrozen(first[collection]), true);
    assert.equal(Object.isFrozen(second[collection]), true);
  }
  assert.equal(Object.isFrozen(first), true);
});

test("summary defaults only when state is omitted", () => {
  assert.equal(store.isBlank(), true);
  assert.deepEqual(store.summarize(), store.summarize(store.createEmptyState()));
  assert.throws(() => store.summarize(null), /must be an object/);
  assert.throws(() => store.summarize(false), /must be an object/);
});

test("state validation rejects non-synthetic and incompatible schemas", () => {
  const state = store.createEmptyState();
  assert.throws(() => store.validateState({ ...state, syntheticOnly: false }), /non-synthetic/);
  assert.throws(() => store.validateState({ ...state, schemaVersion: 2 }), /Unsupported/);
});

test("state validation rejects missing, unexpected and malformed collections", () => {
  const state = store.createEmptyState();
  const missing = { ...state };
  delete missing.notices;
  assert.throws(() => store.summarize(missing), /missing or unknown fields/);

  assert.throws(() => store.summarize({ ...state, unregisteredRecords: [] }), /missing or unknown fields/);
  assert.throws(() => store.summarize({ ...state, notices: null }), /Invalid healthcare collection: notices/);
});

test("state validation rejects inherited fields, symbols and accessors", () => {
  const state = store.createEmptyState();
  const inherited = Object.assign(Object.create({ patients: [] }), state);
  assert.throws(() => store.validateState(inherited), /plain object/);

  const symbolic = { ...state };
  symbolic[Symbol("extra")] = [];
  assert.throws(() => store.validateState(symbolic), /missing or unknown fields/);

  const accessor = { ...state };
  Object.defineProperty(accessor, "patients", { enumerable: true, get: () => [] });
  assert.throws(() => store.validateState(accessor), /plain values/);
});

test("summary counts only well-formed declared collections", () => {
  const state = store.createEmptyState();
  const populated = { ...state, bloodRequests: [{ isSimulated: true }, { isSimulated: true }] };
  assert.equal(store.isBlank(populated), false);
  assert.equal(store.summarize(populated).bloodRequests, 2);
  assert.equal(store.summarize(populated).patients, 0);
});
