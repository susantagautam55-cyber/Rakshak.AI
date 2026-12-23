"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseCommand, runCommand } = require("./review-workflow");

test("review commands use bounded list defaults", () => {
  assert.deepEqual(parseCommand(["list"]), { command: "list", status: "pending", limit: 50 });
  assert.deepEqual(parseCommand(["list", "approved", "100"]), {
    command: "list", status: "approved", limit: 100
  });
  for (const args of [["list", "unknown"], ["list", "pending", "101"], ["list", "pending", "0"], ["list", "pending", "1", "extra"]]) {
    assert.throws(() => parseCommand(args));
  }
});

test("review commands require complete bounded decision arguments", () => {
  assert.deepEqual(parseCommand(["get", "12"]), { command: "get", id: "12" });
  assert.deepEqual(parseCommand(["decide", "12", "operator", "rejected", "Synthetic reason"]), {
    command: "decide", id: "12", reviewer: "operator", decision: "rejected", reason: "Synthetic reason"
  });
  for (const args of [
    ["get", "0"],
    ["get", "9223372036854775808"],
    ["get", "12", "extra"],
    ["decide", "12", "", "approved", "reason"],
    ["decide", "12", "operator", "pending", "reason"],
    ["decide", "12", "operator", "approved", " "],
    ["decide", "12", "x".repeat(121), "approved", "reason"],
    ["decide", "12", "operator", "approved", "x".repeat(1001)]
  ]) assert.throws(() => parseCommand(args));
});

test("list and get commands use the review reader", async () => {
  const calls = [];
  const pool = { query: async (sql, values) => {
    calls.push({ sql, values });
    return { rows: [] };
  } };
  assert.deepEqual(await runCommand(pool, ["list", "pending", "10"]), []);
  assert.equal(await runCommand(pool, ["get", "7"]), null);
  assert.deepEqual(calls[0].values, ["pending", 10]);
  assert.deepEqual(calls[1].values, ["7"]);
});

test("invalid commands do not access storage", async () => {
  const pool = { query: () => { throw new Error("Unexpected query"); }, connect: () => { throw new Error("Unexpected connection"); } };
  await assert.rejects(runCommand(pool, ["decide", "0", "operator", "approved", "reason"]));
});
