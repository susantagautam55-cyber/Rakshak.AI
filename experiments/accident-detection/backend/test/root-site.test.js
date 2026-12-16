"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const repositoryRoot = path.resolve(__dirname, "../../../../");

function createStubElement(initial = {}) {
  const listeners = new Map();
  return {
    value: "",
    textContent: "",
    hidden: false,
    focused: false,
    dataset: {},
    ...initial,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    trigger(type, event = { preventDefault() {} }) {
      const handler = listeners.get(type);
      if (handler) handler(event);
    },
    focus() {
      this.focused = true;
    },
    reportValidity() {
      return true;
    },
    reset() {
      this.value = "";
    },
  };
}

test("root index.html includes simulated refill, appointment, and access-preview links", () => {
  const html = fs.readFileSync(path.join(repositoryRoot, "index.html"), "utf8");
  assert.match(html, /id="refill-demo"/);
  assert.match(html, /id="appointment-demo"/);
  assert.match(html, /href="experiments\/accident-detection\/frontend\/profile\.html"/);
  assert.match(html, /href="experiments\/accident-detection\/frontend\/care-portal\.html"/);
});

test("root app.js handles service search, refill preview, and appointment preview in-memory", () => {
  const appSource = fs.readFileSync(path.join(repositoryRoot, "app.js"), "utf8");

  const cards = [
    createStubElement({ dataset: { search: "medicine pharmacy" }, textContent: "Medicine access" }),
    createStubElement({ dataset: { search: "accident ambulance" }, textContent: "Accident detection" }),
  ];

  const elements = new Map([
    [".service-search", createStubElement()],
    ["#service-query", createStubElement({ value: "medicine" })],
    ["#search-status", createStubElement()],
    ["#empty-state", createStubElement()],
    ["#refill-form", createStubElement()],
    ["#refill-result", createStubElement({ hidden: true })],
    ["#demo-prescription", createStubElement({ value: "Sample prescription A" })],
    ["#demo-area", createStubElement({ value: "Sample area North" })],
    ["#reset-refill", createStubElement()],
    ["#result-prescription", createStubElement()],
    ["#result-area", createStubElement()],
    ["#result-title", createStubElement()],
    ["#appointment-form", createStubElement()],
    ["#appointment-result", createStubElement({ hidden: true })],
    ["#demo-clinic", createStubElement({ value: "Sample General Clinic" })],
    ["#demo-slot", createStubElement({ value: "General Checkup — Tomorrow 10:00 AM" })],
    ["#reset-appointment", createStubElement()],
    ["#result-clinic", createStubElement()],
    ["#result-slot", createStubElement()],
    ["#appointment-result-title", createStubElement()],
  ]);

  const document = {
    querySelector(selector) {
      return elements.get(selector) || null;
    },
    querySelectorAll(selector) {
      return selector === ".service-card" ? cards : [];
    },
  };

  vm.runInNewContext(appSource, { document });

  elements.get(".service-search").trigger("submit");
  assert.equal(cards[0].hidden, false);
  assert.equal(cards[1].hidden, true);
  assert.match(elements.get("#search-status").textContent, /1 planned care option found/);

  elements.get("#refill-form").trigger("submit");
  assert.equal(elements.get("#refill-result").hidden, false);
  assert.equal(elements.get("#result-prescription").textContent, "Sample prescription A");
  assert.equal(elements.get("#result-area").textContent, "Sample area North");

  elements.get("#appointment-form").trigger("submit");
  assert.equal(elements.get("#appointment-result").hidden, false);
  assert.equal(elements.get("#result-clinic").textContent, "Sample General Clinic");
  assert.equal(elements.get("#result-slot").textContent, "General Checkup — Tomorrow 10:00 AM");
});