"use strict";

const fileInput = document.getElementById("file");
const message = document.getElementById("message");
const items = document.getElementById("items");
const details = document.getElementById("details");
const maxFileSize = 2 * 1024 * 1024;
const maxReviews = 1000;
let currentLoad = 0;

function reset() {
  items.replaceChildren();
  details.textContent = "Select a review.";
}

function render(records) {
  const rows = Array.isArray(records) ? records : [records];
  if (rows.length > maxReviews) throw new Error("Export contains too many reviews.");
  const ids = new Set();
  if (!rows.every(row => {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        typeof row.id !== "string" || !/^[1-9][0-9]*$/.test(row.id) ||
        !["pending", "approved", "rejected"].includes(row.status) || ids.has(row.id)) return false;
    ids.add(row.id);
    return true;
  })) {
    throw new Error("Expected review records with unique IDs and valid statuses.");
  }
  if (rows.length === 0) {
    message.textContent = "No reviews in this export.";
    return;
  }
  for (const row of rows) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Review " + row.id + " — " + row.status;
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      for (const other of items.querySelectorAll("button")) other.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      details.textContent = JSON.stringify(row, null, 2);
    });
    items.appendChild(button);
  }
  message.textContent = rows.length + " review(s) loaded. List exports contain summary fields only.";
}

fileInput.addEventListener("change", async () => {
  const load = ++currentLoad;
  reset();
  const file = fileInput.files[0];
  if (!file) { message.textContent = "No file selected."; return; }
  if (file.size > maxFileSize) { message.textContent = "File exceeds 2 MB."; return; }
  try {
    const data = JSON.parse(await file.text());
    if (load !== currentLoad) return;
    render(data);
  } catch (error) {
    if (load !== currentLoad) return;
    reset();
    message.textContent = "Unable to load review JSON: " + error.message;
  }
});
