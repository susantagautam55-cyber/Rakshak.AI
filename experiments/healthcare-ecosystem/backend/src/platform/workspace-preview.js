import { workspaceList } from "./workspaces.js";

const previewMemberships = Object.freeze({
  patient: [],
  doctor: [
    { id: "sample-doctor-membership", organisation_id: "sample-clinic", role: "doctor", status: "active" }
  ],
  hospital: [
    { id: "sample-hospital-membership", organisation_id: "sample-hospital", role: "hospital_staff", status: "active" }
  ],
  ambulance: [
    { id: "sample-ambulance-membership", organisation_id: "sample-ambulance-service", role: "ambulance_driver", status: "active" }
  ],
  blood_coordination: [
    { id: "sample-blood-membership", organisation_id: "sample-blood-organisation", role: "coordinator", status: "active" }
  ],
  pharmacy: [
    { id: "sample-pharmacy-membership", organisation_id: "sample-pharmacy", role: "pharmacy_staff", status: "active" }
  ]
});

export function workspacePreview(profile) {
  if (typeof profile !== "string" || !Object.hasOwn(previewMemberships, profile)) return null;
  return workspaceList(previewMemberships[profile]).map(workspace => ({ type: workspace.type }));
}
