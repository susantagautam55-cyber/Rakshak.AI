"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createSample } = require("./simulated-monitor");

test("demo signal samples are deterministic, numbered, and vary within calm ranges", () => {
  const first = createSample(0);
  const later = createSample(12);

  assert.deepEqual(first, createSample(0));
  assert.equal(first.sequence, 1);
  assert.equal(later.sequence, 13);
  assert.notEqual(first.accelerationG, later.accelerationG);
  for (const sample of [first, later]) {
    assert.ok(sample.accelerationG >= 0.12 && sample.accelerationG <= 0.42);
    assert.ok(sample.speedKph >= 26.5 && sample.speedKph <= 29.5);
    assert.ok(sample.tiltDegrees >= 2 && sample.tiltDegrees <= 3.5);
  }
});

test("demo signal rejects invalid sample sequence values", () => {
  for (const value of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => createSample(value), /non-negative safe integer/);
  }
});
