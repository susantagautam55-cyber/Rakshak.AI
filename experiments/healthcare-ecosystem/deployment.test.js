"use strict";

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const repoRoot = path.resolve(__dirname, "../..");
const frontendDir = path.join(repoRoot, "experiments/accident-detection/frontend");
const pagesWorkflow = fs.readFileSync(path.join(repoRoot, ".github/workflows/pages.yml"), "utf8");

test("Pages deployment copies every healthcare module referenced by frontend pages", () => {
  const referenced = new Set();
  for (const name of fs.readdirSync(frontendDir)) {
    if (!name.endsWith(".html")) continue;
    const html = fs.readFileSync(path.join(frontendDir, name), "utf8");
    for (const match of html.matchAll(/["']\.\.\/\.\.\/healthcare-ecosystem\/([A-Za-z0-9._-]+\.js)["']/g)) {
      referenced.add(match[1]);
    }
  }

  assert.ok(referenced.size > 0, "expected at least one healthcare module reference");
  for (const file of referenced) {
    assert.ok(
      fs.existsSync(path.join(repoRoot, "experiments/healthcare-ecosystem", file)),
      `referenced module does not exist: ${file}`
    );
    const escaped = file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(
      pagesWorkflow,
      new RegExp(`experiments/healthcare-ecosystem/${escaped}`),
      `pages workflow does not copy referenced module: ${file}`
    );
  }
});
