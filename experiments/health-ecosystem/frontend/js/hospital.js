import { apiRequest, requireSessionRole, logoutAndRedirect } from "./api.js";

const NEXT_AMBULANCE_STATUS = {
  pending: ["dispatched", "cancelled"],
  dispatched: ["arrived", "cancelled"],
  arrived: ["completed"],
  completed: [],
  cancelled: []
};

let currentUser = null;

function clearAndAppend(container, nodes) {
  container.replaceChildren(...nodes);
}

function makeBadge(status) {
  const span = document.createElement("span");
  let cls = "warn";
  if (["completed", "open", "ALLOWED"].includes(status)) cls = "ok";
  if (["cancelled", "closed", "DENIED"].includes(status)) cls = "danger";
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

async function loadAmbulanceQueue() {
  const list = document.getElementById("hospitalAmbulanceList");
  const requests = await apiRequest("/ambulance-requests");
  if (!requests.length) {
    list.textContent = "No ambulance requests in queue.";
    return;
  }

  const rows = requests.map((req) => {
    const wrap = document.createElement("div");
    wrap.className = "row-item";

    const title = document.createElement("strong");
    title.textContent = `${req.pickup_area} `;
    wrap.append(title, makeBadge(req.status));
    if (req.note) wrap.append(makeLine("Note", req.note));

    const allowedNext = NEXT_AMBULANCE_STATUS[req.status] || [];
    allowedNext.forEach((nextStatus) => {
      const btn = document.createElement("button");
      btn.className = nextStatus === "cancelled" ? "danger" : "";
      btn.textContent = `Mark ${nextStatus}`;
      btn.style.marginRight = "0.5rem";
      btn.addEventListener("click", async () => {
        try {
          await apiRequest(`/ambulance-requests/${encodeURIComponent(req.id)}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: nextStatus })
          });
          await Promise.all([loadAmbulanceQueue(), loadAuditLog()]);
        } catch (err) {
          alert(err.message);
        }
      });
      wrap.append(btn);
    });

    return wrap;
  });

  clearAndAppend(list, rows);
}

async function loadBloodEvents() {
  const list = document.getElementById("hospitalEventsList");
  const events = await apiRequest("/blood-events");
  if (!events.length) {
    list.textContent = "No blood donation events yet.";
    return;
  }

  const rows = events.map((ev) => {
    const wrap = document.createElement("div");
    wrap.className = "row-item";

    const title = document.createElement("strong");
    title.textContent = `${ev.title} `;
    wrap.append(
      title,
      makeBadge(ev.status),
      makeLine("Date", ev.event_date),
      makeLine("Location", ev.location),
      makeLine("Needed", (ev.blood_groups_needed || []).join(", ")),
      makeLine("RSVPs (count only)", String(ev.going_count ?? 0))
    );

    if (ev.hospital_id === currentUser.id) {
      const toggleBtn = document.createElement("button");
      toggleBtn.className = ev.status === "open" ? "secondary" : "";
      toggleBtn.textContent = ev.status === "open" ? "Close Event" : "Reopen Event";
      toggleBtn.addEventListener("click", async () => {
        try {
          await apiRequest(`/blood-events/${encodeURIComponent(ev.id)}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: ev.status === "open" ? "closed" : "open" })
          });
          await Promise.all([loadBloodEvents(), loadAuditLog()]);
        } catch (err) {
          alert(err.message);
        }
      });
      wrap.append(toggleBtn);
    }

    return wrap;
  });

  clearAndAppend(list, rows);
}

async function loadAuditLog() {
  const list = document.getElementById("auditLogList");
  const logs = await apiRequest("/audit-logs");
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

document.getElementById("bloodEventForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const notice = document.getElementById("evNotice");
  try {
    await apiRequest("/blood-events", {
      method: "POST",
      body: JSON.stringify({
        title: document.getElementById("evTitle").value.trim(),
        location: document.getElementById("evLocation").value.trim(),
        event_date: document.getElementById("evDate").value,
        blood_groups_needed: document.getElementById("evGroups").value
      })
    });
    e.target.reset();
    notice.style.color = "#137333";
    notice.textContent = "Blood donation event published to SQLite.";
    await Promise.all([loadBloodEvents(), loadAuditLog()]);
  } catch (err) {
    notice.style.color = "#b3261e";
    notice.textContent = err.message;
  }
});

(async () => {
  currentUser = await requireSessionRole("hospital");
  if (!currentUser) return;
  document.getElementById("hospitalIdentity").textContent = currentUser.display_name;
  addLogoutButton();
  await Promise.all([
    loadAmbulanceQueue(),
    loadBloodEvents(),
    loadAuditLog()
  ]);
})();