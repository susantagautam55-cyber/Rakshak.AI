"use strict";

function createBackendQueuePanel(client, document) {
  const el = id => document.getElementById(id);
  const load = el("loadBackendQueue");
  const next = el("nextBackendQueue");
  const status = el("backendQueueStatus");
  const list = el("backendQueueList");
  const detail = el("backendQueueDetail");
  let cursor = null;
  let busy = false;

  async function showPage(after = null) {
    if (busy) return;
    busy = true;
    load.disabled = true;
    next.disabled = true;
    list.replaceChildren();
    detail.textContent = "";
    status.textContent = "Loading synthetic queue...";
    try {
      const page = await client.list({ after });
      cursor = page.nextCursor;
      status.textContent = "Synthetic notifications: " + page.items.length;
      for (const item of page.items) {
        const li = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = item.messageId + " — " + item.deliveryState;
        button.addEventListener("click", async () => {
          if (busy) return;
          busy = true;
          load.disabled = true;
          next.disabled = true;
          detail.textContent = "Loading notification...";
          try {
            const result = await client.detail(item.key);
            detail.textContent = result.found
              ? result.item.messageId + ": " + result.item.deliveryState +
                "; attempts: " + result.item.attempt + "; history entries: " + result.item.history.length
              : "Notification not found.";
          } catch {
            detail.textContent = "Could not load notification.";
          } finally {
            busy = false;
            load.disabled = false;
            next.disabled = cursor === null;
          }
        });
        li.append(button);
        list.append(li);
      }
    } catch {
      cursor = null;
      status.textContent = "Backend preview unavailable. Start the local synthetic preview first.";
    } finally {
      busy = false;
      load.disabled = false;
      next.disabled = cursor === null;
    }
  }

  load.addEventListener("click", () => showPage());
  next.addEventListener("click", () => { if (cursor !== null) return showPage(cursor); });
  return { showPage };
}

if (typeof module === "object" && module.exports) module.exports = { createBackendQueuePanel };
else if (globalThis.RakshakCoordinatorBrowserClient) {
  const client = globalThis.RakshakCoordinatorBrowserClient.createCoordinatorBrowserClient(globalThis.fetch.bind(globalThis));
  createBackendQueuePanel(client, document);
}
