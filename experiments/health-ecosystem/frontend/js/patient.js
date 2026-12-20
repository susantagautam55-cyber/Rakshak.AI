import { apiRequest, requireSessionRole, logoutAndRedirect } from "./api.js";

let currentUser = null;

function clearAndAppend(container, nodes) {
  container.replaceChildren(...nodes);
}

function makeBadge(status) {
  const span = document.createElement("span");
  let cls = "warn";
  if (["approved", "delivered", "completed", "going", "open"].includes(status)) cls = "ok";
  if (["declined", "cancelled", "closed"].includes(status)) cls = "danger";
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

function setNotice(id, text, isError = false) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.color = isError ? "#b3261e" : "#137333";
  el.textContent = text;
}

async function loadProfile() {
  const p = await apiRequest("/patient/profile");
  document.getElementById("patientIdentity").textContent = currentUser.display_name;
  clearAndAppend(document.getElementById("profileSummary"), [
    makeLine("Blood group", p.blood_group || "Not set"),
    makeLine("Critical allergies", (p.critical_allergies || []).join(", ") || "None listed"),
    makeLine("Emergency contact", p.emergency_contact || "Not set")
  ]);
  document.getElementById("profileBloodGroup").value = p.blood_group || "";
  document.getElementById("profileAllergies").value = (p.critical_allergies || []).join(", ");
  document.getElementById("profileContact").value = p.emergency_contact || "";
  document.getElementById("consentDoctor").checked = Boolean(p.consent_doctor_access);
  document.getElementById("consentHospital").checked = Boolean(p.consent_hospital_emergency);
}

async function loadBloodEvents() {
  const events = await apiRequest("/blood-events");
  const list = document.getElementById("bloodEventsList");
  if (!events.length) {
    list.textContent = "No blood donation events posted yet.";
    return;
  }

  const rows = events.map((ev) => {
    const isGoing = ev.my_rsvp === "going";
    const wrap = document.createElement("div");
    wrap.className = "row-item";

    const title = document.createElement("strong");
    title.textContent = `${ev.title} `;

    const btn = document.createElement("button");
    btn.className = isGoing ? "secondary" : "";
    btn.disabled = ev.status !== "open" && !isGoing;
    btn.textContent = isGoing ? "Cancel RSVP" : "I will donate (Demo)";
    btn.addEventListener("click", async () => {
      try {
        if (isGoing) {
          await apiRequest(`/blood-events/${encodeURIComponent(ev.id)}/rsvp`, { method: "POST", body: JSON.stringify({ status: "cancelled" }) });
        } else {
          await apiRequest(`/blood-events/${encodeURIComponent(ev.id)}/rsvp`, { method: "POST", body: JSON.stringify({ status: "going" }) });
        }
        await loadBloodEvents();
      } catch (err) {
        alert(err.message);
      }
    });

    wrap.append(
      title,
      makeBadge(isGoing ? "going" : ev.status),
      makeLine("Date", ev.event_date),
      makeLine("Location", ev.location),
      makeLine("Needed", (ev.blood_groups_needed || []).join(", ")),
      makeLine("Total RSVPs", String(ev.going_count ?? 0)),
      btn
    );
    return wrap;
  });

  clearAndAppend(list, rows);
}

async function loadAmbulance() {
  const rowsData = await apiRequest("/ambulance-requests");
  const list = document.getElementById("ambulanceList");
  if (!rowsData.length) {
    list.textContent = "No ambulance requests yet.";
    return;
  }
  const rows = rowsData.map((req) => {
    const wrap = document.createElement("div");
    wrap.className = "row-item";
    const title = document.createElement("strong");
    title.textContent = `${req.pickup_area} `;
    wrap.append(title, makeBadge(req.status));
    if (req.note) wrap.append(makeLine("Note", req.note));
    if (req.status === "pending") {
      const button = document.createElement("button");
      button.className = "secondary";
      button.textContent = "Cancel request";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await apiRequest(`/ambulance-requests/${encodeURIComponent(req.id)}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: "cancelled" })
          });
          await loadAmbulance();
        } catch (err) {
          setNotice("ambNotice", err.message, true);
          button.disabled = false;
        }
      });
      wrap.append(button);
    }
    return wrap;
  });
  clearAndAppend(list, rows);
}

async function loadAppointments() {
  const rowsData = await apiRequest("/appointments");
  const list = document.getElementById("appointmentsList");
  if (!rowsData.length) {
    list.textContent = "No appointments yet.";
    return;
  }
  const rows = rowsData.map((appt) => {
    const wrap = document.createElement("div");
    wrap.className = "row-item";
    const title = document.createElement("strong");
    title.textContent = `${appt.preferred_date} `;
    wrap.append(title, makeBadge(appt.status), makeLine("Reason", appt.reason));
    if (appt.doctor_note) wrap.append(makeLine("Doctor note", appt.doctor_note));
    if (appt.status === "pending") {
      const button = document.createElement("button");
      button.className = "secondary";
      button.textContent = "Cancel appointment";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await apiRequest(`/appointments/${encodeURIComponent(appt.id)}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: "cancelled" })
          });
          await loadAppointments();
        } catch (err) {
          setNotice("apptNotice", err.message, true);
          button.disabled = false;
        }
      });
      wrap.append(button);
    }
    return wrap;
  });
  clearAndAppend(list, rows);
}

