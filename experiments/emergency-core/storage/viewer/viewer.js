"use strict";

const fileInput = document.getElementById("file");
const message = document.getElementById("message");
const items = document.getElementById("items");
const details = document.getElementById("details");
let currentLoad = 0;

function reset() {
  items.replaceChildren();
  details.textContent = "Select a review.";
}

function render(records) {
  const rows = Array.isArray(records) ? records : [records];
  if (!rows.every(row => row && typeof row === "object" && !Array.isArray(row) &&
      typeof row.id === "string" && /^[1-9][0-9]*$/.test(row.id) &&
      ["pending", "approved", "rejected"].includes(row.status))) {
    throw new Error("Expected review records from the CLI.");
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
  if (file.size > 2 * 1024 * 1024) { message.textContent = "File exceeds 2 MB."; return; }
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
