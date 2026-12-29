import test from "node:test";
import assert from "node:assert/strict";
import { workspacePreview } from "../src/platform/workspace-preview.js";

test("fictional profiles use the backend workspace model", () => {
  assert.deepEqual(workspacePreview("patient"), [{ type: "patient" }]);
  assert.deepEqual(workspacePreview("doctor"), [
    { type: "patient" },
    { type: "doctor" }
  ]);
  assert.deepEqual(workspacePreview("hospital"), [
    { type: "patient" },
    { type: "hospital" }
  ]);
  assert.deepEqual(workspacePreview("ambulance"), [
    { type: "patient" },
    { type: "ambulance" }
  ]);
  assert.deepEqual(workspacePreview("blood_coordination"), [
    { type: "patient" },
    { type: "blood_coordination" }
  ]);
  assert.deepEqual(workspacePreview("pharmacy"), [
    { type: "patient" },
    { type: "pharmacy" }
  ]);
});

test("unknown preview profiles are not accepted", () => {
  assert.equal(workspacePreview("unknown"), null);
  assert.equal(workspacePreview(null), null);
});
