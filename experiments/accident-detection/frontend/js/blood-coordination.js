"use strict";

const api = globalThis.RakshakBloodPreview;
const element = id => document.getElementById(id);
const primary = "demo-primary";
const backup = "demo-backup";
let request = null;
let requests = [];
let clock = Date.parse("2026-01-01T09:00:00Z");
let sequence = 0;
let receiptSequence = 0;
let notifications = [];
const queue = globalThis.RakshakNotificationQueue;
const planner = globalThis.RakshakNotificationPlan;
const timestamp = () => new Date(clock).toISOString();

function dutyRoster() {
  const rosterApi = globalThis.RakshakStaffRoster;
  const roster = rosterApi.createStaffRoster("demo-red-cross", [
    { id: primary, role: "coordinator", availability: element("primaryDuty").checked ? "on_duty" : "unavailable" },
    { id: backup, role: "coordinator", availability: element("backupDuty").checked ? "on_duty" : "unavailable" }
  ]);
  return rosterApi.listDutyCoordinators(roster).map(person => ({ ...person, availability: "on_duty" }))
    .concat(roster.members.filter(person => person.availability === "unavailable"));
}

function rosterReady() {
  return dutyRoster().every(person => person.availability === "on_duty");
}

function queueAlert(message) {
  const plan = planner.planNotification(message, "in_app", { in_app: true });
  notifications = queue.queueNotification(notifications, plan).records;
}

function notificationKey(message) {
  return JSON.stringify([message.id, message.recipientId, "in_app"]);
}

function cancelAlert(message) {
  if (message && ["queued", "sent", "failed"].includes(message.deliveryState)) {
    notifications = queue.cancelQueuedNotification(notifications, notificationKey(message));
  }
}

function recordReceipt(message, state) {
  const receipt = { id: "sample-receipt-" + (++receiptSequence), state, at: timestamp(), attempt: message.attempts };
  notifications = queue.recordProviderReceipt(notifications, notificationKey(message), receipt).records;
}

function patientEventLabel(event) {
  if (event === "Request submitted") return "Your request was submitted.";
  if (event.startsWith("Acknowledged by ")) return "A coordinator acknowledged your request.";
  if (event.startsWith("Coordination started by ")) return "The blood service is coordinating your request.";
  if (event === "Marked ready for collection") return "The blood service has marked your request ready for collection.";
  if (event === "Request closed") return "The coordination process was closed.";
  if (event === "Request cancelled") return "Your request was cancelled.";
  return null;
}

function patientStatusText(status) {
  const messages = {
    submitted: "Submitted — waiting for a blood-service coordinator to acknowledge your request.",
    acknowledged: "Acknowledged — a coordinator has accepted the request for follow-up.",
    coordinating: "Coordination underway — the blood service is working on your request.",
    ready_for_collection: "Ready for collection — follow the instructions provided by the blood service.",
    closed: "Coordination closed — this does not confirm that a transfusion occurred.",
    cancelled: "Cancelled — this request is no longer active."
  };
  return messages[status] || "Request status: " + status.replaceAll("_", " ");
}

