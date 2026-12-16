"use strict";

(function initCarePortal() {
  const { createCarePortalStore } = window.RakshakCarePortalStore;
  const store = createCarePortalStore();

  const tabPatient = document.getElementById("tab-patient");
  const tabDoctor = document.getElementById("tab-doctor");
  const panelPatient = document.getElementById("panel-patient");
  const panelDoctor = document.getElementById("panel-doctor");

  const consentDoctor = document.getElementById("consent-doctor");
  const consentResponder = document.getElementById("consent-responder");
  const patientRecordEl = document.getElementById("patient-record");
  const requestForm = document.getElementById("patient-request-form");
  const requestType = document.getElementById("request-type");
  const requestItem = document.getElementById("request-item");
  const requestDetail = document.getElementById("request-detail");
  const patientRequestsEl = document.getElementById("patient-requests");
  const patientAuditEl = document.getElementById("patient-audit");

  const doctorReasonEl = document.getElementById("doctor-access-reason");
  const doctorSummaryEl = document.getElementById("doctor-patient-summary");
  const doctorQueueEl = document.getElementById("doctor-queue");

  function createBadge(status) {
    const span = document.createElement("span");
    span.className = `badge ${status}`;
    span.textContent = status.toUpperCase();
    return span;
  }

  function renderPatient() {
    const view = store.getPatientView();
    consentDoctor.checked = view.consent.doctorAccess;
    consentResponder.checked = view.consent.responderAccess;
    patientRecordEl.textContent = JSON.stringify(view.patient, null, 2);

    patientRequestsEl.textContent = "";
    for (const req of view.requests) {
      const item = document.createElement("div");
      item.className = "req-item";

      const title = document.createElement("div");
      title.textContent = `[${req.type.toUpperCase()}] ${req.item} — ${req.detail} `;
      title.appendChild(createBadge(req.status));
      item.appendChild(title);

      if (req.clinicianNote) {
        const note = document.createElement("small");
        note.textContent = `Clinician note: ${req.clinicianNote}`;
        item.appendChild(note);
      }
      patientRequestsEl.appendChild(item);
    }

    patientAuditEl.textContent = "";
    for (const entry of view.auditLog) {
      const li = document.createElement("li");
      li.textContent = `${entry.timestamp} | ${entry.actor} | ${entry.action} | ${entry.outcome}`;
      patientAuditEl.appendChild(li);
    }
  }

  function renderDoctor() {
    const view = store.getDoctorView();
    doctorReasonEl.textContent = view.reason;
    doctorSummaryEl.textContent = view.accessAllowed
      ? JSON.stringify(view.patientSummary, null, 2)
      : "No clinical fields visible.";

    doctorQueueEl.textContent = "";
    for (const req of view.requests) {
      const row = document.createElement("div");
      row.className = "req-item";

      const title = document.createElement("div");
      title.textContent = `${req.id} · [${req.type.toUpperCase()}] ${req.item} (${req.detail}) `;
      title.appendChild(createBadge(req.status));
      row.appendChild(title);

      if (req.status === "pending") {
        const controls = document.createElement("div");
        controls.className = "row";
        const noteInput = document.createElement("input");
        noteInput.type = "text";
        noteInput.placeholder = "Optional fictional note";

        const approveBtn = document.createElement("button");
        approveBtn.type = "button";
        approveBtn.textContent = "Approve";
        approveBtn.addEventListener("click", () => {
          store.resolveRequest(req.id, "approved", noteInput.value);
          renderDoctor();
        });

        const declineBtn = document.createElement("button");
        declineBtn.type = "button";
        declineBtn.className = "secondary";
        declineBtn.textContent = "Decline";
        declineBtn.addEventListener("click", () => {
          store.resolveRequest(req.id, "declined", noteInput.value);
          renderDoctor();
        });

        controls.append(noteInput, approveBtn, declineBtn);
        row.appendChild(controls);
      } else if (req.clinicianNote) {
        const note = document.createElement("small");
        note.textContent = `Note: ${req.clinicianNote}`;
        row.appendChild(note);
      }

      doctorQueueEl.appendChild(row);
    }
  }

  function switchTab(active) {
    const isPatient = active === "patient";
    tabPatient.setAttribute("aria-selected", String(isPatient));
    tabDoctor.setAttribute("aria-selected", String(!isPatient));
    panelPatient.hidden = !isPatient;
    panelDoctor.hidden = isPatient;
    if (isPatient) {
      renderPatient();
    } else {
      renderDoctor();
    }
  }

  tabPatient.addEventListener("click", () => switchTab("patient"));
  tabDoctor.addEventListener("click", () => switchTab("doctor"));

  consentDoctor.addEventListener("change", () => {
    store.setConsent({ doctorAccess: consentDoctor.checked });
    renderPatient();
  });

  consentResponder.addEventListener("change", () => {
    store.setConsent({ responderAccess: consentResponder.checked });
    renderPatient();
  });

  requestForm.addEventListener("submit", (event) => {
    event.preventDefault();
    store.submitRequest({
      type: requestType.value,
      item: requestItem.value,
      detail: requestDetail.value,
    });
    requestForm.reset();
    renderPatient();
  });

  renderPatient();
}());