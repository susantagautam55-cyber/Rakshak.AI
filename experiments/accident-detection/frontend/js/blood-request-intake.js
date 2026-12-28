"use strict";

(function initBloodRequestIntake(root) {
  const sessionApi = root.RakshakBloodCoordinationSession;
  const bloodApi = root.RakshakBloodPreview;
  const staffApi = root.RakshakStaffRoster;
  const planner = root.RakshakNotificationPlan;
  const queue = root.RakshakNotificationQueue;
  const form = document.getElementById("blood-request-intake-form");
  const status = document.getElementById("blood-request-intake-status");
  const list = document.getElementById("blood-request-intake-list");
  const summary = document.getElementById("blood-request-intake-summary");

  function getStorage() {
    try {
      return root.sessionStorage;
    } catch {
      return null;
    }
  }

  function coordinatorName(id) {
    if (id === sessionApi.STAFF_IDS.primary) return "Primary coordinator";
    if (id === sessionApi.STAFF_IDS.backup) return "Backup coordinator";
    return "Coordinator";
  }

  function statusLabel(request) {
    const labels = {
      submitted: "Awaiting coordinator response",
      acknowledged: "Coordinator acknowledged",
      arrangements_ready: "Arrangements marked ready",
      closed: "Request closed",
      cancelled: "Request cancelled"
    };
    return labels[request.status] || "Status unavailable";
  }

  function render() {
    list.replaceChildren();
    const loaded = sessionApi.readSession(getStorage(), bloodApi);
    if (!loaded.available) {
      summary.textContent = "This browser tab cannot access session storage. Requests cannot be shared with the coordination workspace.";
      return;
    }
    if (!loaded.valid) {
      summary.textContent = "The saved blood workspace could not be read. Open the coordination workspace and reset its sample session before submitting another request.";
      return;
    }
    const requests = loaded.session ? loaded.session.requests.filter(request =>
      request.intake && request.intake.source === "patient_portal") : [];
    summary.textContent = requests.length
      ? requests.length + " request" + (requests.length === 1 ? "" : "s") + " in this browser tab."
      : "No blood requests have been submitted from this portal in this browser tab.";
    for (const request of requests.slice().reverse()) {
      const item = document.createElement("li");
      const heading = document.createElement("strong");
      heading.textContent = request.id + " · " + statusLabel(request);
      const detail = document.createElement("p");
      detail.textContent = request.intake.location + ". Hospital slip: available for in-person review.";
      const owner = document.createElement("p");
      owner.textContent = request.ownerId
        ? "Responsible coordinator: " + coordinatorName(request.ownerId) + "."
        : "Responsible coordinator: waiting for acknowledgment.";
      item.appendChild(heading);
      item.appendChild(detail);
      item.appendChild(owner);
      list.appendChild(item);
    }
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    const location = document.getElementById("blood-request-location").value;
    const slipAvailable = document.getElementById("blood-request-slip").checked;
    const sampleOnly = document.getElementById("blood-request-sample-only").checked;
    try {
      const result = sessionApi.submitPatientRequest({
        storage: getStorage(),
        bloodApi,
        staffApi,
        planner,
        queue,
        now: new Date().toISOString(),
        location,
        slipAvailable,
        sampleOnly
      });
      status.textContent = "Request " + result.request.id +
        " has been added to the coordination queue in this browser tab. Staff have not been contacted. Keep the hospital-issued slip available for in-person review.";
      form.reset();
      render();
    } catch (error) {
      status.textContent = error.message.includes("Two on-duty coordinators")
        ? "Two coordinators are not marked as available in this workspace. Use your organisation's usual contact procedure."
        : error.message;
    }
  });

  render();
}(typeof globalThis === "object" ? globalThis : this));