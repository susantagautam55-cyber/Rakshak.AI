"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { applyTransition, RULE_VERSION } = require("./lifecycle");

function command(to, eventId, second = "00") {
  return {isSimulated:true, incidentId:"incident-1", eventId, to,
    timestamp:"2026-01-01T00:00:" + second + "Z", actor:"reviewer-1", reason:"Synthetic review"};
}

test("records a complete simulated lifecycle without dispatch", () => {
  let state = applyTransition(null, command("detected","e1"));
  const initial = state;
  state = applyTransition(state, command("under_review","e2","01"));
  state = applyTransition(state, command("confirmed","e3","02"));
  state = applyTransition(state, command("resolved","e4","03"));
  assert.equal(state.status,"resolved");
  assert.equal(state.automatedDispatch,false);
  assert.equal(state.history.length,4);
  assert.equal(state.history[3].ruleVersion,RULE_VERSION);
  assert.equal(state.history[3].from,"confirmed");
  assert.equal(initial.history.length,1);
  assert.throws(() => applyTransition(state,command("under_review","e5","04")),/Invalid transition/);
});

test("supports dismissal but rejects skipped and terminal transitions", () => {
  let state = applyTransition(null,command("detected","e1"));
  assert.throws(() => applyTransition(state,command("confirmed","e2")),/Invalid transition/);
  state = applyTransition(state,command("under_review","e2","01"));
  state = applyTransition(state,command("dismissed","e3","02"));
  assert.throws(() => applyTransition(state,command("resolved","e4","03")),/Invalid transition/);
});

test("replays identical commands without changing history; rejects conflicting IDs", () => {
  const first = command("detected","e1");
  const state = applyTransition(null,first);
  assert.equal(applyTransition(state,first),state);
  assert.throws(() => applyTransition(state,{...first,reason:"Different"}),/Conflicting/);
  assert.throws(() => applyTransition(state,{...command("under_review","e2"),incidentId:"other"}),/mismatch/);
});

test("rejects delayed and invalid synthetic commands", () => {
  let state = applyTransition(null,command("detected","e1","02"));
  assert.throws(() => applyTransition(state,command("under_review","e2","01")),/Out-of-order/);
  for (const patch of [{isSimulated:false},{eventId:""},{to:"unknown"},{timestamp:"2026-02-31T00:00:00Z"},{reason:""},{extra:true}]) {
    assert.throws(() => applyTransition(null,{...command("detected","e1"),...patch}));
  }
});

test("rebuilds the same synthetic history from a repeated command stream", () => {
  const commands = [
    command("detected", "e1"),
    command("under_review", "e2", "01"),
    command("confirmed", "e3", "02"),
    command("resolved", "e4", "03")
  ];
  const replay = stream => stream.reduce((state, item) => applyTransition(state, item), null);
  const baseline = replay(commands);
  const repeated = replay(commands.flatMap(item => [item, item]));
  assert.deepEqual(repeated, baseline);
  assert.deepEqual(replay(commands), baseline);
  assert.equal(repeated.history.length, commands.length);
});

test("keeps competing synthetic review outcomes separate", () => {
  const detected = applyTransition(null, command("detected", "e1"));
  const review = applyTransition(detected, command("under_review", "e2", "01"));
  const confirmed = applyTransition(review, command("confirmed", "e3", "02"));
  const dismissed = applyTransition(review, command("dismissed", "e4", "02"));
  assert.equal(review.status, "under_review");
  assert.equal(confirmed.status, "confirmed");
  assert.equal(dismissed.status, "dismissed");
  assert.throws(() => applyTransition(confirmed, command("dismissed", "e4", "02")), /Invalid transition/);
  assert.throws(() => applyTransition(dismissed, command("confirmed", "e3", "02")), /Invalid transition/);
  assert.equal(review.history.length, 2);
});

test("normalizes equivalent timestamps on repeated commands", () => {
  const first = command("detected", "e1");
  const state = applyTransition(null, first);
  const repeated = { ...first, timestamp: "2026-01-01T00:00:00.000Z", reason: " Synthetic review " };
  assert.equal(applyTransition(state, repeated), state);
});
