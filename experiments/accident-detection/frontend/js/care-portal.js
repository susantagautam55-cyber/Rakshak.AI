"use strict";

(function initCarePortal() {
  const store = window.RakshakCarePortalStore.createCarePortalStore();
  let activeRole = "patient";
  let lastAccessedRole = "patient";
  let selectedProviderId = null;
  const requestDrafts = new Map();
  const reviewDrafts = new Map();
  const followUpDrafts = new Map();
  const medicineSelection = document.getElementById("medicine-selection");
  const medicineLabel = document.getElementById("medicine-selection-label");

  function resetMedicineSelection() {
    medicineSelection.replaceChildren();
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No catalog item selected";
    medicineSelection.appendChild(option);
    medicineLabel.hidden = true;
  }


  const tabButtons = {
    patient: document.getElementById("tab-patient"),
    doctor: document.getElementById("tab-doctor"),
    responder: document.getElementById("tab-responder"),
  };

  const panels = {
    patient: document.getElementById("panel-patient"),
    doctor: document.getElementById("panel-doctor"),
    responder: document.getElementById("panel-responder"),
  };

  const consentDoctor = document.getElementById("consent-doctor");
  const consentResponder = document.getElementById("consent-responder");
  const triagePattern = document.getElementById("triage-pattern");
  const simulateTriageBtn = document.getElementById("simulate-triage-btn");
  const clearTriageBtn = document.getElementById("clear-triage-btn");
  const patientTriageStatus = document.getElementById("patient-triage-status");
  const requestForm = document.getElementById("patient-request-form");
  const requestType = document.getElementById("request-type");
  const requestItem = document.getElementById("request-item");
  const requestDetail = document.getElementById("request-detail");
  const patientRequestsList = document.getElementById("patient-requests-list");
  const patientRequestMedicine = document.getElementById("patient-request-medicine");
  const patientRequestSort = document.getElementById("patient-request-sort");
  const doctorRequestMedicine = document.getElementById("doctor-request-medicine");
  const doctorRequestSort = document.getElementById("doctor-request-sort");
  const patientRequestWorkload = document.getElementById("patient-request-workload");
  const patientRequestSearch = document.getElementById("patient-request-search");
  const patientRequestStatus = document.getElementById("patient-request-status");
  const patientRequestType = document.getElementById("patient-request-type");
  const patientRequestProvider = document.getElementById("patient-request-provider");
  const doctorRequestWorkload = document.getElementById("doctor-request-workload");
  const doctorRequestSearch = document.getElementById("doctor-request-search");
  const doctorRequestStatus = document.getElementById("doctor-request-status");
  const doctorRequestType = document.getElementById("doctor-request-type");
  const doctorRequestProvider = document.getElementById("doctor-request-provider");
  const patientRequestSummary = document.getElementById("patient-request-summary");
  const doctorRequestSummary = document.getElementById("doctor-request-summary");
  const auditLogList = document.getElementById("audit-log-list");
  const providerLocation = document.getElementById("provider-location");
  const providerType = document.getElementById("provider-type");
  const providerSearch = document.getElementById("provider-search");
  const medicineStatus = document.getElementById("medicine-status");
  const providerList = document.getElementById("provider-list");
  const providerSelectionStatus = document.getElementById("provider-selection-status");

  const doctorAccessStatus = document.getElementById("doctor-access-status");
  const doctorPatientSummary = document.getElementById("doctor-patient-summary");
  const doctorRequestsList = document.getElementById("doctor-requests-list");

  const responderAccessStatus = document.getElementById("responder-access-status");
  const responderTriageBox = document.getElementById("responder-triage-box");
  const responderEmergencyCard = document.getElementById("responder-emergency-card");

  function clearElement(el) {
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function createTag(text, className) {
    const span = document.createElement("span");
    span.className = className;
    span.textContent = text;
    return span;
  }

  const clearProviderSelection = document.getElementById("clear-provider-selection");

  function renderProviderDirectory() {
    clearElement(providerList);
    const filters = {};
    if (providerLocation.value) filters.location = providerLocation.value;
    if (providerType.value) filters.type = providerType.value;
    if (providerSearch.value.trim()) filters.query = providerSearch.value.trim();
    if (medicineStatus.value) filters.medicineStatus = medicineStatus.value;
    const providers = window.RakshakProviderDirectory.listProviders(filters);

    const summary = window.RakshakProviderDirectory.getDirectorySummary(filters);
    document.getElementById("provider-result-count").textContent = `${summary.total} fictional providers · Hospitals: ${summary.byType.hospital} · Clinicians: ${summary.byType.clinician} · Pharmacies: ${summary.byType.pharmacy}`;
    const locations = Object.entries(summary.byLocation).sort(([a], [b]) => a.localeCompare(b));
    if (locations.length) {
      document.getElementById("provider-result-count").textContent += " · " +
        locations.map(([location, count]) => `${location}: ${count}`).join(" · ");
    }
    if (providers.length === 0) {
      const empty = document.createElement("li");
      empty.textContent = "No fictional providers found.";
      providerList.appendChild(empty);
      return;
    }

    providers.forEach((provider) => {
      const item = document.createElement("li");
      item.className = "card-item";
      const title = document.createElement("strong");
      title.textContent = provider.name;
      const details = document.createElement("p");
      details.textContent = `${provider.type} · ${provider.location} · ${provider.services.join(", ")}`;
      item.appendChild(title);
      item.appendChild(details);
      if (provider.type === "pharmacy") {
        const catalog = document.createElement("ul");
        const medicines = window.RakshakProviderDirectory.listMedicineAvailability(provider.id);
        medicines.forEach(medicine => {
          const entry = document.createElement("li");
          entry.textContent = `${medicine.name}: ${medicine.status} (fictional)`;
          catalog.appendChild(entry);
        });
        if (!medicines.length) {
          const entry = document.createElement("li");
          entry.textContent = "No fictional availability listed.";
          catalog.appendChild(entry);
        }
        item.appendChild(catalog);
      }
      const selectButton = document.createElement("button");
      selectButton.type = "button";
      selectButton.className = "btn-secondary";
      selectButton.textContent = "Use this provider";
      selectButton.addEventListener("click", () => {
        requestType.value = provider.type === "pharmacy" ? "refill" : "appointment";
        requestItem.value = provider.name;
        selectedProviderId = provider.id;
        resetMedicineSelection();
        clearProviderSelection.disabled = false;
        if (provider.type === "pharmacy") {
          const summary = window.RakshakProviderDirectory.getPharmacySummary(provider.id);
          medicineLabel.hidden = false;
          summary.medicines.forEach(medicine => {
            const option = document.createElement("option");
            option.value = medicine.id;
            option.textContent = `${medicine.name} (${medicine.status}, fictional)`;
            medicineSelection.appendChild(option);
          });
          providerSelectionStatus.textContent = `Selected: ${provider.name}. Fictional catalog: ${summary.available} available, ${summary.unavailable} unavailable. Enter request details below; availability is not approval.`;
        } else {
          providerSelectionStatus.textContent = `Selected: ${provider.name}. Enter the request details below.`;
        }
        requestDetail.focus();
      });
      item.appendChild(selectButton);
      providerList.appendChild(item);
    });
  }

  function renderQueueBreakdown(element, summary) {
    clearElement(element);
    if (!summary) {
      element.textContent = "Queue breakdown hidden until doctor consent is enabled.";
      return;
    }
    const add = (label, counts) => {
      const line = document.createElement("p");
      line.textContent = `${label}: ${counts.total} total · ${counts.pending} pending · ${counts.approved} approved · ${counts.completed} completed · ${counts.declined} declined · ${counts.cancelled} cancelled`;
      element.appendChild(line);
    };
    add("Appointments", summary.byType.appointment);
    const workload = summary.appointments.workload;
    const appointmentWork = document.createElement("p");
    appointmentWork.textContent = `Appointment workload: ${workload.awaitingReview} awaiting review · ${workload.awaitingCompletion} awaiting completion · ${workload.closed} closed.`;
    element.appendChild(appointmentWork);
    Object.entries(summary.appointments.byProvider).forEach(([id, counts]) => {
      const provider = id === "manual" ? null : window.RakshakProviderDirectory.getProvider(id);
      add(`Appointment queue — ${provider ? provider.name : "Manual entry"}`, counts);
    });
    add("Medicine refills", summary.byType.refill);
    const refill = summary.refillWorkload;
    const refillWork = document.createElement("p");
    refillWork.textContent = `Refill workload: ${refill.awaitingReview} awaiting review · ${refill.awaitingCompletion} awaiting completion · ${refill.closed} closed.`;
    element.appendChild(refillWork);
    const catalog = document.createElement("p");
    const availability = summary.byMedicineAvailability;
    catalog.textContent = `Refill catalog snapshots: ${availability.available} available · ${availability.unavailable} unavailable · ${availability.notSelected} not selected (not approval).`;
    element.appendChild(catalog);
    Object.entries(summary.byProvider).forEach(([id, counts]) => {
      const provider = id === "manual" ? null : window.RakshakProviderDirectory.getProvider(id);
      add(provider ? provider.name : "Manual entry", counts);
      const open = document.createElement("p");
      open.textContent = `Open requests: ${counts.pending + counts.approved} · Closed: ${counts.declined + counts.cancelled + counts.completed}`;
      element.appendChild(open);
      const types = summary.byProviderType[id];
      const breakdown = document.createElement("p");
      breakdown.textContent = `Appointments: ${types.appointment.total} · Refills: ${types.refill.total}`;
      element.appendChild(breakdown);
      const typeWork = document.createElement("p");
      const openCount = count => count.pending + count.approved;
      typeWork.textContent = `Open appointments: ${openCount(types.appointment)} · Open refills: ${openCount(types.refill)}`;
      element.appendChild(typeWork);
    });
  }

  function appendRequestHistory(element, requestId, role) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Request timeline";
    const list = document.createElement("ol");
    details.appendChild(summary);
    details.appendChild(list);
    details.addEventListener("toggle", () => {
      if (!details.open) return;
      clearElement(list);
      const history = store.getRequestHistorySummary(requestId, role);
      if (!history.accessAllowed) {
        const notice = document.createElement("li");
        notice.textContent = "Request history is hidden because doctor consent is disabled.";
        list.appendChild(notice);
        return;
      }
      if (history.entries.length === 0) {
        const notice = document.createElement("li");
        notice.textContent = "No request history is available.";
        list.appendChild(notice);
        return;
      }
      const overview = document.createElement("li");
      overview.textContent = `Retained events: ${history.entries.length} · Latest: ${history.latestEntry.action}`;
      list.appendChild(overview);
      const actions = document.createElement("li");
      actions.textContent = Object.entries(history.actionCounts).map(([action, count]) => `${action}: ${count}`).join(" · ");
      list.appendChild(actions);
      if (history.truncated) {
        const notice = document.createElement("li");
        notice.textContent = `${history.omittedCount} intermediate events were omitted from this preview.`;
        list.appendChild(notice);
      }
      history.entries.forEach(entry => {
        const item = document.createElement("li");
        item.textContent = `${entry.action} · ${entry.timestamp}`;
        list.appendChild(item);
      });
    });
    element.appendChild(details);
  }

  function renderRequestSummary(element, requests) {
    clearElement(element);
    const counts = window.RakshakCarePortalStore.getQueueCounts(requests);
    element.textContent = `Total: ${requests.length} · Pending: ${counts.pending} · Approved: ${counts.approved} · Completed: ${counts.completed} · Declined: ${counts.declined} · Cancelled: ${counts.cancelled}`;
  }

  function renderPatientPanel() {
    const view = store.getPatientView();
    const pendingIds = new Set(view.requests.filter(request => request.status === "pending").map(request => request.id));
    for (const id of requestDrafts.keys()) {
      if (!pendingIds.has(id)) requestDrafts.delete(id);
    }
    consentDoctor.checked = view.consent.doctorAccess;
    consentResponder.checked = view.consent.responderAccess;

    if (view.triageEvent) {
      patientTriageStatus.textContent = `Active simulated handoff: ${view.triageEvent.pattern} (${view.triageEvent.dispatchNote})`;
      clearTriageBtn.disabled = false;
    } else {
      patientTriageStatus.textContent = "No active simulated triage handoff.";
      clearTriageBtn.disabled = true;
    }

    renderRequestSummary(patientRequestSummary, view.requests);
    patientRequestSummary.textContent += ` · Preview slots remaining: ${view.requestCapacity.remaining}/${view.requestCapacity.limit}`;
    requestForm.querySelector('button[type="submit"]').disabled = view.requestCapacity.remaining === 0;
    renderQueueBreakdown(document.getElementById("patient-queue-breakdown"), view.requestSummary);
    clearElement(patientRequestsList);
    const requests = window.RakshakCarePortalStore.sortRequests(window.RakshakCarePortalStore.filterRequests(view.requests, { workload: patientRequestWorkload.value, search: patientRequestSearch.value, status: patientRequestStatus.value, type: patientRequestType.value, provider: patientRequestProvider.value, medicine: patientRequestMedicine.value }), patientRequestSort.value);
    patientRequestSummary.textContent += ` · Showing: ${requests.length}/${view.requests.length}`;
    const patientCounts = window.RakshakCarePortalStore.getQueueCounts(requests);
    patientRequestSummary.textContent += ` · Filtered pending: ${patientCounts.pending} · Filtered approved: ${patientCounts.approved} · Filtered open: ${patientCounts.pending + patientCounts.approved} · Filtered closed: ${patientCounts.declined + patientCounts.cancelled + patientCounts.completed}`;
    const filteredAppointments = window.RakshakCarePortalStore.getQueueCounts(requests.filter(request => request.type === "appointment"));
    const filteredRefills = window.RakshakCarePortalStore.getQueueCounts(requests.filter(request => request.type === "refill"));
    patientRequestSummary.textContent += ` · Appointments: ${filteredAppointments.total} · Refills: ${filteredRefills.total}`;
    if (!requests.length) {
      const empty = document.createElement("li");
      empty.textContent = "No requests match these filters.";
      patientRequestsList.appendChild(empty);
    }
    requests.forEach((req) => {
      const li = document.createElement("li");
      li.className = "card-item";

      const header = document.createElement("div");
      header.className = "item-header";
      const title = document.createElement("strong");
      title.textContent = `${req.type === "refill" ? "Medicine Refill" : "Appointment"}: ${req.item}`;
      header.appendChild(title);
      header.appendChild(createTag(req.status.toUpperCase(), `badge badge-${req.status}`));

      const detail = document.createElement("p");
      detail.textContent = `Details: ${req.detail}`;

      li.appendChild(header);
      const reference = document.createElement("p");
      reference.className = "clinician-note";
      reference.textContent = `Reference: ${req.id} · Last updated: ${req.updatedAt}`;
      li.appendChild(reference);
      li.appendChild(detail);
      const nextStep = document.createElement("p");
      nextStep.className = "clinician-note";
      nextStep.textContent = window.RakshakCarePortalStore.getRequestNextStep(req);
      li.appendChild(nextStep);
      if (req.clinicianNote) {
        const review = document.createElement("p");
        review.className = "clinician-note";
        review.textContent = `Review note: ${req.clinicianNote}`;
        li.appendChild(review);
      }
      if (req.followUpNote) {
        const followUp = document.createElement("p");
        followUp.className = "clinician-note";
        followUp.textContent = `Simulated follow-up: ${req.followUpNote}`;
        li.appendChild(followUp);
      }
      const timestamp = document.createElement("p");
      timestamp.className = "clinician-note";
      timestamp.textContent = `Submitted: ${req.createdAt}${req.reviewedAt ? ` · Reviewed: ${req.reviewedAt}` : ""}${req.completedAt ? ` · Completed: ${req.completedAt}` : ""}${req.status === "cancelled" ? ` · Cancelled: ${req.updatedAt}` : ""}`;
      li.appendChild(timestamp);
      if (req.medicineName) {
        const medicine = document.createElement("p");
        medicine.textContent = `Fictional catalog: ${req.medicineName} · ${req.medicineStatus} at submission (not approval).`;
        li.appendChild(medicine);
      }
      if (req.providerId) {
        const provider = document.createElement("p");
        const entry = window.RakshakProviderDirectory.getProvider(req.providerId);
        provider.textContent = entry
          ? `Directory provider: ${entry.name} · ${entry.location} · ${entry.type}`
          : "Directory provider unavailable in this preview.";
        li.appendChild(provider);
      }

      if (req.status === "pending") {
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "btn-secondary";
        edit.textContent = req.type === "appointment" ? "Update preferred time" : "Update refill details";
        const field = document.createElement("input");
        field.type = "text";
        field.maxLength = 200;
        field.value = requestDrafts.has(req.id) ? requestDrafts.get(req.id) : req.detail;
        field.addEventListener("input", () => requestDrafts.set(req.id, field.value));
        field.setAttribute("aria-label", "Updated request details");
        field.hidden = !requestDrafts.has(req.id);
        const message = document.createElement("p");
        message.className = "clinician-note";
        message.setAttribute("aria-live", "polite");
        const save = document.createElement("button");
        save.type = "button";
        save.className = "btn-secondary";
        save.textContent = "Save update";
        save.hidden = !requestDrafts.has(req.id);
        edit.hidden = requestDrafts.has(req.id);
        edit.addEventListener("click", () => {
          requestDrafts.set(req.id, field.value);
          field.hidden = false;
          save.hidden = false;
          edit.hidden = true;
          field.focus();
        });
        save.addEventListener("click", () => {
          try {
            if (req.type === "appointment") {
              store.updateAppointmentTime(req.id, field.value, activeRole);
            } else {
              store.updateRequestDetails(req.id, field.value, activeRole);
            }
            requestDrafts.delete(req.id);
            renderPatientPanel();
          } catch (error) {
            message.textContent = error.message;
          }
        });
        const discard = document.createElement("button");
        discard.type = "button";
        discard.className = "btn-secondary";
        discard.textContent = "Discard edit";
        discard.hidden = !requestDrafts.has(req.id);
        edit.addEventListener("click", () => {
          discard.hidden = false;
        });
        discard.addEventListener("click", () => {
          requestDrafts.delete(req.id);
          field.value = req.detail;
          field.hidden = true;
          save.hidden = true;
          discard.hidden = true;
          edit.hidden = false;
          message.textContent = "";
          edit.focus();
        });
        li.appendChild(edit);
        li.appendChild(field);
        li.appendChild(save);
        li.appendChild(discard);
        li.appendChild(message);
      }

      if (req.status === "pending") {
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "btn-secondary";
        cancel.textContent = "Cancel request";
        cancel.addEventListener("click", () => {
          if (!window.confirm("Cancel this simulated request? This cannot be undone.")) return;
          store.cancelRequest(req.id, activeRole);
          requestDrafts.delete(req.id);
          renderPatientPanel();
        });
        li.appendChild(cancel);
      }

      appendRequestHistory(li, req.id, "patient");
      patientRequestsList.appendChild(li);
    });

    clearElement(auditLogList);
    const audit = view.auditSummary;
    const summary = document.createElement("li");
    summary.className = "audit-item";
    summary.textContent = `Session events: ${audit.total} total · ${audit.retained.allowed} allowed and ${audit.retained.denied} denied in preview · ${audit.omitted} omitted.`;
    auditLogList.appendChild(summary);
    if (audit.total > audit.omitted) {
      const actors = document.createElement("li");
      actors.className = "audit-item";
      actors.textContent = Object.entries(audit.byActor)
        .map(([actor, counts]) => `${actor}: ${counts.allowed} allowed / ${counts.denied} denied`)
        .join(" · ");
      auditLogList.appendChild(actors);
    }
    if (view.auditLog.length === 0) {
      const empty = document.createElement("li");
      empty.textContent = "No access events recorded yet in this session.";
      auditLogList.appendChild(empty);
      return;
    }

    if (view.auditEntriesOmitted > 0) {
      const notice = document.createElement("li");
      notice.textContent = `${view.auditEntriesOmitted} older audit events omitted from this preview.`;
      auditLogList.appendChild(notice);
    }
    view.auditLog.forEach((entry) => {
      const li = document.createElement("li");
      li.className = "audit-item";
      li.textContent = `[${entry.outcome}] ${entry.actor.toUpperCase()} — ${entry.action} (${entry.timestamp})`;
      auditLogList.appendChild(li);
    });
  }

  function renderDoctorPanel() {
    const view = store.getDoctorView();
    if (!view.accessAllowed) {
      reviewDrafts.clear();
      followUpDrafts.clear();
    }
    doctorAccessStatus.textContent = view.reason;
    doctorAccessStatus.className = view.accessAllowed ? "status-banner status-allowed" : "status-banner status-denied";

    clearElement(doctorPatientSummary);
    if (view.accessAllowed && view.patientSummary) {
      const fields = [
        ["Name", view.patientSummary.name],
        ["Age", String(view.patientSummary.age)],
        ["Blood Group", view.patientSummary.bloodGroup],
        ["Critical Allergies", view.patientSummary.criticalAllergies.join(", ")],
        ["Medications", view.patientSummary.medications.join(", ")],
        ["Visit Notes", view.patientSummary.visitNotes],
      ];
      fields.forEach(([label, val]) => {
        const p = document.createElement("p");
        const strong = document.createElement("strong");
        strong.textContent = `${label}: `;
        p.appendChild(strong);
        p.appendChild(document.createTextNode(val));
        doctorPatientSummary.appendChild(p);
      });
    } else {
      const p = document.createElement("p");
      p.textContent = "Patient clinical summary is masked until doctor consent is enabled.";
      doctorPatientSummary.appendChild(p);
    }

    if (view.accessAllowed) {
      renderRequestSummary(doctorRequestSummary, view.requests);
    } else {
      doctorRequestSummary.textContent = "Request totals are hidden until doctor consent is enabled.";
    }
    renderQueueBreakdown(document.getElementById("doctor-queue-breakdown"), view.requestSummary);
    clearElement(doctorRequestsList);
    const requests = window.RakshakCarePortalStore.sortRequests(window.RakshakCarePortalStore.filterRequests(view.requests, { workload: doctorRequestWorkload.value, search: doctorRequestSearch.value, status: doctorRequestStatus.value, type: doctorRequestType.value, provider: doctorRequestProvider.value, medicine: doctorRequestMedicine.value }), doctorRequestSort.value);
    if (view.accessAllowed) {
      const counts = window.RakshakCarePortalStore.getQueueCounts(requests);
      doctorRequestSummary.textContent += ` · Showing: ${requests.length}/${view.requests.length} · Filtered pending: ${counts.pending} · Filtered approved: ${counts.approved}`;
      const appointmentCounts = window.RakshakCarePortalStore.getQueueCounts(requests.filter(request => request.type === "appointment"));
      doctorRequestSummary.textContent += ` · Filtered appointments: ${appointmentCounts.total} (${appointmentCounts.pending} pending, ${appointmentCounts.approved} approved)`;
      const refillCounts = window.RakshakCarePortalStore.getQueueCounts(requests.filter(request => request.type === "refill"));
      doctorRequestSummary.textContent += ` · Filtered refills: ${refillCounts.total} (${refillCounts.pending} pending, ${refillCounts.approved} approved)`;
      doctorRequestSummary.textContent += ` · Filtered open: ${counts.pending + counts.approved} · Filtered closed: ${counts.declined + counts.cancelled + counts.completed}`;
      if (doctorRequestProvider.value) {
        const provider = doctorRequestProvider.value === "manual"
          ? null : window.RakshakProviderDirectory.getProvider(doctorRequestProvider.value);
        doctorRequestSummary.textContent += ` · Queue: ${provider ? provider.name : "Manual entries"}`;
        if (provider && provider.type === "pharmacy") {
          const availability = { available: 0, unavailable: 0, notSelected: 0 };
          requests.forEach(request => {
            if (request.type === "refill") availability[request.medicineStatus || "notSelected"] += 1;
          });
          doctorRequestSummary.textContent += ` · Fictional medicine availability: ${availability.available} available, ${availability.unavailable} unavailable, ${availability.notSelected} not selected`;
        }
      }
    }
    if (!requests.length) {
      const empty = document.createElement("li");
      empty.textContent = view.accessAllowed ? "No requests match these filters." : "Requests are hidden until doctor consent is enabled.";
      doctorRequestsList.appendChild(empty);
    }
    requests.forEach((req) => {
      const li = document.createElement("li");
      li.className = "card-item";

      const header = document.createElement("div");
      header.className = "item-header";
      const title = document.createElement("strong");
      title.textContent = `${req.type === "refill" ? "Medicine Refill" : "Appointment"}: ${req.item}`;
      header.appendChild(title);
      header.appendChild(createTag(req.status.toUpperCase(), `badge badge-${req.status}`));

      const detail = document.createElement("p");
      detail.textContent = `Details: ${req.detail}`;

      li.appendChild(header);
      const reference = document.createElement("p");
      reference.className = "clinician-note";
      reference.textContent = `Reference: ${req.id} · Last updated: ${req.updatedAt}`;
      li.appendChild(reference);
      li.appendChild(detail);
      const nextStep = document.createElement("p");
      nextStep.className = "clinician-note";
      nextStep.textContent = window.RakshakCarePortalStore.getRequestNextStep(req);
      li.appendChild(nextStep);
      const timestamp = document.createElement("p");
      timestamp.className = "clinician-note";
      timestamp.textContent = `Submitted: ${req.createdAt}${req.reviewedAt ? ` · Reviewed: ${req.reviewedAt}` : ""}${req.completedAt ? ` · Completed: ${req.completedAt}` : ""}${req.status === "cancelled" ? ` · Cancelled: ${req.updatedAt}` : ""}`;
      li.appendChild(timestamp);
      if (req.medicineName) {
        const medicine = document.createElement("p");
        medicine.textContent = `Fictional catalog: ${req.medicineName} · ${req.medicineStatus} at submission (not approval).`;
        li.appendChild(medicine);
      }
      if (req.providerId) {
        const provider = document.createElement("p");
        const entry = window.RakshakProviderDirectory.getProvider(req.providerId);
        provider.textContent = entry
          ? `Directory provider: ${entry.name} · ${entry.location} · ${entry.type}`
          : "Directory provider unavailable in this preview.";
        li.appendChild(provider);
      }

      if (req.status === "pending") {
        const actions = document.createElement("div");
        actions.className = "action-row";

        const noteLabel = document.createElement("label");
        noteLabel.textContent = "Review note (optional)";
        const noteInput = document.createElement("input");
        noteInput.type = "text";
        noteInput.maxLength = 200;
        noteInput.placeholder = "Enter a short review note";
        noteInput.value = reviewDrafts.get(req.id) || "";
        noteInput.addEventListener("input", () => reviewDrafts.set(req.id, noteInput.value));
        noteLabel.appendChild(noteInput);
        li.appendChild(noteLabel);

        const approveBtn = document.createElement("button");
        approveBtn.type = "button";
        approveBtn.className = "btn-approve";
        approveBtn.textContent = "Approve";
        approveBtn.addEventListener("click", () => {
          if (activeRole !== "doctor") return;
          store.resolveRequest(req.id, "approved", noteInput.value, activeRole);
          reviewDrafts.delete(req.id);
          requestDrafts.delete(req.id);
          renderActiveRole();
        });

        const declineBtn = document.createElement("button");
        declineBtn.type = "button";
        declineBtn.className = "btn-decline";
        declineBtn.textContent = "Decline";
        declineBtn.addEventListener("click", () => {
          if (activeRole !== "doctor") return;
          store.resolveRequest(req.id, "declined", noteInput.value, activeRole);
          reviewDrafts.delete(req.id);
          requestDrafts.delete(req.id);
          renderActiveRole();
        });

        actions.appendChild(approveBtn);
        actions.appendChild(declineBtn);
        li.appendChild(actions);
      } else if (req.clinicianNote) {
        const note = document.createElement("p");
        note.className = "clinician-note";
        note.textContent = `Resolution note: ${req.clinicianNote}`;
        li.appendChild(note);
      }

      if (req.followUpNote) {
        const note = document.createElement("p");
        note.className = "clinician-note";
        note.textContent = `Simulated follow-up: ${req.followUpNote}`;
        li.appendChild(note);
      }

      if (req.status === "approved") {
        const followUpLabel = document.createElement("label");
        followUpLabel.textContent = "Simulated follow-up note (optional)";
        const followUpInput = document.createElement("input");
        followUpInput.type = "text";
        followUpInput.maxLength = 200;
        followUpInput.value = followUpDrafts.get(req.id) || "";
        followUpInput.addEventListener("input", () => followUpDrafts.set(req.id, followUpInput.value));
        followUpLabel.appendChild(followUpInput);
        const complete = document.createElement("button");
        complete.type = "button";
        complete.className = "btn-secondary";
        complete.textContent = "Mark simulation completed";
        complete.addEventListener("click", () => {
          if (activeRole !== "doctor") return;
          store.completeRequest(req.id, followUpInput.value, activeRole);
          followUpDrafts.delete(req.id);
          renderActiveRole();
        });
        li.appendChild(followUpLabel);
        li.appendChild(complete);
      }
      appendRequestHistory(li, req.id, "doctor");
      doctorRequestsList.appendChild(li);
    });
  }

  function renderResponderPanel() {
    const view = store.getResponderView();
    responderAccessStatus.textContent = view.reason;
    responderAccessStatus.className = view.accessAllowed ? "status-banner status-allowed" : "status-banner status-denied";

    clearElement(responderTriageBox);
    if (view.triageEvent) {
      const fields = [
        ["Simulated Pattern", view.triageEvent.pattern],
        ["Automated Dispatch", String(view.triageEvent.automatedDispatch)],
        ["Notice", view.triageEvent.dispatchNote],
        ["Timestamp", view.triageEvent.createdAt],
      ];
      fields.forEach(([label, val]) => {
        const p = document.createElement("p");
        const strong = document.createElement("strong");
        strong.textContent = `${label}: `;
        p.appendChild(strong);
        p.appendChild(document.createTextNode(val));
        responderTriageBox.appendChild(p);
      });
    } else {
      const p = document.createElement("p");
      p.textContent = "No simulated triage event active. Trigger one from Patient POV to preview handoff.";
      responderTriageBox.appendChild(p);
    }

    clearElement(responderEmergencyCard);
    if (view.accessAllowed && view.emergencyCard) {
      const fields = [
        ["Blood Group", view.emergencyCard.bloodGroup],
        ["Critical Allergies", view.emergencyCard.criticalAllergies.join(", ")],
        ["Identity / Medications / Notes / Contact", "MASKED (least-privilege responder scope)"],
      ];
      fields.forEach(([label, val]) => {
        const p = document.createElement("p");
        const strong = document.createElement("strong");
        strong.textContent = `${label}: `;
        p.appendChild(strong);
        p.appendChild(document.createTextNode(val));
        responderEmergencyCard.appendChild(p);
      });
    } else {
      const p = document.createElement("p");
      p.textContent = "Enable 'Responder Emergency Card Access' in Patient POV to preview least-privilege emergency fields.";
      responderEmergencyCard.appendChild(p);
    }
  }

  function renderActiveRole() {
    if (activeRole !== lastAccessedRole) {
      if (activeRole === "doctor" || activeRole === "responder") {
        store.recordAccessAttempt(activeRole);
      }
      lastAccessedRole = activeRole;
    }

    Object.keys(panels).forEach((role) => {
      const isSelected = role === activeRole;
      panels[role].hidden = !isSelected;
      tabButtons[role].setAttribute("aria-selected", String(isSelected));
      tabButtons[role].tabIndex = isSelected ? 0 : -1;
      tabButtons[role].classList.toggle("active", isSelected);
    });

    if (activeRole === "patient") {
      renderPatientPanel();
    } else if (activeRole === "doctor") {
      renderDoctorPanel();
    } else {
      renderResponderPanel();
    }
  }

  const roleOrder = ["patient", "doctor", "responder"];
  roleOrder.forEach((role, index) => {
    tabButtons[role].addEventListener("keydown", event => {
      let next;
      if (event.key === "ArrowRight") next = (index + 1) % roleOrder.length;
      else if (event.key === "ArrowLeft") next = (index + roleOrder.length - 1) % roleOrder.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = roleOrder.length - 1;
      else return;
      event.preventDefault();
      activeRole = roleOrder[next];
      renderActiveRole();
      tabButtons[activeRole].focus();
    });
  });

  tabButtons.patient.addEventListener("click", () => {
    activeRole = "patient";
    renderActiveRole();
  });

  tabButtons.doctor.addEventListener("click", () => {
    activeRole = "doctor";
    renderActiveRole();
  });

  tabButtons.responder.addEventListener("click", () => {
    activeRole = "responder";
    renderActiveRole();
  });

  consentDoctor.addEventListener("change", () => {
    store.setConsent({ doctorAccess: consentDoctor.checked }, activeRole);
    if (!consentDoctor.checked) {
      reviewDrafts.clear();
      followUpDrafts.clear();
    }
    renderPatientPanel();
  });

  consentResponder.addEventListener("change", () => {
    store.setConsent({ responderAccess: consentResponder.checked }, activeRole);
    renderPatientPanel();
  });

  simulateTriageBtn.addEventListener("click", () => {
    store.triggerSimulatedTriage(triagePattern.value, activeRole);
    renderPatientPanel();
  });

  clearTriageBtn.addEventListener("click", () => {
    store.clearSimulatedTriage(activeRole);
    renderPatientPanel();
  });

  requestForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const item = requestItem.value.trim();
    const detail = requestDetail.value.trim();
    if (!item || !detail) {
      return;
    }
    try {
      store.submitRequest({
        type: requestType.value,
        item,
        detail,
        providerId: selectedProviderId,
        medicineId: medicineSelection.value || null,
      }, activeRole);
    } catch (error) {
      providerSelectionStatus.textContent = error.message;
      return;
    }
    selectedProviderId = null;
    resetMedicineSelection();
    clearProviderSelection.disabled = true;
    patientRequestWorkload.value = "";
    patientRequestSearch.value = "";
    patientRequestStatus.value = "";
    patientRequestType.value = "";
    patientRequestProvider.value = "";
    patientRequestMedicine.value = "";
    requestItem.value = "";
    requestDetail.value = "";
    providerSelectionStatus.textContent = "Request submitted. All request types and statuses are now visible below.";
    renderPatientPanel();
  });

  clearProviderSelection.addEventListener("click", () => {
    selectedProviderId = null;
    resetMedicineSelection();
    clearProviderSelection.disabled = true;
    providerSelectionStatus.textContent = "Provider selection cleared. The item remains as a manual entry.";
    requestItem.focus();
  });

  requestItem.addEventListener("input", () => {
    selectedProviderId = null;
    resetMedicineSelection();
    clearProviderSelection.disabled = true;
    providerSelectionStatus.textContent = "Manual request entry.";
  });

  requestType.addEventListener("change", () => {
    selectedProviderId = null;
    resetMedicineSelection();
    clearProviderSelection.disabled = true;
    providerSelectionStatus.textContent = "Request type changed. Check the item before submitting.";
  });

  patientRequestMedicine.addEventListener("change", renderPatientPanel);
  patientRequestSort.addEventListener("change", renderPatientPanel);
  doctorRequestMedicine.addEventListener("change", renderDoctorPanel);
  doctorRequestSort.addEventListener("change", renderDoctorPanel);
  patientRequestWorkload.addEventListener("change", renderPatientPanel);
  patientRequestSearch.addEventListener("input", renderPatientPanel);
  patientRequestStatus.addEventListener("change", renderPatientPanel);
  patientRequestType.addEventListener("change", renderPatientPanel);
  patientRequestProvider.addEventListener("change", renderPatientPanel);
  document.getElementById("patient-clear-filters").addEventListener("click", () => {
    patientRequestWorkload.value = "";
    patientRequestSearch.value = "";
    patientRequestStatus.value = "";
    patientRequestType.value = "";
    patientRequestProvider.value = "";
    patientRequestMedicine.value = "";
    patientRequestSort.value = "newest";
    renderPatientPanel();
  });
  document.getElementById("doctor-clear-filters").addEventListener("click", () => {
    doctorRequestWorkload.value = "";
    doctorRequestSearch.value = "";
    doctorRequestStatus.value = "";
    doctorRequestType.value = "";
    doctorRequestProvider.value = "";
    doctorRequestMedicine.value = "";
    doctorRequestSort.value = "newest";
    renderDoctorPanel();
  });
  doctorRequestWorkload.addEventListener("change", renderDoctorPanel);
  doctorRequestSearch.addEventListener("input", renderDoctorPanel);
  doctorRequestStatus.addEventListener("change", renderDoctorPanel);
  doctorRequestType.addEventListener("change", renderDoctorPanel);
  doctorRequestProvider.addEventListener("change", renderDoctorPanel);
  window.RakshakProviderDirectory.listProviders().forEach((provider) => {
    const option = document.createElement("option");
    option.value = provider.id;
    option.textContent = provider.name;
    doctorRequestProvider.appendChild(option);
    const patientOption = document.createElement("option");
    patientOption.value = provider.id;
    patientOption.textContent = provider.name;
    patientRequestProvider.appendChild(patientOption);
  });
  document.getElementById("provider-clear-filters").addEventListener("click", () => {
    providerLocation.value = "";
    providerType.value = "";
    providerSearch.value = "";
    medicineStatus.value = "";
    renderProviderDirectory();
  });
  medicineStatus.addEventListener("change", renderProviderDirectory);
  providerLocation.addEventListener("change", renderProviderDirectory);
  providerType.addEventListener("change", renderProviderDirectory);
  providerSearch.addEventListener("input", renderProviderDirectory);
  window.RakshakProviderDirectory.listProviderLocations().forEach(location => {
    const option = document.createElement("option");
    option.value = location;
    option.textContent = location;
    providerLocation.appendChild(option);
  });
  renderProviderDirectory();
  renderActiveRole();
}());