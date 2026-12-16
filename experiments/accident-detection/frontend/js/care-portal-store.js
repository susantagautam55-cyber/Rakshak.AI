(function exposeCarePortalStore(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.RakshakCarePortalStore = api;
  }
}(typeof globalThis === "object" ? globalThis : this, () => {
"use strict";

function createCarePortalStore(now = () => new Date().toISOString()) {
  const state = {
    is_simulated: true,
    patient: {
      id: "patient-sample-01",
      name: "Aarav Sample (Fictional)",
      age: 29,
      bloodGroup: "O+",
      criticalAllergies: ["Penicillin (severe)"],
      medications: ["Cetirizine 10mg PRN"],
      visitNotes: "Routine follow-up; fictional sample record only.",
      emergencyContact: "Sample Contact (+000-000-0100)",
    },
    consent: {
      doctorAccess: true,
      responderAccess: false,
    },
    triageEvent: null,
    requests: [
      {
        id: "req-1",
        type: "refill",
        item: "Sample prescription A",
        detail: "Sample area North",
        status: "pending",
        clinicianNote: "",
        createdAt: "2026-12-16T09:00:00.000Z",
        updatedAt: "2026-12-16T09:00:00.000Z",
      },
    ],
    auditLog: [],
    nextRequestNumber: 2,
  };

  function recordAudit(actor, action, allowed) {
    state.auditLog.unshift({
      timestamp: now(),
      actor,
      action,
      outcome: allowed ? "ALLOWED" : "DENIED",
    });
    if (state.auditLog.length > 20) {
      state.auditLog.length = 20;
    }
  }

  function setConsent(updates) {
    if (typeof updates?.doctorAccess === "boolean") {
      state.consent.doctorAccess = updates.doctorAccess;
      recordAudit("patient", `SET_DOCTOR_CONSENT_${updates.doctorAccess ? "ON" : "OFF"}`, true);
    }
    if (typeof updates?.responderAccess === "boolean") {
      state.consent.responderAccess = updates.responderAccess;
      recordAudit("patient", `SET_RESPONDER_CONSENT_${updates.responderAccess ? "ON" : "OFF"}`, true);
    }
    return { ...state.consent };
  }

  function triggerSimulatedTriage(pattern = "staged_impact_like_pattern") {
    const allowedPatterns = new Set([
      "staged_impact_like_pattern",
      "brief_impulse_with_continued_speed_pattern",
    ]);
    if (!allowedPatterns.has(pattern)) {
      throw new TypeError("Unsupported simulated triage pattern");
    }
    state.triageEvent = {
      is_simulated: true,
      automatedDispatch: false,
      pattern,
      createdAt: now(),
      dispatchNote: "Simulation only — no emergency services contacted.",
    };
    recordAudit("system", `SIMULATED_TRIAGE_${pattern.toUpperCase()}`, true);
    return { ...state.triageEvent };
  }

  function clearSimulatedTriage() {
    state.triageEvent = null;
    recordAudit("patient", "CLEAR_SIMULATED_TRIAGE", true);
  }

  function submitRequest({ type, item, detail }) {
    if (type !== "refill" && type !== "appointment") {
      throw new TypeError("Request type must be refill or appointment");
    }
    if (typeof item !== "string" || !item.trim() || typeof detail !== "string" || !detail.trim()) {
      throw new TypeError("Request item and detail are required");
    }
    const timestamp = now();
    const request = {
      id: `req-${state.nextRequestNumber++}`,
      type,
      item: item.trim(),
      detail: detail.trim(),
      status: "pending",
      clinicianNote: "",
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    state.requests.unshift(request);
    recordAudit("patient", `SUBMIT_${type.toUpperCase()}`, true);
    return { ...request };
  }

  function getPatientView() {
    return {
      is_simulated: true,
      patient: {
        ...state.patient,
        criticalAllergies: [...state.patient.criticalAllergies],
        medications: [...state.patient.medications],
      },
      consent: { ...state.consent },
      triageEvent: state.triageEvent ? { ...state.triageEvent } : null,
      requests: state.requests.map((req) => ({ ...req })),
      auditLog: state.auditLog.map((entry) => ({ ...entry })),
    };
  }

  function getDoctorView() {
    const allowed = state.consent.doctorAccess === true;
    recordAudit("doctor", "VIEW_PATIENT_SUMMARY", allowed);
    return {
      is_simulated: true,
      accessAllowed: allowed,
      patientSummary: allowed
        ? {
            name: state.patient.name,
            age: state.patient.age,
            bloodGroup: state.patient.bloodGroup,
            criticalAllergies: [...state.patient.criticalAllergies],
            medications: [...state.patient.medications],
            visitNotes: state.patient.visitNotes,
          }
        : null,
      reason: allowed
        ? "Clinical summary visible (emergency contact masked)."
        : "Clinical record hidden: patient disabled doctor access consent.",
      requests: state.requests.map((req) => ({ ...req })),
    };
  }

  function getResponderView() {
    const allowed = state.consent.responderAccess === true;
    recordAudit("responder", "VIEW_EMERGENCY_CARD", allowed);
    return {
      is_simulated: true,
      automatedDispatch: false,
      accessAllowed: allowed,
      triageEvent: state.triageEvent ? { ...state.triageEvent } : null,
      emergencyCard: allowed
        ? {
            bloodGroup: state.patient.bloodGroup,
            criticalAllergies: [...state.patient.criticalAllergies],
          }
        : null,
      reason: allowed
        ? "Minimal emergency card visible (name, medications, visit notes, and emergency contact masked)."
        : "Emergency card hidden: patient disabled responder access consent.",
    };
  }

  function resolveRequest(requestId, decision, note = "") {
    if (decision !== "approved" && decision !== "declined") {
      throw new TypeError("Decision must be approved or declined");
    }
    const target = state.requests.find((req) => req.id === requestId);
    if (!target) {
      throw new TypeError(`Unknown request: ${requestId}`);
    }
    target.status = decision;
    target.clinicianNote = typeof note === "string" ? note.trim() : "";
    target.updatedAt = now();
    recordAudit("doctor", `${decision.toUpperCase()}_${target.type.toUpperCase()}`, true);
    return { ...target };
  }

  return Object.freeze({
    clearSimulatedTriage,
    getDoctorView,
    getPatientView,
    getResponderView,
    resolveRequest,
    setConsent,
    submitRequest,
    triggerSimulatedTriage,
  });
}

return Object.freeze({ createCarePortalStore });
}));