"use strict";

const searchForm = document.querySelector(".service-search");
const searchInput = document.querySelector("#service-query");
const searchStatus = document.querySelector("#search-status");
const serviceCards = [...document.querySelectorAll(".service-card")];
const emptyState = document.querySelector("#empty-state");

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();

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
});
