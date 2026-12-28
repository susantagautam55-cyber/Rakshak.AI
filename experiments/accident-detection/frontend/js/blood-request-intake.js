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
  const refresh = document.getElementById("blood-request-refresh");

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

  function alertWasSent(request) {
    return [request.message, request.backupMessage]
      .some(message => message && ["sent", "delivered"].includes(message.deliveryState));
  }

  function nextStep(request) {
    if (request.status === "submitted" && alertWasSent(request)) {
      return "A request alert has been sent. Contact the organisation directly to change or withdraw it.";
    }
    const guidance = {
      submitted: "Waiting for a coordinator to acknowledge. For urgent help, use the organisation's usual contact procedure.",
      acknowledged: "A coordinator has taken responsibility. Acknowledgment does not confirm blood availability.",
      arrangements_ready: "A coordinator marked arrangements ready. Confirm collection and required paperwork directly with the organisation.",
      closed: "This coordination record is closed. This does not confirm that blood was issued.",
      cancelled: "This request was withdrawn before coordinator acknowledgment."
    };
    return guidance[request.status] || "Check directly with the organisation for the current position.";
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
      item.className = "card-item";
      const heading = document.createElement("strong");
      heading.textContent = request.id + " · " + statusLabel(request);
      const detail = document.createElement("p");
      detail.textContent = request.intake.location + ". Hospital slip: available for in-person review.";
      const owner = document.createElement("p");
      owner.textContent = request.ownerId
        ? "Responsible coordinator: " + coordinatorName(request.ownerId) + "."
        : "Responsible coordinator: waiting for acknowledgment.";
      const guidance = document.createElement("p");
      guidance.textContent = nextStep(request);
      item.appendChild(heading);
      item.appendChild(detail);
      item.appendChild(owner);
      item.appendChild(guidance);

      const history = document.createElement("p");
      history.textContent = "Recent updates: " + request.history.slice(-3).join(" · ");
      item.appendChild(history);

      if (request.status === "submitted" && !request.ownerId && !alertWasSent(request)) {
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "btn-secondary";
        cancel.textContent = "Cancel request";
        cancel.setAttribute("aria-label", "Cancel request " + request.id);
        cancel.addEventListener("click", () => {
          if (typeof root.confirm === "function" &&
              !root.confirm("Cancel request " + request.id + "? This cannot be undone in this workspace.")) return;
          try {
            sessionApi.cancelPatientRequest({
              storage: getStorage(),
              bloodApi,
              queue,
              requestId: request.id,
              now: new Date().toISOString()
            });
            status.textContent = "Request " + request.id + " was cancelled in this browser tab. If you still need help, contact the organisation directly.";
            render();
          } catch (error) {
            status.textContent = error.message;
            render();
          }
        });
        item.appendChild(cancel);
      } else if (request.status === "submitted" || request.status === "acknowledged" || request.status === "arrangements_ready") {
        const note = document.createElement("p");
        note.textContent = "To change or withdraw this request, contact the organisation directly.";
        item.appendChild(note);
      }
      list.appendChild(item);
    }
  }

  refresh.addEventListener("click", render);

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