function render() {
  const role = element("role").value;
  const isPatient = role === "patient";
  if (request) requests = api.upsertBloodRequest(requests, request);
  if (isPatient && !request && requests.length) {
    request = [...requests].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id))[0];
  }
  const filter = element("queueFilter").value;
  const entries = api.listBloodQueue(requests, timestamp(), filter === "all")
    .filter(entry => filter !== "attention" || entry.attention !== "none");
  if (!isPatient && request && !entries.some(entry => entry.id === request.id)) request = null;
  const status = request ? request.status : "No request";
  const recipient = role === "primary" ? primary : backup;
  const message = request ? (role === "primary" ? request.message : request.backupMessage) : null;
  const picker = element("requestPicker");
  picker.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = entries.length ? "Select a request" : "No requests in this view";
  picker.appendChild(placeholder);
  for (const entry of entries) {
    const option = document.createElement("option");
    option.value = entry.id;
    const source = entry.sourceFacility ? entry.sourceFacility.name : "Unknown facility";
    option.textContent = source + " · " + entry.id + " · " + entry.status + " · " + entry.attention.replaceAll("_", " ");
    picker.appendChild(option);
  }
  picker.value = request ? request.id : "";
  const patientPicker = element("patientRequestPicker");
  patientPicker.replaceChildren();
  const patientPlaceholder = document.createElement("option");
  patientPlaceholder.value = "";
  patientPlaceholder.textContent = requests.length ? "Select one of your requests" : "No requests submitted yet";
  patientPicker.appendChild(patientPlaceholder);
  const patientRequests = [...requests].sort((a, b) =>
    Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id)
  );
  for (const patientRequest of patientRequests) {
    const option = document.createElement("option");
    option.value = patientRequest.id;
    option.textContent = patientRequest.id + " · " + patientRequest.status.replaceAll("_", " ");
    patientPicker.appendChild(option);
  }
  patientPicker.value = isPatient && request ? request.id : "";
  const staffRoster = globalThis.RakshakStaffRoster.createStaffRoster("demo-red-cross", dutyRoster().map(person => ({ ...person, role: "coordinator" })));
  const staffLoad = globalThis.RakshakStaffRoster.summarizeStaffWorkload(staffRoster, requests);
  element("staffWorkload").textContent = staffLoad.members.map(person => person.id + ": " + person.assigned + " owned, " + person.awaitingAcknowledgment + " awaiting acknowledgment (" + person.availability.replaceAll("_", " ") + ")").join(" · ") + " · Unassigned: " + staffLoad.unassigned;
  const workload = api.summarizeBloodQueue(requests, timestamp());
  element("workload").textContent = "Total: " + workload.total + " · Active: " + workload.active + " · Attention needed: " + workload.attention + " · Awaiting acknowledgment: " + workload.submitted + " · Coordinating: " + workload.coordinating + " · Ready for collection: " + workload.ready_for_collection + " · Closed: " + workload.closed + " · Cancelled: " + workload.cancelled;
  const overview = api.summarizeBloodRequest(request, timestamp());
  element("overview").textContent = "Request: " + overview.status + " · Owner: " + (overview.ownerId || "Unassigned") + " · Attention: " + overview.attention.replaceAll("_", " ");
  element("requestSource").textContent = request
    ? "Requesting hospital: " + request.sourceFacility.name + " · Receiving blood service: " + request.receivingOrganization.name
    : "Select a request to see the requesting hospital and receiving blood service.";
  element("patientRequestSource").textContent = request
    ? "Reference: " + request.id + " · Hospital: " + request.sourceFacility.name + " · Blood service: " + request.receivingOrganization.name
    : "No request has been submitted in this sample session.";
  const summary = queue.getDeliverySummary(notifications);
  element("queueStatus").textContent = "Sample notification queue: " + Object.entries(summary).map(([state, count]) => state + ": " + count).join(" · ");
  element("rosterStatus").textContent = rosterReady() ? "Two coordinators available for new requests." : "Insufficient on-duty staff. Use the existing manual process.";
  element("patient").hidden = !isPatient;
  element("dutyRoster").hidden = isPatient;
  element("organizationOverview").hidden = isPatient;
  element("staff").hidden = isPatient;
  element("coordinatorTools").hidden = isPatient;
  element("submit").disabled = !rosterReady();
  element("cancel").disabled = !request || ["closed", "cancelled"].includes(status);
  element("patientStatus").textContent = request ? patientStatusText(status) : "No request submitted yet.";
  element("staffStatus").textContent = message ? status.replaceAll("_", " ") + " · Alert: " + message.deliveryState + " · Response: " + message.responseState : "No alert assigned to this role.";
  const onDuty = dutyRoster().some(person => person.id === recipient && person.availability === "on_duty");
  element("ack").disabled = !onDuty || !message || message.deliveryState !== "delivered" || status !== "submitted";
  const owner = request && request.ownerId === recipient;
  element("fallback").disabled = !request || status !== "submitted" || !!request.fallbackReason;
  const other = recipient === primary ? backup : primary;
  const otherOnDuty = dutyRoster().some(person => person.id === other && person.availability === "on_duty");
  const pending = request && request.pendingHandover;
  element("handover").disabled = !owner || !onDuty || !otherOnDuty || !!pending || !["acknowledged", "coordinating", "ready_for_collection"].includes(status);
  const expired = !!pending && clock >= Date.parse(pending.expiresAt);
  element("acceptHandover").disabled = !pending || expired || pending.toId !== recipient || !onDuty;
  element("expireHandover").disabled = !expired;
  element("cancelHandover").disabled = !pending || !owner;
  element("handoverStatus").textContent = pending ? "Pending: " + pending.fromId + " → " + pending.toId + " · Expires " + pending.expiresAt : "No pending handover.";
  element("startCoordination").disabled = !owner || !onDuty || !!pending || status !== "acknowledged";
  element("ready").disabled = !owner || !onDuty || !!pending || status !== "coordinating";
  element("close").disabled = !owner || !onDuty || !!pending || status !== "ready_for_collection";
  element("advance").disabled = !request || ["closed", "cancelled"].includes(status);
  element("escalate").disabled = !request || status !== "submitted" || !!request.backupMessage || clock - Date.parse(request.createdAt) < 240000;
  const unattendedDue = !!request && status === "submitted" && !!request.backupMessage && !request.unattendedAt && clock - Date.parse(request.backupMessage.createdAt) >= 240000;
  element("unattended").disabled = !unattendedDue;
  element("attentionStatus").textContent = request && request.unattendedAt && status === "submitted" ? "Manual review required: no coordinator has acknowledged." : unattendedDue ? "Backup response overdue. Flag for manual review." : "No unattended flag due.";
  const fallbackOpen = !!request && status === "submitted" && !!request.fallbackReason && !request.fallbackOutcome;
  element("contacted").disabled = !fallbackOpen;
  element("unreachable").disabled = !fallbackOpen;
  if (request && status === "submitted" && request.fallbackOutcome) element("attentionStatus").textContent += " · Manual contact: " + request.fallbackOutcome + ". Acknowledgment still required.";
  const active = request && request.status === "submitted" ? (request.backupMessage || request.message) : null;
  element("fail").disabled = !active || !["queued", "sent"].includes(active.deliveryState);
  element("retry").disabled = !active || active.deliveryState !== "failed" || active.attempts >= 3;
  element("deliver").disabled = !active || !["queued", "sent"].includes(active.deliveryState);
  element("history").replaceChildren();
  element("patientHistory").replaceChildren();
  for (const event of request ? request.history : []) {
    const item = document.createElement("li");
    item.textContent = event;
    element("history").appendChild(item);
    const patientLabel = patientEventLabel(event);
    if (patientLabel) {
      const patientItem = document.createElement("li");
      patientItem.textContent = patientLabel;
      element("patientHistory").appendChild(patientItem);
    }
  }
  element("messageStatus").textContent = "Sample time: " + timestamp() + (request ? " · Primary: " + request.message.deliveryState + " / " + request.message.responseState + (request.backupMessage ? " · Backup: " + request.backupMessage.deliveryState + " / " + request.backupMessage.responseState : "") : "");
}

