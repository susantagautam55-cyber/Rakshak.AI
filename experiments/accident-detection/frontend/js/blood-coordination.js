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
  return dutyRoster().filter(person => person.role === "coordinator" && person.availability === "on_duty").length >= 2;
}

function selectedAlert() {
  return api.selectRequestMessage(request, element("role").value);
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
  const receipt = { id: "demo-receipt-" + (++receiptSequence), state, at: timestamp(), attempt: message.attempts };
  notifications = queue.recordProviderReceipt(notifications, notificationKey(message), receipt).records;
}

function render() {
  const role = element("role").value;
  const isPatient = role === "patient";
  if (request) requests = api.upsertBloodRequest(requests, request);
  const filter = element("queueFilter").value;
  const entries = api.listBloodQueue(requests, timestamp(), filter === "all")
    .filter(entry => filter !== "attention" || entry.attention !== "none");
  if (request && !entries.some(entry => entry.id === request.id)) request = null;
  const status = request ? request.status : "No request";
  const selected = selectedAlert();
  const recipient = selected.recipientId;
  const message = selected.message;
  const picker = element("requestPicker");
  picker.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a request";
  picker.appendChild(placeholder);
  for (const entry of entries) {
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = entry.id + " · " + entry.status + " · " + entry.attention.replaceAll("_", " ");
    picker.appendChild(option);
  }
  picker.value = request ? request.id : "";
  const staffRoster = globalThis.RakshakStaffRoster.createStaffRoster("demo-red-cross", dutyRoster()
    .filter(person => person.role === "coordinator")
    .map(person => ({ ...person, role: "coordinator" })));
  const staffLoad = globalThis.RakshakStaffRoster.summarizeStaffWorkload(staffRoster, requests);
  element("staffWorkload").textContent = staffLoad.members.map(person => person.id + ": " + person.assigned + " owned, " + person.awaitingAcknowledgment + " awaiting acknowledgment (" + person.availability.replaceAll("_", " ") + ")").join(" · ") + " · Unassigned: " + staffLoad.unassigned;
  const workload = api.summarizeBloodQueue(requests, timestamp());
  element("workload").textContent = "Total: " + workload.total + " · Active: " + workload.active + " · Attention needed: " + workload.attention + " · Awaiting acknowledgment: " + workload.submitted + " · Arrangements ready: " + workload.arrangements_ready + " · Closed: " + workload.closed + " · Cancelled: " + workload.cancelled;
  const overview = api.summarizeBloodRequest(request, timestamp());
  element("overview").textContent = "Request: " + overview.status + " · Owner: " + (overview.ownerId || "Unassigned") + " · Attention: " + overview.attention.replaceAll("_", " ");
  const summary = queue.getDeliverySummary(notifications);
  element("queueStatus").textContent = "Simulated notification queue: " + Object.entries(summary).map(([state, count]) => state + ": " + count).join(" · ");
  element("rosterStatus").textContent = rosterReady() ? "Two coordinators available for new requests." : "Insufficient on-duty staff. Use the existing manual process.";
  element("patient").hidden = !isPatient;
  element("staff").hidden = isPatient;
  element("submit").disabled = !rosterReady();
  element("cancel").disabled = !request || ["closed", "cancelled"].includes(status);
  element("patientStatus").textContent = status;
  element("staffStatus").textContent = message ? status + " · Alert: " + message.deliveryState + " · Response: " + message.responseState : "No alert assigned to this role.";
  const onDuty = !!recipient && dutyRoster().some(person => person.id === recipient && person.role === "coordinator" && person.availability === "on_duty");
  element("ack").disabled = !onDuty || !message || message.deliveryState !== "delivered" || status !== "submitted";
  const owner = !!recipient && request && request.ownerId === recipient;
  element("fallback").disabled = !request || status !== "submitted" || !!request.fallbackReason;
  const other = recipient === primary ? backup : recipient === backup ? primary : null;
  const otherOnDuty = !!other && dutyRoster().some(person => person.id === other && person.role === "coordinator" && person.availability === "on_duty");
  const pending = request && request.pendingHandover;
  const reviewRequired = !!request && request.handoverReviewRequired === true;
  element("handover").disabled = !owner || !onDuty || !otherOnDuty || !!pending || reviewRequired || !["acknowledged", "arrangements_ready"].includes(status);
  element("acceptHandover").disabled = !pending || clock >= Date.parse(pending.expiresAt) || pending.toId !== recipient || !onDuty;
  element("expireHandover").disabled = !pending || clock < Date.parse(pending.expiresAt);
  element("reviewHandover").disabled = !reviewRequired || !owner || !onDuty;
  element("cancelHandover").disabled = !pending || !owner || clock >= Date.parse(pending.expiresAt);
  element("handoverStatus").textContent = pending ? "Pending: " + pending.fromId + " → " + pending.toId + " · Expires " + pending.expiresAt : reviewRequired ? "Expired handover requires review by the current owner." : "No pending handover.";
  element("ready").disabled = !owner || !onDuty || !!pending || reviewRequired || status !== "acknowledged";
  element("close").disabled = !owner || !onDuty || !!pending || reviewRequired || status !== "arrangements_ready";
  element("advance").disabled = !request || ["closed", "cancelled"].includes(status);
  element("escalate").disabled = !request || status !== "submitted" || !!request.backupMessage || clock - Date.parse(request.createdAt) < 240000;
  const unattendedDue = !!request && status === "submitted" && !!request.backupMessage && !request.unattendedAt && clock - Date.parse(request.backupMessage.createdAt) >= 240000;
  element("unattended").disabled = !unattendedDue;
  element("attentionStatus").textContent = reviewRequired ? "Manual review required: an expired handover has not been reviewed." : request && request.unattendedAt && status === "submitted" ? "Manual review required: no coordinator has acknowledged." : unattendedDue ? "Backup response overdue. Flag for manual review." : "No unattended flag due.";
  const fallbackOpen = !!request && status === "submitted" && !!request.fallbackReason && !request.fallbackOutcome;
  element("contacted").disabled = !fallbackOpen;
  element("unreachable").disabled = !fallbackOpen;
  if (request && status === "submitted" && request.fallbackOutcome) element("attentionStatus").textContent += " · Manual contact: " + request.fallbackOutcome + ". Acknowledgment still required.";
  const active = request && request.status === "submitted" ? message : null;
  element("fail").disabled = !active || !["queued", "sent"].includes(active.deliveryState);
  element("retry").disabled = !active || !onDuty || active.deliveryState !== "failed" || active.attempts >= 3;
  element("deliver").disabled = !active || !["queued", "sent"].includes(active.deliveryState);
  element("history").replaceChildren();
  for (const event of request ? request.history : []) {
    const item = document.createElement("li");
    item.textContent = event;
    element("history").appendChild(item);
  }
  element("messageStatus").textContent = "Demo time: " + timestamp() + (request ? " · Primary: " + request.message.deliveryState + " / " + request.message.responseState + (request.backupMessage ? " · Backup: " + request.backupMessage.deliveryState + " / " + request.backupMessage.responseState : "") : "");
}

