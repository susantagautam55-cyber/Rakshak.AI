(function exposeHospitalAppointmentWorkflow(root, factory) {
  const commonJs = typeof module === "object" && module.exports;
  const visits = commonJs ? require("./hospital-visit-queue") : root.RakshakHospitalVisitQueue;
  const capacity = commonJs ? require("./hospital-slot-capacity") : root.RakshakHospitalSlotCapacity;
  const messages = commonJs ? require("./message-contract") : root.RakshakMessageContract;
  const plans = commonJs ? require("./notification-plan") : root.RakshakNotificationPlan;
  const queue = commonJs ? require("./notification-queue") : root.RakshakNotificationQueue;
  const api = factory(visits, capacity, messages, plans, queue);
  if (commonJs) module.exports = api;
  else root.RakshakHospitalAppointmentWorkflow = api;
}(typeof globalThis === "object" ? globalThis : this, (visits, capacity, messages, plans, queue) => {
"use strict";

const { createVisitRequest, updateVisitRequest, summarizeHospitalVisits, listPendingHospitalVisits } = visits;
const { getSlotCapacity, confirmSlotRequests } = capacity;
const { createMessage } = messages;
const { CHANNELS, selectNotificationPlans } = plans;
const { queueNotification } = queue;

function requireText(value, label) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(label + " required");
}

function getRecipientConsent(consentByRecipient, recipientId) {
  if (!consentByRecipient || typeof consentByRecipient !== "object" || Array.isArray(consentByRecipient)) {
    throw new TypeError("Recipient consent map required");
  }
  if (!Object.prototype.hasOwnProperty.call(consentByRecipient, recipientId)) {
    throw new Error("Recipient consent not supplied");
  }
  const source = consentByRecipient[recipientId];
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new TypeError("Recipient channel consent required");
  }
  const consent = {};
  for (const channel of CHANNELS) {
    if (Object.prototype.hasOwnProperty.call(source, channel)) consent[channel] = source[channel];
  }
  return consent;
}

function createAppointmentUpdate(request, status, createdAt, channels, consentByRecipient) {
  requireText(request.recipientId, "Synthetic recipient ID");
  const messageTypes = {
    confirmed: "appointment.confirmed",
    completed: "appointment.completed",
    cancelled: "appointment.cancelled"
  };
  if (!messageTypes[status]) throw new Error("Unsupported appointment notification status");
  const message = createMessage({
    id: "appointment-" + request.hospitalId + "-" + request.id + "-" + status,
    type: messageTypes[status],
    recipientId: request.recipientId,
    createdAt
  });
  return {
    message,
    plans: selectNotificationPlans(
      message,
      channels,
      getRecipientConsent(consentByRecipient, request.recipientId)
    )
  };
}

function submitAppointmentRequest({ id, hospitalId, service, slot, recipientId, slotDefinitions, requests }) {
  requireText(id, "Visit ID");
  requireText(hospitalId, "Hospital ID");
  requireText(service, "Hospital service");
  requireText(slot, "Appointment slot");
  requireText(recipientId, "Synthetic recipient ID");
  if (!Array.isArray(slotDefinitions) || !Array.isArray(requests)) {
    throw new TypeError("Slot definitions and requests required");
  }
  const matchingSlots = slotDefinitions.filter(definition =>
    definition && definition.hospitalId === hospitalId &&
    definition.service === service && definition.slot === slot
  );
  if (matchingSlots.length !== 1) throw new Error("Offered slot not found or ambiguous");
  const definition = matchingSlots[0];
  const capacity = getSlotCapacity(definition, requests);
  if (capacity.requestable < 1) throw new Error("No request capacity remains for this slot");
  const visit = createVisitRequest({ id, hospitalId, service, slot, recipientId });
  const updatedRequests = [...requests, visit];
  return {
    request: { ...visit },
    requests: updatedRequests,
    capacity: getSlotCapacity(definition, updatedRequests),
    isSimulated: true
  };
}

function planAppointmentRequestAlert(request, { coordinatorRecipientId, createdAt, channels, consentByRecipient }) {
  if (!request || request.isSimulated !== true || request.status !== "requested") {
    throw new TypeError("Pending simulated appointment request required");
  }
  requireText(coordinatorRecipientId, "Synthetic coordinator recipient ID");
  const message = createMessage({
    id: "appointment-" + request.hospitalId + "-" + request.id + "-requested",
    type: "appointment.requested",
    recipientId: coordinatorRecipientId,
    createdAt
  });
  return {
    message,
    plans: selectNotificationPlans(
      message,
      channels,
      getRecipientConsent(consentByRecipient, coordinatorRecipientId)
    )
  };
}

function confirmAppointmentBatch({ slot, requests, selectedIds, createdAt, channels, consentByRecipient }) {
  if (!Array.isArray(requests) || !Array.isArray(selectedIds) || selectedIds.length === 0) {
    throw new TypeError("Requests and selected visit IDs required");
  }
  const selected = new Set(selectedIds);
  const targets = requests.filter(request =>
    request && request.hospitalId === slot.hospitalId && selected.has(request.id) &&
    request.service === slot.service && request.slot === slot.slot
  );
  if (targets.length !== selectedIds.length) throw new Error("Selected visits do not match the slot");
  const notifications = targets.map(request =>
    createAppointmentUpdate(request, "confirmed", createdAt, channels, consentByRecipient)
  );
  const updatedRequests = confirmSlotRequests(slot, requests, selectedIds);
  return {
    requests: updatedRequests,
    notifications,
    action: {
      type: "appointment.batch_confirmed",
      actorRole: "coordinator",
      visitIds: [...selectedIds],
      createdAt,
      isSimulated: true
    },
    isSimulated: true
  };
}

function completeAppointmentRequest({ hospitalId, requestId, requests, createdAt, channels, consentByRecipient }) {
  requireText(hospitalId, "Hospital ID");
  requireText(requestId, "Visit ID");
  if (!Array.isArray(requests)) throw new TypeError("Requests required");
  const matches = requests.filter(request => request && request.hospitalId === hospitalId && request.id === requestId);
  if (matches.length !== 1) throw new Error("Visit not found or ID is ambiguous");
  const original = matches[0];
  const updated = updateVisitRequest(original, "completed");
  const notification = createAppointmentUpdate(original, "completed", createdAt, channels, consentByRecipient);
  return {
    requests: requests.map(request => request === original ? updated : { ...request }),
    notification,
    action: {
      type: "appointment.completed",
      actorRole: "coordinator",
      visitId: requestId,
      createdAt,
      isSimulated: true
    },
    isSimulated: true
  };
}

function completeAppointmentRequest({ hospitalId, requestId, requests, createdAt, channels, consentByRecipient }) {
  requireText(hospitalId, "Hospital ID");
  requireText(requestId, "Visit ID");
  if (!Array.isArray(requests)) throw new TypeError("Requests required");
  const matches = requests.filter(request => request && request.hospitalId === hospitalId && request.id === requestId);
  if (matches.length !== 1) throw new Error("Visit not found or ID is ambiguous");
  const original = matches[0];
  const updated = updateVisitRequest(original, "completed");
  const notification = createAppointmentUpdate(original, "completed", createdAt, channels, consentByRecipient);
  return {
    requests: requests.map(request => request === original ? updated : { ...request }),
    notification,
    action: {
      type: "appointment.completed",
      actorRole: "coordinator",
      visitId: requestId,
      createdAt,
      isSimulated: true
    },
    isSimulated: true
  };
}

function cancelAppointmentRequest({ hospitalId, requestId, requests, createdAt, channels, consentByRecipient }) {
  requireText(hospitalId, "Hospital ID");
  requireText(requestId, "Visit ID");
  if (!Array.isArray(requests)) throw new TypeError("Requests required");
  const matches = requests.filter(request => request && request.hospitalId === hospitalId && request.id === requestId);
  if (matches.length !== 1) throw new Error("Visit not found or ID is ambiguous");
  const original = matches[0];
  const updated = updateVisitRequest(original, "cancelled");
  const notification = createAppointmentUpdate(original, "cancelled", createdAt, channels, consentByRecipient);
  return {
    requests: requests.map(request => request === original ? updated : { ...request }),
    notification,
    action: {
      type: "appointment.cancelled",
      actorRole: "coordinator",
      visitId: requestId,
      createdAt,
      isSimulated: true
    },
    isSimulated: true
  };
}

function cancelAppointmentByPatient({
  hospitalId, requestId, patientRecipientId, coordinatorRecipientId,
  requests, createdAt, channels, consentByRecipient
}) {
  requireText(hospitalId, "Hospital ID");
  requireText(requestId, "Visit ID");
  requireText(patientRecipientId, "Synthetic patient recipient ID");
  requireText(coordinatorRecipientId, "Synthetic coordinator recipient ID");
  if (!Array.isArray(requests)) throw new TypeError("Requests required");
  const matches = requests.filter(request => request && request.hospitalId === hospitalId && request.id === requestId);
  if (matches.length !== 1) throw new Error("Visit not found or ID is ambiguous");
  const original = matches[0];
  if (original.recipientId !== patientRecipientId) throw new Error("Patient does not own this appointment");
  const updated = updateVisitRequest(original, "cancelled");
  const message = createMessage({
    id: "appointment-" + hospitalId + "-" + requestId + "-patient-cancelled",
    type: "appointment.cancelled_by_patient",
    recipientId: coordinatorRecipientId,
    createdAt
  });
  const notification = {
    message,
    plans: selectNotificationPlans(
      message,
      channels,
      getRecipientConsent(consentByRecipient, coordinatorRecipientId)
    )
  };
  return {
    requests: requests.map(request => request === original ? updated : { ...request }),
    notification,
    action: {
      type: "appointment.patient_cancelled",
      actorRole: "patient",
      visitId: requestId,
      createdAt,
      isSimulated: true
    },
    isSimulated: true
  };
}

function enqueueAppointmentNotifications(records, notifications) {
  if (!Array.isArray(records) || !Array.isArray(notifications)) {
    throw new TypeError("Notification records and updates required");
  }
  let nextRecords = records;
  let queued = 0;
  let duplicates = 0;
  for (const notification of notifications) {
    if (!notification || !Array.isArray(notification.plans)) throw new TypeError("Appointment notification required");
    for (const plan of notification.plans) {
      const result = queueNotification(nextRecords, plan);
      nextRecords = result.records;
      if (result.duplicate) duplicates++;
      else queued++;
    }
  }
  return { records: nextRecords, queued, duplicates, isSimulated: true };
}

function getHospitalCoordinatorSummary(hospitalId, requests, slotDefinitions = []) {
  const summary = summarizeHospitalVisits(hospitalId, requests);
  if (!Array.isArray(slotDefinitions)) throw new TypeError("Slot definitions required");
  const byService = {};
  for (const request of requests.filter(item => item.hospitalId === hospitalId)) {
    byService[request.service] = (byService[request.service] || 0) + 1;
  }
  const seenSlots = new Set();
  const slots = slotDefinitions.map(slot => {
    if (!slot || slot.hospitalId !== hospitalId) throw new Error("Slot belongs to another hospital");
    const key = JSON.stringify([slot.hospitalId, slot.service, slot.slot]);
    if (seenSlots.has(key)) throw new Error("Duplicate slot definition");
    seenSlots.add(key);
    return getSlotCapacity(slot, requests);
  });
  return {
    hospitalId,
    total: summary.total,
    counts: summary.counts,
    byService,
    pendingRequests: listPendingHospitalVisits(hospitalId, requests),
    slots,
    isSimulated: true
  };
}

return {
  submitAppointmentRequest,
  planAppointmentRequestAlert,
  confirmAppointmentBatch,
  completeAppointmentRequest,
  cancelAppointmentRequest,
  cancelAppointmentByPatient,
  enqueueAppointmentNotifications,
  getHospitalCoordinatorSummary
};
}));
