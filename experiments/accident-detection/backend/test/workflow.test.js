"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const workflowPath = path.resolve(__dirname, "../../../../.github/workflows/backend-tests.yml");
const workflow = fs.readFileSync(workflowPath, "utf8");

test("backend tests are configured for every push and pull request", () => {
  assert.match(workflow, /^  push:\s*$/m);
  assert.match(workflow, /^  pull_request:\s*$/m);
  assert.doesNotMatch(workflow, /^\s+paths:/m);
});

test("backend CI audits the committed npm lockfile", () => {
  assert.match(workflow, /npm ci\b/);
  assert.match(workflow, /npm audit --audit-level=moderate/);
});
