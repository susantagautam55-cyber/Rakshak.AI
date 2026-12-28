"use strict";

(function initializeHospitalWorkspace(root) {
  const required = [
    "RakshakProviderDirectory",
    "RakshakHospitalAppointmentWorkflow",
    "RakshakHospitalAppointmentSession"
  ];
  if (required.some(key => !root[key])) return;

  const directory = root.RakshakProviderDirectory;
  const appointmentSession = root.RakshakHospitalAppointmentSession.createSession();
  const hospital = directory.getProvider(appointmentSession.HOSPITAL_ID);
  if (!hospital || hospital.type !== "hospital") return;

  const hospitalId = hospital.id;
  const coordinatorRecipientId = appointmentSession.COORDINATOR_ID;
  const slotDefinitions = appointmentSession.getSlotDefinitions();
  let snapshot = appointmentSession.getSnapshot();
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
    return definition ? definition.label : "Appointment time unavailable";
  };
  const recipientLabel = recipientId => recipientId === coordinatorRecipientId
    ? "Hospital coordination desk" : "Patient reference " + recipientId;
  const setStatus = message => {
    const status = byId("hospital-action-status");
    if (status) status.textContent = message;
  };
  const refreshSnapshot = () => {
    snapshot = appointmentSession.getSnapshot();
    return snapshot;
  };
  const addAction = message => {
    actionHistory.unshift({ message, at: now() });
    if (actionHistory.length > 10) actionHistory.length = 10;
    renderActions();
  };

  function renderSummary() {
    const summary = appointmentSession.getCoordinatorSummary();
    const values = {
      pending: summary.counts.requested,
      confirmed: summary.counts.confirmed,
      completed: summary.counts.completed,
      cancelled: summary.counts.cancelled,
      queued: snapshot.notificationRecords.filter(item => item.deliveryState === "queued").length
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
    if (snapshot.requests.length === 0) {
      list.append(create("p", "empty", "No appointment requests have been received."));
      return;
    }
    snapshot.requests.forEach(request => {
      const item = create("article", "appointment-card");
      const heading = create("div", "appointment-card-heading");
      heading.append(
        create("strong", "", request.id),
        create("span", "appointment-status status-" + request.status, request.status)
      );
      item.append(heading);
      item.append(
        create("p", "appointment-details", hospital.name + ", " + request.service + ", " + slotLabel(request.slot)),
        create("p", "appointment-reference", "Patient reference: " + request.recipientId)
      );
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
        controls.append(makeActionButton("Cancel appointment", "button button-secondary", () => coordinatorCancel(request.id)));
      }
      if (controls.childNodes.length) item.append(controls);
      list.append(item);
    });
  }

  function renderSlots() {
    const body = byId("slot-table-body");
    if (!body) return;
    body.replaceChildren();
    const summary = appointmentSession.getCoordinatorSummary();
    summary.slots.forEach(slot => {
      const row = create("tr");
      [
        slotDefinitions.find(item => item.slot === slot.slot)?.label || slot.slot,
        slot.service, slot.capacity, slot.occupied, slot.pending, slot.available, slot.requestable
      ].forEach(value => row.append(create("td", "", value)));
      body.append(row);
    });
  }

  function renderNotifications() {
    const list = byId("notification-plan-list");
    if (!list) return;
    list.replaceChildren();
    if (snapshot.notificationRecords.length === 0) {
      list.append(create("li", "empty", "No notifications are waiting in the queue."));
      return;
    }
    snapshot.notificationRecords.slice().reverse().forEach(record => {
      const item = create("li", "notification-plan");
      item.append(
        create("strong", "", record.plan.template.replaceAll(".", " ")),
        create("span", "", recipientLabel(record.plan.recipientId)),
        create("span", "", record.plan.channel.replaceAll("_", " ")),
        create("span", "notification-queued", record.deliveryState === "queued" ? "Queued, not sent" : record.deliveryState)
      );
      list.append(item);
    });
  }

  function renderActions() {
    const list = byId("hospital-action-list");
    if (!list) return;
    list.replaceChildren();
    if (actionHistory.length === 0) {
      list.append(create("li", "empty", "No activity has been recorded in this session."));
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
      const option = create("option", "", slot.label + ", " + slot.capacity + " places");
      option.value = slot.slot;
      select.append(option);
    });
  }

  function render() {
    refreshSnapshot();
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
    if (!/^PAT-[A-Z0-9-]{3,8}$/i.test(patientRef)) {
      setStatus("Enter a sample patient reference such as PAT-004. Do not enter a phone number or personal details.");
      return;
    }
    try {
      const result = appointmentSession.submitAppointmentRequest({
        hospitalId, service, slot, recipientId: patientRef
      });
      render();
      addAction("Appointment " + result.request.id + " was added. Coordinator notifications queued: " + result.queued + ".");
      byId("patient-reference").value = "";
      setStatus(result.persisted
        ? "The request has been added to the shared appointment queue. The coordinator notification is queued but has not been sent."
        : "The request is only in this page's memory. It was not shared with the patient portal and will be lost when this page is reloaded. No notification was sent.");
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
      const result = appointmentSession.confirmAppointments(selectedIds);
      render();
      addAction("Coordinator confirmed " + selectedIds.length + " appointment(s). Patient notifications queued: " + result.queued + ".");
      setStatus(result.persisted
        ? "The selected appointments have been confirmed. Patient notifications are queued but have not been sent."
        : "The changes are only in this page's memory and were not shared with the patient portal. No notifications were sent.");
    } catch (error) {
      setStatus(error.message);
    }
  }

  function coordinatorCancel(requestId) {
    try {
      const result = appointmentSession.cancelAppointmentByCoordinator(requestId);
      render();
      addAction("Coordinator cancelled appointment " + requestId + ". Patient notifications queued: " + result.queued + ".");
      setStatus(result.persisted
        ? "The appointment has been cancelled. A patient notification is queued but has not been sent."
        : "The cancellation is only in this page's memory and was not shared with the patient portal. No notification was sent.");
    } catch (error) {
      setStatus(error.message);
    }
  }

  function completeRequest(requestId) {
    try {
      const result = appointmentSession.completeAppointment(requestId);
      render();
      addAction("Coordinator completed appointment " + requestId + ". Patient notifications queued: " + result.queued + ".");
      setStatus(result.persisted
        ? "The appointment has been marked as completed. A patient notification is queued but has not been sent."
        : "The change is only in this page's memory and was not shared with the patient portal. No notification was sent.");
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
  setStatus(appointmentSession.isSharedSessionAvailable()
    ? "The appointment desk is ready. Changes are shared with the patient portal in this browser tab."
    : "The appointment desk is ready, but browser storage is unavailable. Changes will stay on this page only.");
}(typeof globalThis === "object" ? globalThis : this));