element("requestPicker").addEventListener("change", () => {
  if (request) requests = api.upsertBloodRequest(requests, request);
  request = requests.find(item => item.id === element("requestPicker").value) || null;
  render();
});
element("patientRequestPicker").addEventListener("change", () => {
  if (request) requests = api.upsertBloodRequest(requests, request);
  request = requests.find(item => item.id === element("patientRequestPicker").value) || null;
  render();
});
element("role").addEventListener("change", render);
element("queueFilter").addEventListener("change", render);
element("primaryDuty").addEventListener("change", render);
element("backupDuty").addEventListener("change", render);
element("submit").addEventListener("click", () => {
  const assignment = api.selectDutyCoordinators(dutyRoster());
  const sourceFacility = element("sourceFacility");
  const receivingOrganization = element("receivingOrganization");
  request = api.createBloodRequest({
    id: "sample-" + (++sequence),
    ...assignment,
    createdAt: timestamp(),
    sourceFacilityId: sourceFacility.value,
    sourceFacilityName: sourceFacility.selectedOptions[0].textContent,
    receivingOrganizationId: receivingOrganization.value,
    receivingOrganizationName: receivingOrganization.selectedOptions[0].textContent
  });
  queueAlert(request.message);
  element("queueFilter").value = "all";
  render();
});
element("cancel").addEventListener("click", () => {
  cancelAlert(request.message);
  cancelAlert(request.backupMessage);
  request = api.cancelBloodRequest(request);
  render();
});
element("ack").addEventListener("click", () => {
  const recipient = element("role").value === "primary" ? primary : backup;
  request = api.acknowledgeBloodRequest(request, recipient, dutyRoster());
  cancelAlert(recipient === primary ? request.backupMessage : request.message);
  render();
});
element("acceptHandover").addEventListener("click", () => {
  const recipient = element("role").value === "primary" ? primary : backup;
  request = api.acceptBloodHandover(request, recipient, dutyRoster(), timestamp());
  render();
});
element("expireHandover").addEventListener("click", () => {
  request = api.expireBloodHandover(request, timestamp());
  render();
});
element("cancelHandover").addEventListener("click", () => {
  const recipient = element("role").value === "primary" ? primary : backup;
  request = api.cancelBloodHandover(request, recipient);
  render();
});
element("handover").addEventListener("click", () => {
  const from = element("role").value === "primary" ? primary : backup;
  const to = from === primary ? backup : primary;
  request = api.handoverBloodRequest(request, from, to, dutyRoster(), "Simulated shift change", timestamp());
  render();
});
element("startCoordination").addEventListener("click", () => {
  request = api.beginBloodCoordination(request, element("role").value === "primary" ? primary : backup);
  render();
});
element("ready").addEventListener("click", () => {
  request = api.markReadyForCollection(request, element("role").value === "primary" ? primary : backup);
  render();
});
element("close").addEventListener("click", () => { request = api.closeBloodRequest(request, element("role").value === "primary" ? primary : backup); render(); });
element("advance").addEventListener("click", () => { clock += 240000; render(); });
element("escalate").addEventListener("click", () => {
  request = api.escalateBloodRequest(request, timestamp());
  queueAlert(request.backupMessage);
  render();
});
function activeRecipient() {
  return request.backupMessage ? backup : primary;
}

