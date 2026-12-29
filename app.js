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

const updateDialog = document.querySelector("#update-detail");

if (updateDialog) {
  const closeUpdate = document.querySelector("#close-update");
  const updateTitle = document.querySelector("#update-title");
  const updateDate = document.querySelector("#update-date");
  const updateBody = document.querySelector("#update-body");
  let selectedUpdate = 0;

  closeUpdate.addEventListener("click", () => updateDialog.close());
  updateDialog.addEventListener("close", () => { selectedUpdate++; });

  async function openUpdate(category, id) {
    const selection = ++selectedUpdate;
    updateTitle.textContent = "Loading...";
    updateDate.textContent = "";
    updateBody.textContent = "";
    if (!updateDialog.open) updateDialog.showModal();
    try {
      const response = await fetch("/api/public/" + category + "/" + encodeURIComponent(id));
      if (!response.ok) throw new Error("UPDATE_UNAVAILABLE");
      const { post } = await response.json();
      if (selection !== selectedUpdate) return;
      updateTitle.textContent = post.title;
      updateDate.textContent = post.published_at ? new Date(post.published_at).toLocaleDateString() : "";
      updateBody.textContent = post.body;
    } catch {
      if (selection !== selectedUpdate) return;
      updateTitle.textContent = "Update unavailable";
      updateBody.textContent = "Please try again later.";
    }
  }

  async function loadUpdates(category) {
    const status = document.querySelector("#" + category + "-status");
    const list = document.querySelector("#" + category + "-list");
    try {
      const response = await fetch("/api/public/" + category);
      if (!response.ok) throw new Error("UPDATES_UNAVAILABLE");
      const { posts } = await response.json();
      list.replaceChildren();
      for (const post of posts) {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = post.title;
        button.addEventListener("click", () => openUpdate(category, post.id));
        item.appendChild(button);
        list.appendChild(item);
      }
      status.textContent = posts.length ? "" : "No published updates.";
    } catch {
      status.textContent = "Updates are currently unavailable.";
    }
  }

  loadUpdates("news");
  loadUpdates("notices");
}

const workspaceProfile = document.querySelector("#workspace-profile");
const workspaceSelect = document.querySelector("#workspace-select");
const workspaceName = document.querySelector("#workspace-name");
const workspaceStatus = document.querySelector("#workspace-status");

if (workspaceProfile && workspaceSelect && workspaceName && workspaceStatus) {
  const workspaceDefinitions = {
    patient: {
      label: "Patient",
      description: "Your personal healthcare services and request history.",
      items: ["Blood coordination requests", "Request history", "Notifications", "Appointments (planned)", "Provider directory (planned)"]
    },
    doctor: {
      label: "Doctor",
      description: "Your professional workspace for approved clinical coordination.",
      items: ["Assigned professional requests", "Notifications", "Appointment management (planned)", "Switch to patient services"]
    },
    hospital: {
      label: "Hospital",
      description: "Your hospital workspace for facility and request coordination.",
      items: ["Hospital coordination requests", "Notifications", "Facility information (planned)"]
    },
    ambulance: {
      label: "Ambulance",
      description: "Your coordination workspace for assigned tasks.",
      items: ["Assigned coordination tasks", "Notifications", "Availability management (planned)"]
    },
    blood_coordination: {
      label: "Blood coordination",
      description: "Your organisation's workspace for coordinating blood requests.",
      items: ["Incoming blood requests", "Acknowledge requests", "Update coordination status", "Notifications"]
    },
    pharmacy: {
      label: "Medical store",
      description: "Your workspace for a verified medical store listing and future coordination.",
      items: ["Store listing (planned)", "Medicine coordination (planned)", "Notifications"]
    }
  };

  const workspacePreviewLinks = {
    patient: [
      { label: "Patient care overview", href: "/experiments/accident-detection/frontend/patient-pov.html" },
      { label: "Blood request preview", href: "/experiments/accident-detection/frontend/blood-coordination.html" }
    ],
    doctor: [
      { label: "Doctor workspace preview", href: "/experiments/accident-detection/frontend/doctor-pov.html" }
    ],
    hospital: [
      { label: "Hospital workspace preview", href: "/experiments/accident-detection/frontend/hospital-pov.html" }
    ],
    ambulance: [
      { label: "Ambulance workspace preview", href: "/experiments/accident-detection/frontend/responder-pov.html" }
    ],
    blood_coordination: [
      { label: "Blood coordination preview", href: "/experiments/accident-detection/frontend/blood-coordination.html" }
    ],
    pharmacy: [
      { label: "Medical store workspace preview", href: "/experiments/accident-detection/frontend/pharmacy-pov.html" }
    ]
  };

  let workspaceLoad = 0;

  function renderWorkspace() {
    const definition = workspaceDefinitions[workspaceSelect.value];
    if (!definition) return;
    const name = workspaceName.value.trim() || "User";
    document.querySelector("#workspace-welcome").textContent = "Welcome, " + name;
    document.querySelector("#workspace-description").textContent = definition.description;
    const menu = document.querySelector("#workspace-menu");
    menu.replaceChildren();
    for (const item of definition.items) {
      const entry = document.createElement("li");
      entry.textContent = item;
      menu.appendChild(entry);
    }
    for (const item of workspacePreviewLinks[workspaceSelect.value] || []) {
      const entry = document.createElement("li");
      const link = document.createElement("a");
      link.href = item.href;
      link.textContent = item.label;
      entry.appendChild(link);
      menu.appendChild(entry);
    }
  }

  async function loadAccountWorkspaces() {
    const selection = ++workspaceLoad;
    workspaceSelect.disabled = true;
    workspaceStatus.textContent = "Loading sample workspaces...";
    workspaceSelect.replaceChildren();

    try {
      const profile = encodeURIComponent(workspaceProfile.value);
      const response = await fetch("/api/public/workspace-preview/" + profile);
      if (!response.ok) throw new Error("WORKSPACE_PREVIEW_UNAVAILABLE");
      const { workspaces } = await response.json();
      if (selection !== workspaceLoad) return;
      if (!Array.isArray(workspaces) || workspaces.length === 0) {
        throw new Error("WORKSPACE_PREVIEW_EMPTY");
      }

      const available = workspaces
        .map(workspace => workspaceDefinitions[workspace.type] ? workspace.type : null)
        .filter(Boolean);
      if (available.length === 0) throw new Error("WORKSPACE_PREVIEW_EMPTY");

      for (const type of available) {
        const definition = workspaceDefinitions[type];
        const option = document.createElement("option");
        option.value = type;
        option.textContent = definition.label;
        workspaceSelect.appendChild(option);
      }
      workspaceSelect.value = available[0];
      workspaceSelect.disabled = available.length < 2;
      workspaceStatus.textContent = available.length + " sample workspace" + (available.length === 1 ? "" : "s") + " available.";
      renderWorkspace();
    } catch {
      if (selection !== workspaceLoad) return;
      workspaceSelect.replaceChildren();
      workspaceSelect.disabled = true;
      workspaceStatus.textContent = "Workspace preview is unavailable. Start the local healthcare server to load sample workspaces.";
      document.querySelector("#workspace-description").textContent = "";
      document.querySelector("#workspace-menu").replaceChildren();
    }
  }

  workspaceProfile.addEventListener("change", loadAccountWorkspaces);
  workspaceSelect.addEventListener("change", renderWorkspace);
  workspaceName.addEventListener("input", renderWorkspace);
  loadAccountWorkspaces();
}
