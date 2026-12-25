"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createBackendQueuePanel } = require("./coordinator-backend-panel");

function fakeDocument() {
  function node() {
    return {
      disabled: false, textContent: "", children: [], events: {},
      addEventListener(name, fn) { this.events[name] = fn; },
      replaceChildren() { this.children = []; },
      append(child) { this.children.push(child); }
    };
  }
  const nodes = new Map();
  return {
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, node());
      return nodes.get(id);
    },
    createElement: node
  };
}

test("loads pages and opens notification detail on demand", async () => {
  const doc = fakeDocument();
  const calls = [];
  const client = {
    async list({ after }) {
      calls.push(after);
      return { items: [{ key: "k", messageId: "demo", deliveryState: "queued" }], nextCursor: after ? null : "k" };
    },
    async detail(key) {
      assert.equal(key, "k");
      return { found: true, item: { messageId: "demo", deliveryState: "queued", attempt: 1, history: [] } };
    }
  };
  createBackendQueuePanel(client, doc);
  const el = id => doc.getElementById(id);
  assert.equal(calls.length, 0);
  await el("loadBackendQueue").events.click();
  assert.equal(el("nextBackendQueue").disabled, false);
  await el("backendQueueList").children[0].children[0].events.click();
  assert.match(el("backendQueueDetail").textContent, /demo: queued/);
  await el("nextBackendQueue").events.click();
  assert.deepEqual(calls, [null, "k"]);
  assert.equal(el("nextBackendQueue").disabled, true);
});

test("failed reads leave controls available for retry", async () => {
  const doc = fakeDocument();
  createBackendQueuePanel({ async list() { throw Error("offline"); } }, doc);
  await doc.getElementById("loadBackendQueue").events.click();
  assert.match(doc.getElementById("backendQueueStatus").textContent, /unavailable/);
  assert.equal(doc.getElementById("loadBackendQueue").disabled, false);
  assert.equal(doc.getElementById("nextBackendQueue").disabled, true);
});
