(function initializeBloodCoordination(root) {
"use strict";

const api = globalThis.RakshakBloodPreview;
const sessionApi = globalThis.RakshakBloodCoordinationSession;
const element = id => document.getElementById(id);
const primary = sessionApi.STAFF_IDS.primary;
const backup = sessionApi.STAFF_IDS.backup;
let request = null;
let requests = [];
let clock = Date.parse("2026-12-28T09:00:00+05:45");
let sequence = 0;
let receiptSequence = 0;
let notifications = [];
const queue = globalThis.RakshakNotificationQueue;
const planner = globalThis.RakshakNotificationPlan;
const timestamp = () => new Date(clock).toISOString();
const sessionKey = sessionApi.SESSION_KEY;
let sessionStorageAvailable = false;

function restoreSession() {
  let storage;
  try {
    storage = root.sessionStorage;
  } catch {
    return;
  }
  const loaded = sessionApi.readSession(storage, api);
  if (!loaded.available) return;
  sessionStorageAvailable = true;
  if (!loaded.valid) {
    try {
      root.sessionStorage.removeItem(sessionKey);
    } catch {
      sessionStorageAvailable = false;
    }
    return;
  }
  const saved = loaded.session;
  if (!saved) return;
  requests = saved.requests;
  notifications = saved.notifications;
  sequence = Math.max(saved.sequence, ...requests.map(item => Number(item.id.slice(4))));
  receiptSequence = saved.receiptSequence;
  clock = saved.clock;
  request = requests.find(item => item.id === saved.selectedId) || null;
  element("primaryDuty").checked = saved.primaryDuty !== false;
  element("backupDuty").checked = saved.backupDuty !== false;
}

function persistSession() {
  if (!sessionStorageAvailable) return;
  let storage;
  try {
    storage = root.sessionStorage;
  } catch {
    sessionStorageAvailable = false;
    return;
  }
  sessionStorageAvailable = sessionApi.writeSession(storage, {
    version: 1, requests, notifications, sequence, receiptSequence, clock,
    selectedId: request ? request.id : null,
    primaryDuty: element("primaryDuty").checked,
    backupDuty: element("backupDuty").checked
  });
}

function dutyRoster() {
  const rosterApi = globalThis.RakshakStaffRoster;
  const roster = rosterApi.createStaffRoster("blood-services", [
    { id: primary, role: "coordinator", availability: element("primaryDuty").checked ? "on_duty" : "unavailable" },
    { id: backup, role: "coordinator", availability: element("backupDuty").checked ? "on_duty" : "unavailable" }
  ]);
  return rosterApi.listDutyCoordinators(roster).map(person => ({ ...person, availability: "on_duty" }))
    .concat(roster.members.filter(person => person.availability === "unavailable"));
}

function staffLabel(id) {
  if (id === primary) return "Primary coordinator";
  if (id === backup) return "Backup coordinator";
  return "Coordinator";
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
  const receipt = { id: "RECEIPT-" + (++receiptSequence), state, at: timestamp(), attempt: message.attempts };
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
  const recipient = role === "primary" ? primary : backup;
  const message = request ? (role === "primary" ? request.message : request.backupMessage) : null;
  const picker = element("requestPicker");
  picker.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a request";
  picker.appendChild(placeholder);
  for (const entry of entries) {
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = entry.id + ", " + entry.status + ", " + entry.attention.replaceAll("_", " ");
    picker.appendChild(option);
  }
  picker.value = request ? request.id : "";
  const staffRoster = globalThis.RakshakStaffRoster.createStaffRoster("blood-services", dutyRoster().map(person => ({ ...person, role: "coordinator" })));
  const staffLoad = globalThis.RakshakStaffRoster.summarizeStaffWorkload(staffRoster, requests);
  element("staffWorkload").textContent = staffLoad.members.map(person => staffLabel(person.id) + ": " + person.assigned + " assigned, " + person.awaitingAcknowledgment + " awaiting acknowledgment. Status: " + person.availability.replaceAll("_", " ")).join(" ") + " Unassigned requests: " + staffLoad.unassigned + ".";
  const workload = api.summarizeBloodQueue(requests, timestamp());
  element("workload").textContent = "Total requests: " + workload.total + ". Active: " + workload.active + ". Need attention: " + workload.attention + ". Awaiting acknowledgment: " + workload.submitted + ". Arrangements ready: " + workload.arrangements_ready + ". Closed: " + workload.closed + ". Cancelled: " + workload.cancelled;
  const overview = api.summarizeBloodRequest(request, timestamp());
  const intakeDetails = request && request.intake
    ? ". Requested location: " + request.intake.location + ". Hospital slip: patient reports it is available for in-person review; it has not been verified here."
    : "";
  element("overview").textContent = "Request status: " + overview.status + ". Responsible coordinator: " + (overview.ownerId ? staffLabel(overview.ownerId) : "Unassigned") + ". Follow-up: " + overview.attention.replaceAll("_", " ") + intakeDetails;
  const summary = queue.getDeliverySummary(notifications);
  element("queueStatus").textContent = "Notification queue: " + Object.entries(summary).map(([state, count]) => count + " " + state).join(", ") + ".";
  element("rosterStatus").textContent = rosterReady() ? "Two coordinators are available to receive new requests." : "Two coordinators are not available. Follow the organisation’s usual contact procedure.";
  element("patient").hidden = !isPatient;
  element("staff").hidden = isPatient;
  element("submit").disabled = !rosterReady();
  element("cancel").disabled = !request || ["closed", "cancelled"].includes(status);
  element("patientStatus").textContent = status;
  element("staffStatus").textContent = status === "cancelled"
    ? "This patient request was cancelled before coordinator acknowledgment. No further coordination action is needed."
    : message ? "Request status: " + status + ". Alert status: " + message.deliveryState + ". Response status: " + message.responseState + "." : "No alert is assigned to this role.";
  const onDuty = dutyRoster().some(person => person.id === recipient && person.availability === "on_duty");
  element("ack").disabled = !onDuty || !message || message.deliveryState !== "delivered" || status !== "submitted";
  const owner = request && request.ownerId === recipient;
  element("fallback").disabled = !request || status !== "submitted" || !!request.fallbackReason;
  const other = recipient === primary ? backup : primary;
  const otherOnDuty = dutyRoster().some(person => person.id === other && person.availability === "on_duty");
  const pending = request && request.pendingHandover;
  element("handover").disabled = !owner || !onDuty || !otherOnDuty || !!pending || !["acknowledged", "arrangements_ready"].includes(status);
  const expired = !!pending && clock >= Date.parse(pending.expiresAt);
  element("acceptHandover").disabled = !pending || expired || pending.toId !== recipient || !onDuty;
  element("expireHandover").disabled = !expired;
  element("cancelHandover").disabled = !pending || !owner;
  element("handoverStatus").textContent = pending ? "Handover requested from " + staffLabel(pending.fromId) + " to " + staffLabel(pending.toId) + ". Expires at " + pending.expiresAt : "No pending handover.";
  element("ready").disabled = !owner || !onDuty || !!pending || status !== "acknowledged";
  element("close").disabled = !owner || !onDuty || !!pending || status !== "arrangements_ready";
  element("advance").disabled = !request || ["closed", "cancelled"].includes(status);
  element("escalate").disabled = !request || status !== "submitted" || !!request.backupMessage || clock - Date.parse(request.createdAt) < 240000;
  const unattendedDue = !!request && status === "submitted" && !!request.backupMessage && !request.unattendedAt && clock - Date.parse(request.backupMessage.createdAt) >= 240000;
  element("unattended").disabled = !unattendedDue;
  element("attentionStatus").textContent = request && request.unattendedAt && status === "submitted" ? "Manual review required: no coordinator has acknowledged." : unattendedDue ? "Backup response overdue. Flag for manual review." : "No unattended flag due.";
  const fallbackOpen = !!request && status === "submitted" && !!request.fallbackReason && !request.fallbackOutcome;
  element("contacted").disabled = !fallbackOpen;
  element("unreachable").disabled = !fallbackOpen;
  if (request && status === "submitted" && request.fallbackOutcome) element("attentionStatus").textContent += " Manual contact result: " + request.fallbackOutcome + ". Coordinator acknowledgment is still required.";
  const active = request && request.status === "submitted" ? (request.backupMessage || request.message) : null;
  element("fail").disabled = !active || !["queued", "sent"].includes(active.deliveryState);
  element("retry").disabled = !active || active.deliveryState !== "failed" || active.attempts >= 3;
  element("deliver").disabled = !active || !["queued", "sent"].includes(active.deliveryState);
  element("history").replaceChildren();
  for (const event of request ? request.history : []) {
    const item = document.createElement("li");
    item.textContent = event.replaceAll(primary, "Primary coordinator").replaceAll(backup, "Backup coordinator");
    element("history").appendChild(item);
  }
  persistSession();
  element("messageStatus").textContent = "Current workspace time: " + timestamp() + (request ? ". Primary alert status: " + request.message.deliveryState + ". Primary response status: " + request.message.responseState + (request.backupMessage ? ". Backup alert status: " + request.backupMessage.deliveryState + ". Backup response status: " + request.backupMessage.responseState : "") : ".");
  if (!sessionStorageAvailable) element("messageStatus").textContent += " Changes are kept on this page only because tab storage is unavailable.";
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
  request = api.createBloodRequest({ id: "BLD-" + String(++sequence).padStart(4, "0"), ...assignment, createdAt: timestamp() });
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
  request = api.handoverBloodRequest(request, from, to, dutyRoster(), "Staff shift change", timestamp());
  render();
});
element("ready").addEventListener("click", () => { request = api.markArrangementsReady(request, element("role").value === "primary" ? primary : backup); render(); });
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
  request = api.recordFallbackOutcome(request, "contacted", "Manual contact was successful.");
  render();
});
element("unreachable").addEventListener("click", () => {
  request = api.recordFallbackOutcome(request, "unreachable", "Manual contact was unsuccessful. Follow the organisation’s usual procedure.");
  render();
});
element("fallback").addEventListener("click", () => {
  request = api.recordManualFallback(request, "Use the organisation’s usual contact procedure with the hospital or blood service team.");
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
  sequence = 0;
  receiptSequence = 0;
  clock = Date.parse("2026-12-28T09:00:00+05:45");
  element("role").value = "patient";
  element("queueFilter").value = "all";
  element("primaryDuty").checked = true;
  element("backupDuty").checked = true;
  render();
});
restoreSession();
render();
}(typeof globalThis === "object" ? globalThis : this));
