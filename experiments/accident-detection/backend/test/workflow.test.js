"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const workflowDirectory = path.resolve(__dirname, "../../../../.github/workflows");
const workflow = fs.readFileSync(path.join(workflowDirectory, "backend-tests.yml"), "utf8");
const pagesWorkflow = fs.readFileSync(path.join(workflowDirectory, "pages.yml"), "utf8");

test("backend tests are configured for every push and pull request", () => {
  assert.match(workflow, /^  push:\s*$/m);
  assert.match(workflow, /^  pull_request:\s*$/m);
  assert.doesNotMatch(workflow, /^\s+paths:/m);
});

test("backend CI audits the committed npm lockfile", () => {
  assert.match(workflow, /npm ci\b/);
  assert.match(workflow, /npm audit --audit-level=moderate/);
});

test("GitHub Actions in both workflows are pinned to immutable commit SHAs", () => {
  for (const contents of [workflow, pagesWorkflow]) {
    const usesReferences = [...contents.matchAll(/^\s+uses:\s+\S+@([^\s#]+)(?:\s+#.*)?$/gm)];
    assert.ok(usesReferences.length > 0);
    for (const [, ref] of usesReferences) {
      assert.match(ref, /^[a-f0-9]{40}$/);
    }
  }
});
