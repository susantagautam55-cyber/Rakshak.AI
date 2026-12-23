"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function setup() {
  function element() {
    return {
      children: [], attributes: {}, listeners: {}, textContent: "",
      replaceChildren() { this.children = []; },
      appendChild(child) { this.children.push(child); },
      setAttribute(key, value) { this.attributes[key] = value; },
      querySelectorAll() { return this.children; },
      addEventListener(name, callback) { this.listeners[name] = callback; }
    };
  }
  const elements = Object.fromEntries(["file", "message", "items", "details"].map(id => [id, element()]));
  const document = { getElementById: id => elements[id], createElement: () => element() };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "viewer.js"), "utf8"), { document });
  return elements;
}

test("viewer displays records as text and keeps the selected item accessible", async () => {
  const el = setup();
  const data = [{ id: "1", status: "pending", payload: "<script>test</script>" }, { id: "2", status: "rejected" }];
  el.file.files = [{ size: 100, text: async () => JSON.stringify(data) }];
  await el.file.listeners.change();
  assert.equal(el.items.children.length, 2);
  el.items.children[0].listeners.click();
  assert.equal(el.details.textContent, JSON.stringify(data[0], null, 2));
  el.items.children[1].listeners.click();
  assert.equal(el.items.children[0].attributes["aria-pressed"], "false");
  assert.equal(el.items.children[1].attributes["aria-pressed"], "true");
});

test("viewer rejects invalid, duplicate and oversized exports", async () => {
  const el = setup();
  for (const data of [
    [{ id: "1", status: "unknown" }],
    [{ id: "1", status: "pending" }, { id: "1", status: "rejected" }],
    [{ id: 1, status: "pending" }],
    Array.from({ length: 1001 }, (_, index) => ({ id: String(index + 1), status: "pending" }))
  ]) {
    el.file.files = [{ size: 10, text: async () => JSON.stringify(data) }];
    await el.file.listeners.change();
    assert.match(el.message.textContent, /Unable to load/);
    assert.equal(el.items.children.length, 0);
  }
  el.file.files = [{ size: 2097153 }];
  await el.file.listeners.change();
  assert.match(el.message.textContent, /exceeds/);
});

test("viewer handles empty exports and ignores stale file reads", async () => {
  const el = setup();
  el.file.files = [{ size: 2, text: async () => "[]" }];
  await el.file.listeners.change();
  assert.equal(el.message.textContent, "No reviews in this export.");
  let finishFirst;
  const firstRead = new Promise(resolve => { finishFirst = resolve; });
  el.file.files = [{ size: 10, text: () => firstRead }];
  const first = el.file.listeners.change();
  el.file.files = [{ size: 10, text: async () => JSON.stringify([{ id: "2", status: "approved" }]) }];
  await el.file.listeners.change();
  finishFirst(JSON.stringify([{ id: "1", status: "pending" }]));
  await first;
  assert.equal(el.items.children.length, 1);
  assert.match(el.items.children[0].textContent, /Review 2/);
});
