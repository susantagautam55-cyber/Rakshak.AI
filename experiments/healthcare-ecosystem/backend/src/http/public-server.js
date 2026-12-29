import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createPublicRouter } from "./public-router.js";

const landingFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/favicon.svg", ["favicon.svg", "image/svg+xml"]],
  ["/experiments/accident-detection/frontend/healthcare-hub.html", ["experiments/accident-detection/frontend/healthcare-hub.html", "text/html; charset=utf-8"]],
  ["/experiments/accident-detection/frontend/care-portal.html", ["experiments/accident-detection/frontend/care-portal.html", "text/html; charset=utf-8"]],
  ["/experiments/accident-detection/frontend/patient-pov.html", ["experiments/accident-detection/frontend/patient-pov.html", "text/html; charset=utf-8"]],
  ["/experiments/accident-detection/frontend/doctor-pov.html", ["experiments/accident-detection/frontend/doctor-pov.html", "text/html; charset=utf-8"]],
  ["/experiments/accident-detection/frontend/hospital-pov.html", ["experiments/accident-detection/frontend/hospital-pov.html", "text/html; charset=utf-8"]],
  ["/experiments/accident-detection/frontend/responder-pov.html", ["experiments/accident-detection/frontend/responder-pov.html", "text/html; charset=utf-8"]],
  ["/experiments/accident-detection/frontend/pharmacy-pov.html", ["experiments/accident-detection/frontend/pharmacy-pov.html", "text/html; charset=utf-8"]],
  ["/experiments/accident-detection/frontend/blood-coordination.html", ["experiments/accident-detection/frontend/blood-coordination.html", "text/html; charset=utf-8"]],
  ["/experiments/accident-detection/frontend/css/healthcare-hub.css", ["experiments/accident-detection/frontend/css/healthcare-hub.css", "text/css; charset=utf-8"]],
  ["/experiments/accident-detection/frontend/js/healthcare-hub.js", ["experiments/accident-detection/frontend/js/healthcare-hub.js", "text/javascript; charset=utf-8"]],
  ["/experiments/accident-detection/frontend/js/hospital-pov.js", ["experiments/accident-detection/frontend/js/hospital-pov.js", "text/javascript; charset=utf-8"]],
  ["/experiments/accident-detection/frontend/js/blood-coordination.js", ["experiments/accident-detection/frontend/js/blood-coordination.js", "text/javascript; charset=utf-8"]],
  ["/experiments/healthcare-ecosystem/care-hub-store.js", ["experiments/healthcare-ecosystem/care-hub-store.js", "text/javascript; charset=utf-8"]],
  ["/experiments/healthcare-ecosystem/message-contract.js", ["experiments/healthcare-ecosystem/message-contract.js", "text/javascript; charset=utf-8"]],
  ["/experiments/healthcare-ecosystem/blood-request-preview.js", ["experiments/healthcare-ecosystem/blood-request-preview.js", "text/javascript; charset=utf-8"]],
  ["/experiments/healthcare-ecosystem/notification-plan.js", ["experiments/healthcare-ecosystem/notification-plan.js", "text/javascript; charset=utf-8"]],
  ["/experiments/healthcare-ecosystem/notification-tracking.js", ["experiments/healthcare-ecosystem/notification-tracking.js", "text/javascript; charset=utf-8"]],
  ["/experiments/healthcare-ecosystem/notification-queue.js", ["experiments/healthcare-ecosystem/notification-queue.js", "text/javascript; charset=utf-8"]],
  ["/experiments/healthcare-ecosystem/staff-roster.js", ["experiments/healthcare-ecosystem/staff-roster.js", "text/javascript; charset=utf-8"]]
]);

const securityHeaders = Object.freeze({
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin"
});

function sendResponse(res, status, contentType, body) {
  res.writeHead(status, {
    ...securityHeaders,
    "Content-Type": contentType
  });
  res.end(body);
}

export function createPublicServer(pool) {
  const route = createPublicRouter(pool);
  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      const asset = landingFiles.get(path);
      if (req.method === "GET" && asset) {
        const content = await readFile(new URL("../../../../../" + asset[0], import.meta.url));
        sendResponse(res, 200, asset[1], content);
        return;
      }
      const result = await route(req.method, req.url);
      sendResponse(res, result.status, "application/json; charset=utf-8", JSON.stringify(result.body));
    } catch {
      sendResponse(res, 500, "application/json; charset=utf-8", JSON.stringify({ error: "INTERNAL_ERROR" }));
    }
  });
}
