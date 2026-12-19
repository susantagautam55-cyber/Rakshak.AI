import { apiRequest, requireSessionRole, logoutAndRedirect } from "./api.js";

const DEMO_PATIENT_ID = "user-patient-01";
let currentUser = null;

function clearAndAppend(container, nodes) {
  container.replaceChildren(...nodes);
}

function makeBadge(status) {
  const span = document.createElement("span");
  let cls = "warn";
  if (["approved", "delivered", "ALLOWED"].includes(status)) cls = "ok";
  if (["declined", "cancelled", "DENIED"].includes(status)) cls = "danger";
  span.className = `badge ${cls}`;
  span.textContent = status;
  return span;
}

function makeLine(label, value) {
  const div = document.createElement("div");
  div.className = "muted";
  div.textContent = value ? `${label}: ${value}` : label;
  return div;
}

function addLogoutButton() {
  const header = document.querySelector("header.topbar");
  if (!header) return;
  const btn = document.createElement("button");
  btn.className = "secondary";
  btn.style.marginTop = "0";
  btn.textContent = "Sign Out";
  btn.addEventListener("click", logoutAndRedirect);
  header.append(btn);
}

async function loadPatientSummary() {
  const box = document.getElementById("patientSummary");
  const simToggle = document.getElementById("simulateConsent");
  if (simToggle) simToggle.disabled = true;

  try {
    const p = await apiRequest(`/patients/${encodeURIComponent(DEMO_PATIENT_ID)}/summary`);
    if (simToggle) simToggle.checked = true;
    clearAndAppend(box, [
      makeBadge("ALLOWED"),
      makeLine("Patient", p.display_name),
      makeLine("Blood group", p.blood_group || "Not set"),
      makeLine("Critical allergies", (p.critical_allergies || []).join(", ") || "None"),
      makeLine("Emergency contact", "Masked in doctor view (server-enforced)")
    ]);
  } catch (err) {
    if (simToggle) simToggle.checked = false;
    const blocked = document.createElement("div");
    blocked.append(
      makeBadge("DENIED"),
      makeLine(err.message || "Blocked by server consent check.")
    );
    clearAndAppend(box, [blocked]);
  }
}

async function loadOrders() {
  const list = document.getElementById("doctorOrdersList");
  const orders = await apiRequest("/medicine-orders");
  if (!orders.length) {
    list.textContent = "No medicine orders found.";
    return;
  }

  const rows = orders.map((ord) => {
    const wrap = document.createElement("div");
    wrap.className = "row-item";

    const title = document.createElement("strong");
    title.textContent = `${ord.item_name} × ${ord.quantity} `;
    wrap.append(title, makeBadge(ord.status));
    if (ord.doctor_note) wrap.append(makeLine("Note", ord.doctor_note));

    if (ord.status === "pending_doctor") {
      const noteInput = document.createElement("input");
      noteInput.type = "text";
      noteInput.maxLength = 200;
      noteInput.placeholder = "Optional doctor note (max 200 chars)";
      noteInput.style.marginTop = "0.5rem";

      const decide = async (decision) => {
        try {
          await apiRequest(`/medicine-orders/${encodeURIComponent(ord.id)}/doctor-decision`, {
            method: "PATCH",
            body: JSON.stringify({
              decision,
              doctor_note: noteInput.value.trim()
            })
          });
          await Promise.all([loadOrders(), loadAuditLog()]);
        } catch (err) {
          alert(err.message);
        }
      };

      const approveBtn = document.createElement("button");
      approveBtn.textContent = "Approve";
      approveBtn.style.marginRight = "0.5rem";
      approveBtn.addEventListener("click", () => decide("approved"));

      const declineBtn = document.createElement("button");
      declineBtn.className = "danger";
      declineBtn.textContent = "Decline";
      declineBtn.addEventListener("click", () => decide("declined"));

      wrap.append(noteInput, approveBtn, declineBtn);
    }

    return wrap;
  });

  clearAndAppend(list, rows);
}

async function loadAppointments() {
  const list = document.getElementById("doctorAppointmentsList");
  const items = await apiRequest("/appointments");
  if (!items.length) {
    list.textContent = "No appointments found.";
    return;
  }

  const rows = items.map((appt) => {
    const wrap = document.createElement("div");
    wrap.className = "row-item";

    const title = document.createElement("strong");
    title.textContent = `${appt.preferred_date} `;
    wrap.append(title, makeBadge(appt.status), makeLine("Reason", appt.reason));
    if (appt.doctor_note) wrap.append(makeLine("Note", appt.doctor_note));

    if (appt.status === "pending") {
      const noteInput = document.createElement("input");
      noteInput.type = "text";
      noteInput.maxLength = 200;
      noteInput.placeholder = "Optional note (max 200 chars)";
      noteInput.style.marginTop = "0.5rem";

      const decide = async (decision) => {
        try {
          await apiRequest(`/appointments/${encodeURIComponent(appt.id)}/decision`, {
            method: "PATCH",
            body: JSON.stringify({
              decision,
              doctor_note: noteInput.value.trim()
            })
          });
          await Promise.all([loadAppointments(), loadAuditLog()]);
        } catch (err) {
          alert(err.message);
        }
      };

      const approveBtn = document.createElement("button");
      approveBtn.textContent = "Approve";
      approveBtn.style.marginRight = "0.5rem";
      approveBtn.addEventListener("click", () => decide("approved"));

      const declineBtn = document.createElement("button");
      declineBtn.className = "danger";
      declineBtn.textContent = "Decline";
      declineBtn.addEventListener("click", () => decide("declined"));

      wrap.append(noteInput, approveBtn, declineBtn);
    }

    return wrap;
  });

  clearAndAppend(list, rows);
}

async function loadAuditLog() {
  const list = document.getElementById("auditLogList");
  const logs = await apiRequest("/audit-logs/me");
  if (!logs.length) {
    list.textContent = "No actions logged yet.";
    return;
  }
  const rows = logs.map((entry) => {
    const wrap = document.createElement("div");
    wrap.className = "row-item";
    const line = document.createElement("div");
    line.textContent = `${entry.action} (${entry.target_type}) `;
    wrap.append(line, makeBadge(entry.outcome), makeLine("At", entry.created_at));
    return wrap;
  });
  clearAndAppend(list, rows);
}

(async () => {
  currentUser = await requireSessionRole("doctor");
  if (!currentUser) return;
  document.getElementById("doctorIdentity").textContent = currentUser.displayName;
  addLogoutButton();
  await Promise.all([
    loadPatientSummary(),
    loadOrders(),
    loadAppointments(),
    loadAuditLog()
  ]);
})();