async function loadMedicines() {
  const rowsData = await apiRequest("/medicine-orders");
  const list = document.getElementById("medicineList");
  if (!rowsData.length) {
    list.textContent = "No medicine orders yet.";
    return;
  }
  const rows = rowsData.map((ord) => {
    const wrap = document.createElement("div");
    wrap.className = "row-item";
    const title = document.createElement("strong");
    title.textContent = `${ord.item_name} × ${ord.quantity} `;
    wrap.append(title, makeBadge(ord.status));
    if (ord.doctor_note) wrap.append(makeLine("Doctor note", ord.doctor_note));
    if (ord.status === "pending_doctor") {
      const button = document.createElement("button");
      button.className = "secondary";
      button.textContent = "Cancel order";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await apiRequest(`/medicine-orders/${encodeURIComponent(ord.id)}/cancel`, { method: "PATCH" });
          await loadMedicines();
        } catch (err) {
          setNotice("medNotice", err.message, true);
          button.disabled = false;
        }
      });
      wrap.append(button);
    }
    return wrap;
  });
  clearAndAppend(list, rows);
}

document.getElementById("profileForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiRequest("/patient/profile", {
      method: "PUT",
      body: JSON.stringify({
        blood_group: document.getElementById("profileBloodGroup").value,
        critical_allergies: document.getElementById("profileAllergies").value,
        emergency_contact: document.getElementById("profileContact").value
      })
    });
    await loadProfile();
    setNotice("profileNotice", "Demo profile saved.");
  } catch (err) {
    setNotice("profileNotice", err.message, true);
  }
});

document.getElementById("consentDoctor").addEventListener("change", async (e) => {
  try {
    await apiRequest("/patient/profile", {
      method: "PUT",
      body: JSON.stringify({ consent_doctor_access: e.target.checked })
    });
    setNotice("consentNotice", "Doctor consent saved in SQLite.");
  } catch (err) {
    e.target.checked = !e.target.checked;
    setNotice("consentNotice", err.message, true);
  }
});

document.getElementById("consentHospital").addEventListener("change", async (e) => {
  try {
    await apiRequest("/patient/profile", {
      method: "PUT",
      body: JSON.stringify({ consent_hospital_emergency: e.target.checked })
    });
    setNotice("consentNotice", "Hospital consent saved in SQLite.");
  } catch (err) {
    e.target.checked = !e.target.checked;
    setNotice("consentNotice", err.message, true);
  }
});

document.getElementById("ambulanceForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiRequest("/ambulance-requests", {
      method: "POST",
      body: JSON.stringify({
        pickup_area: document.getElementById("pickupArea").value.trim(),
        note: document.getElementById("ambNote").value.trim()
      })
    });
    e.target.reset();
    setNotice("ambNotice", "Ambulance request saved.");
    await loadAmbulance();
  } catch (err) {
    setNotice("ambNotice", err.message, true);
  }
});

document.getElementById("appointmentForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiRequest("/appointments", {
      method: "POST",
      body: JSON.stringify({
        reason: document.getElementById("apptReason").value.trim(),
        preferred_date: document.getElementById("apptDate").value
      })
    });
    e.target.reset();
    setNotice("apptNotice", "Appointment request saved.");
    await loadAppointments();
  } catch (err) {
    setNotice("apptNotice", err.message, true);
  }
});

document.getElementById("medicineForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiRequest("/medicine-orders", {
      method: "POST",
      body: JSON.stringify({
        item_name: document.getElementById("medItem").value.trim(),
        quantity: Number(document.getElementById("medQty").value)
      })
    });
    e.target.reset();
    document.getElementById("medQty").value = 1;
    setNotice("medNotice", "Order sent to doctor queue.");
    await loadMedicines();
  } catch (err) {
    setNotice("medNotice", err.message, true);
  }
});

(async () => {
  currentUser = await requireSessionRole("patient");
  if (!currentUser) return;
  addLogoutButton();
  await Promise.all([
    loadProfile(),
    loadBloodEvents(),
    loadAmbulance(),
    loadAppointments(),
    loadMedicines()
  ]);
})();