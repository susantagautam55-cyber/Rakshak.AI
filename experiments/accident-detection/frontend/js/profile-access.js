(function exposeProfileAccess(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.RakshakProfileAccess = api;
  }
}(typeof globalThis === "object" ? globalThis : this, () => {
"use strict";

const VALID_ROLES = new Set(["patient", "clinician", "responder"]);

const SAMPLE_RECORD = Object.freeze({
  is_simulated: true,
  patientName: "Aarav Sample (Fictional)",
  age: 29,
  bloodGroup: "O+",
  criticalAllergies: Object.freeze(["Penicillin (severe)"]),
  medications: Object.freeze(["Cetirizine 10mg PRN"]),
  visitNotes: "Routine follow-up; fictional sample record only.",
  emergencyContact: "Sample Contact (+000-000-0100)",
});

function getAuthorizedProfileView(
  role,
  emergencyConsentGranted,
  record = SAMPLE_RECORD,
  clinicianConsentGranted = false,
) {
  if (!VALID_ROLES.has(role)) {
    throw new TypeError(`Unsupported role: ${role}`);
  }

  if (!record || record.is_simulated !== true) {
    throw new TypeError("Only fictional simulated sample records are allowed");
  }

  if (role === "patient") {
    return {
      allowed: true,
      role,
      fields: {
        patientName: record.patientName,
        age: record.age,
        bloodGroup: record.bloodGroup,
        criticalAllergies: [...record.criticalAllergies],
        medications: [...record.medications],
        visitNotes: record.visitNotes,
        emergencyContact: record.emergencyContact,
      },
      reason: "Full view granted to fictional record owner.",
    };
  }

  if (role === "clinician") {
    if (clinicianConsentGranted !== true) {
      return {
        allowed: false,
        role,
        fields: null,
        reason: "Access blocked: patient clinician consent is disabled.",
      };
    }

    return {
      allowed: true,
      role,
      fields: {
        patientName: record.patientName,
        age: record.age,
        bloodGroup: record.bloodGroup,
        criticalAllergies: [...record.criticalAllergies],
        medications: [...record.medications],
        visitNotes: record.visitNotes,
      },
      reason: "Clinical view granted; emergency contact masked.",
    };
  }

  if (emergencyConsentGranted !== true) {
    return {
      allowed: false,
      role,
      fields: null,
      reason: "Access blocked: patient emergency-triage consent is disabled.",
    };
  }

  return {
    allowed: true,
    role,
    fields: {
      bloodGroup: record.bloodGroup,
      criticalAllergies: [...record.criticalAllergies],
    },
    reason: "Least-privilege triage view granted with explicit simulated consent.",
  };
}

function createAuditEntry(role, action, allowed, timestamp = new Date().toISOString()) {
  if (!VALID_ROLES.has(role)) {
    throw new TypeError(`Unsupported role: ${role}`);
  }

  if (typeof action !== "string" || !action.trim()) {
    throw new TypeError("Audit action must be a non-empty string");
  }

  return Object.freeze({
    timestamp,
    role,
    action: action.trim(),
    outcome: allowed ? "ALLOWED" : "DENIED",
  });
}

return Object.freeze({
  SAMPLE_RECORD,
  createAuditEntry,
  getAuthorizedProfileView,
});
}));