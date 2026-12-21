"use strict";

const api = globalThis.RakshakBloodPreview;
const element = id => document.getElementById(id);
const primary = "demo-primary";
const backup = "demo-backup";
let request = null;
let clock = Date.parse("2026-01-01T09:00:00Z");
let sequence = 0;
const timestamp = () => new Date(clock).toISOString();

function render() {
  const role = element("role").value;
  const isPatient = role === "patient";
  const status = request ? request.status : "No request";
  const recipient = role === "primary" ? primary : backup;
  const message = request ? (role === "primary" ? request.message : request.backupMessage) : null;
  element("patient").hidden = !isPatient;
  element("staff").hidden = isPatient;
  element("submit").disabled = !!request && !["closed", "cancelled"].includes(status);
  element("cancel").disabled = !request || ["closed", "cancelled"].includes(status);
  element("patientStatus").textContent = status;
  element("staffStatus").textContent = message ? status + " · Alert: " + message.deliveryState + " · Response: " + message.responseState : "No alert assigned to this role.";
  element("ack").disabled = !message || status !== "submitted";
  const owner = request && request.acknowledgedBy === recipient;
  element("ready").disabled = !owner || status !== "acknowledged";
  element("close").disabled = !owner || status !== "arrangements_ready";
  element("advance").disabled = !request || status !== "submitted";
  element("escalate").disabled = !request || status !== "submitted" || !!request.backupMessage || clock - Date.parse(request.createdAt) < 240000;
  element("messageStatus").textContent = "Demo time: " + timestamp() + (request ? " · Primary: " + request.message.deliveryState + " / " + request.message.responseState + (request.backupMessage ? " · Backup: " + request.backupMessage.deliveryState + " / " + request.backupMessage.responseState : "") : "");
}

element("role").addEventListener("change", render);
element("submit").addEventListener("click", () => {
  request = api.createBloodRequest({ id: "demo-" + (++sequence), coordinatorId: primary, backupId: backup, createdAt: timestamp() });
  request = api.recordBloodDelivery(request, primary, "sent");
  request = api.recordBloodDelivery(request, primary, "delivered");
  render();
});
element("cancel").addEventListener("click", () => { request = api.cancelBloodRequest(request); render(); });
element("ack").addEventListener("click", () => {
  request = api.acknowledgeBloodRequest(request, element("role").value === "primary" ? primary : backup);
  render();
});
element("ready").addEventListener("click", () => { request = api.markArrangementsReady(request); render(); });
element("close").addEventListener("click", () => { request = api.closeBloodRequest(request); render(); });
element("advance").addEventListener("click", () => { clock += 240000; render(); });
element("escalate").addEventListener("click", () => {
  request = api.escalateBloodRequest(request, timestamp());
  request = api.recordBloodDelivery(request, backup, "sent");
  request = api.recordBloodDelivery(request, backup, "delivered");
  render();
});
element("reset").addEventListener("click", () => {
  request = null;
  clock = Date.parse("2026-01-01T09:00:00Z");
  element("role").value = "patient";
  render();
});
render();
