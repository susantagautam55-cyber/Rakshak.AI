"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const repositoryRoot = path.resolve(__dirname, "../../../../");

test("public trust pages describe the validation and privacy posture", () => {
  for (const [file, requiredText] of [
    ["safety.html", "Human review is the only response."],
    ["research.html", "Simulation is evidence of behavior, not real-world performance."],
    ["data-privacy.html", "No patient database exists in this prototype."],
  ]) {
    const page = fs.readFileSync(path.join(repositoryRoot, file), "utf8");
    assert.match(page, new RegExp(requiredText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("public trust pages use local shared styles and no data collection forms", () => {
  for (const file of ["safety.html", "research.html", "data-privacy.html"]) {
    const page = fs.readFileSync(path.join(repositoryRoot, file), "utf8");
    assert.match(page, /href="styles\.css"/);
    assert.doesNotMatch(page, /<form\b/i);
  }
});

test("public static pages set a restrictive meta Content Security Policy", () => {
  for (const file of ["index.html", "safety.html", "research.html", "data-privacy.html"]) {
    const page = fs.readFileSync(path.join(repositoryRoot, file), "utf8");
    assert.match(page, /http-equiv="Content-Security-Policy"/);
    assert.match(page, /object-src 'none'/);
    assert.match(page, /script-src 'self'/);
    assert.match(page, /referrer" content="strict-origin-when-cross-origin"/);
  }
});
