"use strict";

(function initializeHospitalWorkspace() {
  const requests = Array.from(document.querySelectorAll("[data-request-status]"));
  const filters = Array.from(document.querySelectorAll("[data-filter]"));
  const count = document.getElementById("queue-count");
  const empty = document.getElementById("queue-empty");

  function applyFilter(status) {
    let visible = 0;

    for (const request of requests) {
      const matches = status === "all" || request.dataset.requestStatus === status;
      request.hidden = !matches;
      if (matches) visible++;
    }

    for (const filter of filters) {
      filter.setAttribute("aria-pressed", String(filter.dataset.filter === status));
    }

    count.textContent = "Showing " + visible + " fictional request" + (visible === 1 ? "." : "s.");
    empty.hidden = visible !== 0;
  }

  for (const filter of filters) {
    filter.addEventListener("click", () => applyFilter(filter.dataset.filter));
  }

  applyFilter("all");
}());
