import { apiRequest, requireSessionRole, logoutAndRedirect } from "./api.js";

const NEXT_FULFILLMENT_STATUS = {
  approved: ["preparing"],
  preparing: ["out_for_delivery"],
  out_for_delivery: ["delivered"],
  delivered: []
};

let currentUser = null;

function clearAndAppend(container, nodes) {
  container.replaceChildren(...nodes);
}

function makeBadge(status) {
  const span = document.createElement("span");
  let cls = "warn";
  if (["approved", "delivered", "ALLOWED"].includes(status)) cls = "ok";
  if (["DENIED"].includes(status)) cls = "danger";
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

async function loadOrders() {
  const list = document.getElementById("pharmacyOrdersList");
  const orders = await apiRequest("/medicine-orders");
  if (!orders.length) {
    list.textContent = "No doctor-approved orders in queue.";
    return;
  }

  const rows = orders.map((ord) => {
    const wrap = document.createElement("div");
    wrap.className = "row-item";

    const title = document.createElement("strong");
    title.textContent = `${ord.item_name} × ${ord.quantity} `;
    wrap.append(
      title,
      makeBadge(ord.status),
      makeLine("Patient label", ord.patient_name || "Not available"),
      makeLine("Order ID", ord.id)
    );

    const allowedNext = NEXT_FULFILLMENT_STATUS[ord.status] || [];
    allowedNext.forEach((nextStatus) => {
      const btn = document.createElement("button");
      btn.textContent = `Mark ${nextStatus.replaceAll("_", " ")}`;
      btn.addEventListener("click", async () => {
        try {
          await apiRequest(`/medicine-orders/${encodeURIComponent(ord.id)}/fulfillment`, {
            method: "PATCH",
            body: JSON.stringify({ status: nextStatus })
          });
          await Promise.all([loadOrders(), loadAuditLog()]);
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

(async () => {
  currentUser = await requireSessionRole("pharmacy");
  if (!currentUser) return;
  document.getElementById("pharmacyIdentity").textContent = currentUser.display_name;
  addLogoutButton();
  await Promise.all([
    loadOrders(),
    loadAuditLog()
  ]);
})();