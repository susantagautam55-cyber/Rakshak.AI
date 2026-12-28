(function exposeStaffRoster(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RakshakStaffRoster = api;
}(typeof globalThis === "object" ? globalThis : this, () => {
"use strict";

const STAFF_ROLES = Object.freeze(["coordinator", "supervisor"]);

function createStaffRoster(organizationId, staff) {
  if (typeof organizationId !== "string" || !organizationId.trim() || !Array.isArray(staff)) throw new TypeError("Organization and staff required");
  const ids = new Set();
  const members = staff.map(person => {
    if (!person || typeof person.id !== "string" || !person.id.trim() || ids.has(person.id)) throw new Error("Unique staff IDs required");
    if (!STAFF_ROLES.includes(person.role) || !["on_duty", "unavailable"].includes(person.availability)) throw new Error("Invalid staff role or availability");
    ids.add(person.id);
    return { id: person.id, role: person.role, availability: person.availability };
  });
  return { organizationId, members, isSimulated: true };
}

function setStaffAvailability(roster, staffId, availability) {
  if (!roster || roster.isSimulated !== true || !["on_duty", "unavailable"].includes(availability)) throw new Error("Invalid roster update");
  if (!roster.members.some(person => person.id === staffId)) throw new Error("Unknown staff member");
  return { ...roster, members: roster.members.map(person => person.id === staffId ? { ...person, availability } : { ...person }) };
}

function listDutyCoordinators(roster) {
  if (!roster || roster.isSimulated !== true) throw new Error("Simulated roster required");
  return roster.members.filter(person => person.role === "coordinator" && person.availability === "on_duty").map(person => ({ ...person }));
}

function summarizeStaffWorkload(roster, requests) {
  if (!roster || roster.isSimulated !== true || !Array.isArray(requests)) throw new TypeError("Simulated roster and requests required");
  const members = roster.members.filter(person => person.role === "coordinator").map(person => ({
    ...person, assigned: 0, awaitingAcknowledgment: 0
  }));
  const byId = new Map(members.map(person => [person.id, person]));
  let unassigned = 0;
  for (const request of requests) {
    if (!request || request.isSimulated !== true) throw new TypeError("Simulated requests required");
    if (["closed", "cancelled"].includes(request.status)) continue;
    if (request.ownerId) {
      const owner = byId.get(request.ownerId);
      if (owner) owner.assigned++;
    } else if (request.status === "submitted") {
      unassigned++;
      const primary = byId.get(request.coordinatorId);
      if (primary) primary.awaitingAcknowledgment++;
      if (request.backupMessage) {
        const backup = byId.get(request.backupId);
        if (backup && request.backupId !== request.coordinatorId) backup.awaitingAcknowledgment++;
      }
    }
  }
  return { members, unassigned };
}

function rankDutyCoordinators(roster, requests) {
  return summarizeStaffWorkload(roster, requests).members
    .filter(person => person.availability === "on_duty")
    .sort((a, b) => (a.assigned + a.awaitingAcknowledgment) - (b.assigned + b.awaitingAcknowledgment) || a.id.localeCompare(b.id));
}

function selectWorkloadCoordinators(roster, requests) {
  const available = rankDutyCoordinators(roster, requests);
  if (available.length < 2) throw new Error("Two on-duty coordinators required; use the manual process");
  return { coordinatorId: available[0].id, backupId: available[1].id };
}

return { selectWorkloadCoordinators, summarizeStaffWorkload, rankDutyCoordinators, STAFF_ROLES, createStaffRoster, setStaffAvailability, listDutyCoordinators };
}));
