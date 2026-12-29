const workspaceByRole = Object.freeze({
  coordinator: "blood_coordination",
  doctor: "doctor",
  hospital_staff: "hospital",
  ambulance_driver: "ambulance",
  pharmacy_staff: "pharmacy"
});

export function workspaceList(memberships) {
  if (!Array.isArray(memberships)) throw new Error("INVALID_MEMBERSHIPS");
  const workspaces = [{ type: "patient", organisationId: null, membershipId: null }];
  for (const membership of memberships) {
    if (!membership || membership.status !== "active") continue;
    const type = Object.hasOwn(workspaceByRole, membership.role)
      ? workspaceByRole[membership.role] : null;
    if (!type || !membership.id || !membership.organisation_id) continue;
    workspaces.push({ type, organisationId: membership.organisation_id, membershipId: membership.id });
  }
  return workspaces;
}
