"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("landing links to existing preview pages", () => {
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  for (const page of ["care-portal.html", "blood-coordination.html"]) {
    assert.ok(html.includes('href="' + page + '"'));
    assert.ok(fs.existsSync(path.join(__dirname, page)));
  }
  assert.ok(html.includes('href="#idle"'));
  assert.ok(html.includes('id="idle"'));
});

test("care portal links back to landing", () => {
  const html = fs.readFileSync(path.join(__dirname, "care-portal.html"), "utf8");
  assert.ok(html.includes('href="./index.html"'));
});
