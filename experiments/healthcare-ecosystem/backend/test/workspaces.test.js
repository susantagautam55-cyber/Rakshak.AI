import test from "node:test";
import assert from "node:assert/strict";
import { workspaceList } from "../src/platform/workspaces.js";

test("a person has patient services and multiple workspaces", () => {
  const result = workspaceList([
    { id: "m1", organisation_id: "o1", role: "doctor", status: "active" },
    { id: "m2", organisation_id: "o2", role: "coordinator", status: "active" }
  ]);
  assert.deepEqual(result, [
    { type: "patient", organisationId: null, membershipId: null },
    { type: "doctor", organisationId: "o1", membershipId: "m1" },
    { type: "blood_coordination", organisationId: "o2", membershipId: "m2" }
  ]);
});

test("inactive and unknown roles do not produce workspaces", () => {
  assert.deepEqual(workspaceList([
    { id: "m1", organisation_id: "o1", role: "doctor", status: "inactive" },
    { id: "m2", organisation_id: "o2", role: "unknown", status: "active" }
  ]), [{ type: "patient", organisationId: null, membershipId: null }]);
});

test("membership input must be an array", () => {
  assert.throws(() => workspaceList(null), /INVALID_MEMBERSHIPS/);
});