element("unattended").addEventListener("click", () => {
  request = api.markUnattendedBloodRequest(request, timestamp());
  render();
});

element("contacted").addEventListener("click", () => {
  request = api.recordFallbackOutcome(request, "contacted", "Sample manual contact with partner.");
  render();
});
element("unreachable").addEventListener("click", () => {
  request = api.recordFallbackOutcome(request, "unreachable", "Sample partner contact unsuccessful; follow local procedure.");
  render();
});
element("fallback").addEventListener("click", () => {
  request = api.recordManualFallback(request, "Staff must contact the hospital or blood service through the existing manual process.");
  render();
});
element("fail").addEventListener("click", () => {
  recordReceipt(request.backupMessage || request.message, "failed");
  request = api.recordBloodDelivery(request, activeRecipient(), "failed");
  render();
});
element("retry").addEventListener("click", () => {
  notifications = queue.queueRetry(notifications, notificationKey(request.backupMessage || request.message));
  request = api.retryBloodDelivery(request, activeRecipient());
  render();
});
element("deliver").addEventListener("click", () => {
  const recipient = activeRecipient();
  const message = request.backupMessage || request.message;
  if (message.deliveryState === "queued") {
    recordReceipt(message, "sent");
    request = api.recordBloodDelivery(request, recipient, "sent");
  }
  recordReceipt(request.backupMessage || request.message, "delivered");
  request = api.recordBloodDelivery(request, recipient, "delivered");
  render();
});
element("reset").addEventListener("click", () => {
  request = null;
  requests = [];
  notifications = [];
  receiptSequence = 0;
  clock = Date.parse("2026-01-01T09:00:00Z");
  element("role").value = "patient";
  element("queueFilter").value = "all";
  element("sourceFacility").value = "sample-facility-kushma";
  element("receivingOrganization").value = "sample-blood-service-kushma";
  element("primaryDuty").checked = true;
  element("backupDuty").checked = true;
  render();
});
render();
