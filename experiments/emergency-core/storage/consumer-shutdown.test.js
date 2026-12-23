"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createShutdown } = require("./consumer-shutdown");

test("concurrent shutdown requests share one cleanup operation", async () => {
  let releaseDisconnect;
  let disconnectCalls = 0;
  let poolCalls = 0;
  const disconnectGate = new Promise(resolve => { releaseDisconnect = resolve; });
  const shutdown = createShutdown({
    consumer: {
      async disconnect() {
        disconnectCalls++;
        await disconnectGate;
      }
    },
    pool: {
      async end() {
        poolCalls++;
      }
    }
  });

  const first = shutdown();
  const second = shutdown();
  assert.equal(first, second);
  assert.equal(disconnectCalls, 1);
  releaseDisconnect();
  await Promise.all([first, second]);
  assert.equal(disconnectCalls, 1);
  assert.equal(poolCalls, 1);
});

test("pool cleanup still runs when consumer disconnect fails", async () => {
  const failure = new Error("Broker disconnect failed");
  let poolCalls = 0;
  const shutdown = createShutdown({
    consumer: { async disconnect() { throw failure; } },
    pool: { async end() { poolCalls++; } }
  });

  await assert.rejects(shutdown(), error => error === failure);
  assert.equal(poolCalls, 1);
});

test("shutdown reports both cleanup failures without skipping either", async () => {
  const disconnectFailure = new Error("Broker disconnect failed");
  const poolFailure = new Error("Database pool close failed");
  let poolCalls = 0;
  const shutdown = createShutdown({
    consumer: { async disconnect() { throw disconnectFailure; } },
    pool: {
      async end() {
        poolCalls++;
        throw poolFailure;
      }
    }
  });

  await assert.rejects(shutdown(), error => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors, [disconnectFailure, poolFailure]);
    return true;
  });
  assert.equal(poolCalls, 1);
});
