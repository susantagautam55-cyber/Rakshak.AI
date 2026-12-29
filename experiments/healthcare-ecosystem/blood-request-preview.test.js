"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  createBloodRequest,
  listBloodQueue,
  upsertBloodRequest,
  cancelBloodRequest
} = require("./blood-request-preview");

test("blood request keeps the requesting facility and receiving service in its queue entry", () => {
  const createdAt = "2026-01-01T09:00:00.000Z";
  const request = createBloodRequest({
    id: "facility-route-1",
    coordinatorId: "coordinator-a",
    backupId: "coordinator-b",
    createdAt,
    sourceFacilityId: "facility-sample-2",
    sourceFacilityName: "Sample Community Hospital",
    receivingOrganizationId: "blood-service-sample-2",
    receivingOrganizationName: "Sample Regional Blood Service"
  });

  const queue = listBloodQueue(upsertBloodRequest([], request), createdAt);

  assert.deepEqual(queue[0].sourceFacility, {
    id: "facility-sample-2",
    name: "Sample Community Hospital"
  });
  assert.deepEqual(queue[0].receivingOrganization, {
    id: "blood-service-sample-2",
    name: "Sample Regional Blood Service"
  });
  assert.equal(queue[0].id, "facility-route-1");
  assert.equal(queue[0].status, "submitted");
});

test("blood request requires both organisation references and preserves them after cancellation", () => {
  const input = {
    id: "facility-route-2",
    coordinatorId: "coordinator-a",
    backupId: "coordinator-b",
    createdAt: "2026-01-01T09:00:00.000Z"
  };
  assert.throws(() => createBloodRequest({ ...input, sourceFacilityId: "", sourceFacilityName: "Sample Hospital" }));
  assert.throws(() => createBloodRequest({ ...input, receivingOrganizationId: "", receivingOrganizationName: "Sample Blood Service" }));

  const request = createBloodRequest(input);
  const queue = listBloodQueue([cancelBloodRequest(request)], input.createdAt, true);

  assert.deepEqual(queue[0].sourceFacility, {
    id: "sample-facility-kushma",
    name: "Sample District Hospital"
  });
  assert.deepEqual(queue[0].receivingOrganization, {
    id: "sample-blood-service-kushma",
    name: "Sample Blood Service"
  });
  assert.equal(queue[0].status, "cancelled");
});
