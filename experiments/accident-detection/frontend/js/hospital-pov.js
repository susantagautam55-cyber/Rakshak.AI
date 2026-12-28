"use strict";

(function initializeHospitalPreview(root) {
  const required = [
    "RakshakProviderDirectory",
    "RakshakMessageContract",
    "RakshakNotificationPlan",
    "RakshakNotificationQueue",
    "RakshakHospitalVisitQueue",
    "RakshakHospitalSlotCapacity",
    "RakshakHospitalAppointmentWorkflow"
  ];
  if (required.some(key => !root[key])) return;

  const directory = root.RakshakProviderDirectory;
  const visits = root.RakshakHospitalVisitQueue;
  const workflow = root.RakshakHospitalAppointmentWorkflow;
  const hospital = directory.getProvider("demo-hospital-1");
  if (!hospital || hospital.type !== "hospital") return;

  const hospitalId = hospital.id;
  const coordinatorRecipientId = "demo-hospital-coordinator";
  const slotDefinitions = [
    {
      hospitalId,
      service: "outpatient",
      slot: "demo-slot-2026-12-29T09:00+05:45",
      capacity: 2,
      label: "Demo morning · 09:00 NPT"
    },
    {
      hospitalId,
      service: "outpatient",
      slot: "demo-slot-2026-12-29T10:00+05:45",
      capacity: 3,
      label: "Demo late morning · 10:00 NPT"
    }
  ];

  const requests = [
    visits.createVisitRequest({
      id: "demo-visit-001",
      hospitalId,
      service: "outpatient",
      slot: slotDefinitions[0].slot,
      recipientId: "demo-patient-001"
    }),
    visits.createVisitRequest({
      id: "demo-visit-002",
      hospitalId,
      service: "outpatient",
      slot: slotDefinitions[0].slot,
      recipientId: "demo-patient-002"
    }),
    visits.updateVisitRequest(
      visits.createVisitRequest({
        id: "demo-visit-003",
        hospitalId,
        service: "outpatient",
        slot: slotDefinitions[1].slot,
        recipientId: "demo-patient-003"
      }),
      "confirmed"
    )
  ];

  let notificationRecords = [];
  let nextVisitNumber = 4;
  const actionHistory = [];

  const byId = id => document.getElementById(id);
  const create = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = String(value);
    return node;
  };
  const now = () => new Date().toISOString();
  const slotById = slotId => slotDefinitions.find(item => item.slot === slotId);
  const slotLabel = slotId => {
    const definition = slotById(slotId);
    return definition ? definition.label : "Unknown sample slot";
  };
  const consentByRecipient = recipientIds => {
    const consent = { [coordinatorRecipientId]: { in_app: true } };
    recipientIds.forEach(id => {
      if (id) consent[id] = { in_app: true };
    });
    return consent;
  };
  const setStatus = message => {
    const status = byId("hospital-action-status");
    if (status) status.textContent = message;
  };
  const addAction = message => {
    actionHistory.unshift({ message, at: now() });
    if (actionHistory.length > 10) actionHistory.length = 10;
    renderActions();
  };

  function enqueue(notifications) {
    const result = workflow.enqueueAppointmentNotifications(notificationRecords, notifications);
    notificationRecords = result.records;
    return result;
  }

  function renderSummary() {
    const summary = workflow.getHospitalCoordinatorSummary(hospitalId, requests, slotDefinitions);
    const values = {
      pending: summary.counts.requested,
      confirmed: summary.counts.confirmed,
      completed: summary.counts.completed,
      cancelled: summary.counts.cancelled,
      queued: notificationRecords.filter(item => item.deliveryState === "queued").length
    };
    Object.entries(values).forEach(([key, value]) => {
      const node = byId("hospital-count-" + key);
      if (node) node.textContent = String(value);
    });
  }

  function makeActionButton(label, className, callback) {
    const button = create("button", className, label);
    button.type = "button";
    button.addEventListener("click", callback);
    return button;
  }

  function renderRequests() {
    const list = byId("appointment-list");
    if (!list) return;
    list.replaceChildren();

    if (requests.length === 0) {
      list.append(create("p", "empty", "No sample appointment requests."));
      return;
    }

    requests.forEach(request => {
      const item = create("article", "appointment-card");
      const heading = create("div", "appointment-card-heading");
      const reference = create("strong", "", request.id);
      const state = create("span", "appointment-status status-" + request.status, request.status);
      heading.append(reference, state);
      item.append(heading);

      const details = create("p", "appointment-details",
        hospital.name + " · " + request.service + " · " + slotLabel(request.slot));
      const patient = create("p", "appointment-reference",
        "Synthetic patient reference: " + (request.recipientId || "not supplied"));
      item.append(details, patient);

      const controls = create("div", "appointment-actions");
      if (request.status === "requested") {
        const selectionLabel = create("label", "appointment-select");
        const checkbox = create("input");
        checkbox.type = "checkbox";
        checkbox.name = "selected-appointment";
        checkbox.value = request.id;
        checkbox.setAttribute("aria-label", "Select " + request.id + " for coordinator confirmation");
        selectionLabel.append(checkbox, create("span", "", "Select for confirmation"));
        controls.append(selectionLabel);
      }
      if (request.status === "confirmed") {
        controls.append(makeActionButton("Mark completed", "button button-primary", () => completeRequest(request.id)));
      }
      if (request.status === "requested" || request.status === "confirmed") {
        controls.append(makeActionButton("Coordinator cancel", "button button-secondary", () => coordinatorCancel(request.id)));
        controls.append(makeActionButton("Patient cancel (simulation)", "button button-secondary", () => patientCancel(request.id)));
      }
      if (controls.childNodes.length) item.append(controls);
      list.append(item);
    });
  }

  function renderSlots() {
    const body = byId("slot-table-body");
    if (!body) return;
    body.replaceChildren();
    const summary = workflow.getHospitalCoordinatorSummary(hospitalId, requests, slotDefinitions);
    summary.slots.forEach(slot => {
      const row = create("tr");
      [
        slotDefinitions.find(item => item.slot === slot.slot)?.label || slot.slot,
        slot.service,
        slot.capacity,
        slot.occupied,
        slot.pending,
        slot.available,
        slot.requestable
      ].forEach(value => row.append(create("td", "", value)));
      body.append(row);
    });
  }

  function renderNotifications() {
    const list = byId("notification-plan-list");
    if (!list) return;
    list.replaceChildren();
    if (notificationRecords.length === 0) {
      list.append(create("p", "empty", "No notification plans have been queued."));
      return;
    }
    notificationRecords.slice().reverse().forEach(record => {
      const item = create("li", "notification-plan");
      item.append(
        create("strong", "", record.plan.template),
        create("span", "", record.plan.recipientId),
        create("span", "", record.plan.channel),
        create("span", "notification-queued", "Queued · not sent")
      );
      list.append(item);
    });
  }

  function renderActions() {
    const list = byId("hospital-action-list");
    if (!list) return;
    list.replaceChildren();
    if (actionHistory.length === 0) {
      list.append(create("li", "empty", "No actions in this preview session."));
      return;
    }
    actionHistory.forEach(entry => {
      const item = create("li", "action-entry");
      item.append(create("span", "", entry.message), create("time", "", entry.at));
      list.append(item);
    });
  }

  function renderSlotsForm() {
    const select = byId("appointment-slot");
    if (!select) return;
    select.replaceChildren();
    slotDefinitions.forEach(slot => {
      const option = create("option", "", slot.label + " · " + slot.capacity + " places");
      option.value = slot.slot;
      select.append(option);
    });
  }

  function render() {
    renderSummary();
    renderRequests();
    renderSlots();
    renderNotifications();
    renderActions();
  }

  function patientRequest(event) {
    event.preventDefault();
    const patientRef = byId("patient-reference").value.trim();
    const service = byId("appointment-service").value;
    const slot = byId("appointment-slot").value;
    if (!/^demo-patient-[a-z0-9-]{1,24}$/i.test(patientRef)) {
      setStatus("Use a fictional reference such as demo-patient-004. Real contact details are not accepted.");
      return;
    }
    try {
      const id = "demo-visit-" + String(nextVisitNumber++).padStart(3, "0");
      const result = workflow.submitAppointmentRequest({
        id, hospitalId, service, slot, recipientId: patientRef,
        slotDefinitions, requests
      });
      const alert = workflow.planAppointmentRequestAlert(result.request, {
        coordinatorRecipientId,
        createdAt: now(),
        channels: ["in_app"],
        consentByRecipient: consentByRecipient([coordinatorRecipientId])
      });
      const queued = enqueue([alert]);
      requests.splice(0, requests.length, ...result.requests);
      render();
      addAction("Patient request created: " + id + "; coordinator alert plans queued: " + queued.queued + ".");
      byId("patient-reference").value = "";
      setStatus("Request accepted into the sample queue. A coordinator alert is queued in the preview; no message was sent.");
    } catch (error) {
      setStatus(error.message);
    }
  }

  function confirmSelected() {
    const selectedIds = Array.from(document.querySelectorAll('input[name="selected-appointment"]:checked'))
      .map(input => input.value);
    if (selectedIds.length === 0) {
      setStatus("Select at least one pending appointment.");
      return;
    }

    try {
      const grouped = new Map();
      selectedIds.forEach(id => {
        const request = requests.find(item => item.id === id);
        if (!request) throw new Error("Selected appointment was not found.");
        const definition = slotById(request.slot);
        if (!definition) throw new Error("The appointment slot is not available.");
        if (!grouped.has(definition.slot)) grouped.set(definition.slot, { definition, ids: [] });
        grouped.get(definition.slot).ids.push(id);
      });

      let updatedRequests = requests;
      const notifications = [];
      grouped.forEach(group => {
        const recipients = updatedRequests
          .filter(item => group.ids.includes(item.id))
          .map(item => item.recipientId);
        const result = workflow.confirmAppointmentBatch({
          slot: group.definition,
          requests: updatedRequests,
          selectedIds: group.ids,
          createdAt: now(),
          channels: ["in_app"],
          consentByRecipient: consentByRecipient(recipients)
        });
        updatedRequests = result.requests;
        notifications.push(...result.notifications);
      });
      const queued = enqueue(notifications);
      requests.splice(0, requests.length, ...updatedRequests);
      render();
      addAction("Coordinator confirmed " + selectedIds.length + " appointment(s); patient update plans queued: " + queued.queued + ".");
      setStatus("Selected appointments confirmed. Patient updates are queued in this preview only.");
    } catch (error) {
      setStatus(error.message);
    }
  }

  function coordinatorCancel(requestId) {
    try {
      const request = requests.find(item => item.id === requestId);
      const result = workflow.cancelAppointmentRequest({
        hospitalId, requestId, requests,
        createdAt: now(), channels: ["in_app"],
        consentByRecipient: consentByRecipient([request?.recipientId])
      });
      const queued = enqueue([result.notification]);
      requests.splice(0, requests.length, ...result.requests);
      render();
      addAction("Coordinator cancelled " + requestId + "; patient update plans queued: " + queued.queued + ".");
      setStatus("Appointment cancelled. Patient update is queued in this preview only.");
    } catch (error) {
      setStatus(error.message);
    }
  }

  function patientCancel(requestId) {
    try {
      const request = requests.find(item => item.id === requestId);
      const result = workflow.cancelAppointmentByPatient({
        hospitalId, requestId,
        patientRecipientId: request?.recipientId,
        coordinatorRecipientId,
        requests,
        createdAt: now(),
        channels: ["in_app"],
        consentByRecipient: consentByRecipient([coordinatorRecipientId])
      });
      const queued = enqueue([result.notification]);
      requests.splice(0, requests.length, ...result.requests);
      render();
      addAction("Patient cancellation simulated for " + requestId + "; coordinator alert plans queued: " + queued.queued + ".");
      setStatus("Patient cancellation recorded in the preview. Coordinator alert is queued; no message was sent.");
    } catch (error) {
      setStatus(error.message);
    }
  }

  function completeRequest(requestId) {
    try {
      const request = requests.find(item => item.id === requestId);
      const result = workflow.completeAppointmentRequest({
        hospitalId, requestId, requests,
        createdAt: now(), channels: ["in_app"],
        consentByRecipient: consentByRecipient([request?.recipientId])
      });
      const queued = enqueue([result.notification]);
      requests.splice(0, requests.length, ...result.requests);
      render();
      addAction("Coordinator completed " + requestId + "; patient update plans queued: " + queued.queued + ".");
      setStatus("Appointment marked completed in the sample queue. Patient update is queued.");
    } catch (error) {
      setStatus(error.message);
    }
  }

  const form = byId("patient-request-form");
  if (form) form.addEventListener("submit", patientRequest);
  const confirmButton = byId("confirm-selected-appointments");
  if (confirmButton) confirmButton.addEventListener("click", confirmSelected);

  renderSlotsForm();
  render();
  setStatus("Synthetic sample loaded. Every change resets when this page is refreshed.");
}(typeof globalThis === "object" ? globalThis : this));