element("requestPicker").addEventListener("change", () => {
  if (request) requests = api.upsertBloodRequest(requests, request);
  request = requests.find(item => item.id === element("requestPicker").value) || null;
  render();
});
element("role").addEventListener("change", render);
element("queueFilter").addEventListener("change", render);
element("primaryDuty").addEventListener("change", render);
element("backupDuty").addEventListener("change", render);
element("submit").addEventListener("click", () => {
  const assignment = api.selectDutyCoordinators(dutyRoster());
  request = api.createBloodRequest({ id: "demo-" + (++sequence), ...assignment, createdAt: timestamp() });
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
  const recipient = selectedAlert().recipientId;
  if (!recipient) return;
  request = api.acknowledgeBloodRequest(request, recipient, dutyRoster());
  cancelAlert(recipient === primary ? request.backupMessage : request.message);
  render();
});
element("acceptHandover").addEventListener("click", () => {
  const recipient = selectedAlert().recipientId;
  if (!recipient) return;
  request = api.acceptBloodHandover(request, recipient, dutyRoster(), timestamp());
  render();
});
element("expireHandover").addEventListener("click", () => {
  request = api.expireBloodHandover(request, timestamp());
  render();
});
element("reviewHandover").addEventListener("click", () => {
  const recipient = selectedAlert().recipientId;
  if (!recipient) return;
  request = api.resolveBloodHandoverReview(request, recipient, dutyRoster(), "Confirmed current coverage and retained ownership.", timestamp());
  render();
});
element("cancelHandover").addEventListener("click", () => {
  const recipient = selectedAlert().recipientId;
  if (!recipient) return;
  request = api.cancelBloodHandover(request, recipient, timestamp());
  render();
});
element("handover").addEventListener("click", () => {
  const from = selectedAlert().recipientId;
  if (!from) return;
  const to = from === primary ? backup : primary;
  request = api.handoverBloodRequest(request, from, to, dutyRoster(), "Simulated shift change", timestamp());
  render();
});
element("ready").addEventListener("click", () => {
  const recipient = selectedAlert().recipientId;
  if (!recipient) return;
  request = api.markArrangementsReady(request, recipient);
  render();
});
element("close").addEventListener("click", () => {
  const recipient = selectedAlert().recipientId;
  if (!recipient) return;
  request = api.closeBloodRequest(request, recipient);
  render();
});
element("advance").addEventListener("click", () => { clock += 240000; render(); });
element("escalate").addEventListener("click", () => {
  request = api.escalateBloodRequest(request, timestamp());
  queueAlert(request.backupMessage);
  render();
});
element("unattended").addEventListener("click", () => {
  request = api.markUnattendedBloodRequest(request, timestamp());
  render();
});
element("contacted").addEventListener("click", () => {
  request = api.recordFallbackOutcome(request, "contacted", "Simulated manual contact with partner.");
  render();
});
element("unreachable").addEventListener("click", () => {
  request = api.recordFallbackOutcome(request, "unreachable", "Simulated partner contact unsuccessful; follow local procedure.");
  render();
});
element("fallback").addEventListener("click", () => {
  request = api.recordManualFallback(request, "Staff must contact the hospital or Red Cross through the existing manual process.");
  render();
});
element("fail").addEventListener("click", () => {
  const selected = selectedAlert();
  if (!selected.recipientId || !selected.message) return;
  recordReceipt(selected.message, "failed");
  request = api.recordBloodDelivery(request, selected.recipientId, "failed");
  render();
});
element("retry").addEventListener("click", () => {
  const selected = selectedAlert();
  if (!selected.recipientId || !selected.message) return;
  const nextRequest = api.retryBloodDelivery(request, selected.recipientId, dutyRoster());
  const nextNotifications = queue.queueRetry(notifications, notificationKey(selected.message));
  request = nextRequest;
  notifications = nextNotifications;
  render();
});
element("deliver").addEventListener("click", () => {
  const selected = selectedAlert();
  if (!selected.recipientId || !selected.message) return;
  if (selected.message.deliveryState === "queued") {
    recordReceipt(selected.message, "sent");
    request = api.recordBloodDelivery(request, selected.recipientId, "sent");
  }
  const current = selectedAlert().message;
  if (!current || current.deliveryState !== "sent") return;
  recordReceipt(current, "delivered");
  request = api.recordBloodDelivery(request, selected.recipientId, "delivered");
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
  element("primaryDuty").checked = true;
  element("backupDuty").checked = true;
  render();
});
render();
