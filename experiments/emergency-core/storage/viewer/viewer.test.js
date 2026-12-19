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

test("viewer displays selected synthetic records as text", async () => {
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

test("viewer rejects invalid and oversized files", async () => {
  const el = setup();
  el.file.files = [{ size: 10, text: async () => '{"id":"1","status":"unknown"}' }];
  await el.file.listeners.change();
  assert.match(el.message.textContent, /Unable to load/);
  assert.equal(el.items.children.length, 0);
  el.file.files = [{ size: 2097153 }];
  await el.file.listeners.change();
  assert.match(el.message.textContent, /exceeds/);
});
