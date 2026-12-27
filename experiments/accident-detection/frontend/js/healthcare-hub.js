"use strict";

(function initializeHealthcareHub() {
  const store = globalThis.RakshakCareHub;
  if (!store) return;

  const state = store.createEmptyState();
  const summary = store.summarize(state);

  document.querySelectorAll("[data-count]").forEach(node => {
    const key = node.getAttribute("data-count");
    node.textContent = String(summary[key] || 0);
  });

  const noticeList = document.getElementById("notice-list");
  const noticeEmpty = document.getElementById("notice-empty");
  if (noticeList && noticeEmpty) {
    noticeList.replaceChildren();
    if (state.notices.length === 0) {
      noticeEmpty.hidden = false;
    } else {
      noticeEmpty.hidden = true;
      for (const notice of state.notices) {
        const item = document.createElement("li");
        const title = document.createElement("strong");
        title.textContent = notice.title || "";
        const detail = document.createElement("p");
        detail.textContent = notice.detail || "";
        item.append(title, detail);
        noticeList.append(item);
      }
    }
  }

  const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
  const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));

  function activateTab(tab) {
    for (const item of tabs) {
      const selected = item === tab;
      item.classList.toggle("active", selected);
      item.setAttribute("aria-selected", String(selected));
      item.tabIndex = selected ? 0 : -1;
    }
    for (const panel of panels) {
      panel.hidden = panel.id !== tab.getAttribute("aria-controls");
    }
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => activateTab(tab));
    tab.addEventListener("keydown", event => {
      const index = tabs.indexOf(tab);
      let next = null;
      if (event.key === "ArrowRight") next = tabs[(index + 1) % tabs.length];
      if (event.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length];
      if (event.key === "Home") next = tabs[0];
      if (event.key === "End") next = tabs[tabs.length - 1];
      if (next) {
        event.preventDefault();
        activateTab(next);
        next.focus();
      }
    });
  }

  document.querySelectorAll("[data-tab-target]").forEach(button => {
    button.addEventListener("click", () => {
      const target = document.getElementById(button.getAttribute("data-tab-target"));
      if (!target) return;
      activateTab(target);
      target.focus();
    });
  });

  if (tabs.length > 0) activateTab(tabs[0]);
}());
