"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { startCountdown } = require("./countdown");

function createFakeInterval() {
  let callback;
  let cleared = false;
  return {
    setIntervalFn(fn) {
      callback = fn;
      return 1;
    },
    clearIntervalFn(id) {
      assert.equal(id, 1);
      cleared = true;
    },
    tick() {
      if (!cleared) callback();
    },
    get cleared() {
      return cleared;
    },
  };
}

test("countdown ticks to completion exactly once and then clears its interval", () => {
  const clock = createFakeInterval();
  const ticks = [];
  let completions = 0;
  startCountdown({
    seconds: 3,
    onTick: (remaining) => ticks.push(remaining),
    onComplete: () => completions++,
    setIntervalFn: clock.setIntervalFn,
    clearIntervalFn: clock.clearIntervalFn,
  });

  clock.tick();
  clock.tick();
  assert.deepEqual(ticks, [2, 1]);
  assert.equal(completions, 0);
  clock.tick();
  clock.tick();

  assert.deepEqual(ticks, [2, 1, 0]);
  assert.equal(completions, 1);
  assert.equal(clock.cleared, true);
});

test("cancelling the countdown prevents completion and is safe to repeat", () => {
  const clock = createFakeInterval();
  let completions = 0;
  const countdown = startCountdown({
    seconds: 2,
    onTick: () => {},
    onComplete: () => completions++,
    setIntervalFn: clock.setIntervalFn,
    clearIntervalFn: clock.clearIntervalFn,
  });

  countdown.cancel();
  countdown.cancel();
  clock.tick();

  assert.equal(clock.cleared, true);
  assert.equal(completions, 0);
});

test("countdown rejects invalid duration and callbacks", () => {
  assert.throws(() => startCountdown({
    seconds: 0,
    onTick: () => {},
    onComplete: () => {},
  }), /positive safe integer/);
  assert.throws(() => startCountdown({
    seconds: 1,
    onTick: null,
    onComplete: () => {},
  }), /must be functions/);
});
