"use strict";

const searchForm = document.querySelector(".service-search");
const searchInput = document.querySelector("#service-query");
const searchStatus = document.querySelector("#search-status");
const serviceCards = [...document.querySelectorAll(".service-card")];
const emptyState = document.querySelector("#empty-state");

function filterServiceCards() {
  const query = searchInput.value.trim().toLocaleLowerCase();
  let visibleCount = 0;

  for (const card of serviceCards) {
    const searchableText = `${card.dataset.search} ${card.textContent}`.toLocaleLowerCase();
    const isMatch = query === "" || searchableText.includes(query);
    card.hidden = !isMatch;
    visibleCount += Number(isMatch);
  }

  emptyState.hidden = visibleCount > 0;
  searchStatus.textContent = query
    ? `${visibleCount} planned care option${visibleCount === 1 ? "" : "s"} found. This prototype does not provide services.`
    : "Search the planned care options below.";
}

if (searchForm && searchInput) {
  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    filterServiceCards();
  });

  searchInput.addEventListener("input", () => {
    if (searchInput.value.trim() === "") {
      filterServiceCards();
    }
  });
}

const refillForm = document.querySelector("#refill-form");
const refillResult = document.querySelector("#refill-result");
const prescriptionSelect = document.querySelector("#demo-prescription");
const areaSelect = document.querySelector("#demo-area");
const resetRefillButton = document.querySelector("#reset-refill");

if (refillForm) {
  refillForm.addEventListener("submit", (event) => {
    event.preventDefault();

    if (!refillForm.reportValidity()) return;

    document.querySelector("#result-prescription").textContent = prescriptionSelect.value;
    document.querySelector("#result-area").textContent = areaSelect.value;
    refillResult.hidden = false;
    document.querySelector("#result-title").focus();
  });

  resetRefillButton.addEventListener("click", () => {
    refillForm.reset();
    refillResult.hidden = true;
    prescriptionSelect.focus();
  });
}
const appointmentForm = document.querySelector("#appointment-form");
const appointmentResult = document.querySelector("#appointment-result");
const clinicSelect = document.querySelector("#demo-clinic");
const slotSelect = document.querySelector("#demo-slot");
const resetAppointmentButton = document.querySelector("#reset-appointment");

if (appointmentForm) {
  appointmentForm.addEventListener("submit", (event) => {
    event.preventDefault();

    if (!appointmentForm.reportValidity()) return;

    document.querySelector("#result-clinic").textContent = clinicSelect.value;
    document.querySelector("#result-slot").textContent = slotSelect.value;
    appointmentResult.hidden = false;
    document.querySelector("#appointment-result-title").focus();
  });

  resetAppointmentButton.addEventListener("click", () => {
    appointmentForm.reset();
    appointmentResult.hidden = true;
    clinicSelect.focus();
  });
}