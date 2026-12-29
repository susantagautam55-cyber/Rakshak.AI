import test from "node:test";
import assert from "node:assert/strict";
import { createPublicServer } from "../src/http/public-server.js";

function assertSecurityHeaders(response) {
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(response.headers.get("permissions-policy"), "camera=(), microphone=(), geolocation=()");
  assert.equal(response.headers.get("cross-origin-opener-policy"), "same-origin");
}

test("public HTTP server returns JSON and handles query failures", async () => {
  let fail = false;
  const server = createPublicServer({ async query() {
    if (fail) throw new Error("DATABASE_FAILED");
    return { rows: [{ title: "Fictional news" }] };
  } });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    const response = await fetch(base + "/api/public/news");
    assert.equal(response.status, 200);
    assertSecurityHeaders(response);
    assert.match(response.headers.get("content-type"), /application\/json/);
    assert.equal((await response.json()).posts[0].title, "Fictional news");
    fail = true;
    const failed = await fetch(base + "/api/public/news");
    assert.equal(failed.status, 500);
    assertSecurityHeaders(failed);
    assert.deepEqual(await failed.json(), { error: "INTERNAL_ERROR" });
    const missing = await fetch(base + "/missing");
    assert.equal(missing.status, 404);
    assertSecurityHeaders(missing);
    const unsupported = await fetch(base + "/api/public/news", { method: "POST" });
    assert.equal(unsupported.status, 405);
    assertSecurityHeaders(unsupported);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("local landing page and its assets are served", async () => {
  const server = createPublicServer({ async query() { return { rows: [] }; } });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    const page = await fetch(base + "/");
    assert.equal(page.status, 200);
    assertSecurityHeaders(page);
    assert.match(await page.text(), /News and notices/);
    for (const path of ["/app.js", "/styles.css", "/favicon.svg"]) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200);
      assertSecurityHeaders(response);
    }
    const carePages = [
      "/experiments/accident-detection/frontend/healthcare-hub.html",
      "/experiments/accident-detection/frontend/patient-pov.html",
      "/experiments/accident-detection/frontend/doctor-pov.html",
      "/experiments/accident-detection/frontend/hospital-pov.html",
      "/experiments/accident-detection/frontend/responder-pov.html",
      "/experiments/accident-detection/frontend/pharmacy-pov.html",
      "/experiments/accident-detection/frontend/blood-coordination.html"
    ];
    for (const path of carePages) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200, path);
      assertSecurityHeaders(response);
      assert.match(response.headers.get("content-type"), /text\/html/);
      if (path.endsWith("/patient-pov.html")) {
        const html = await response.text();
        assert.match(html, /href="\.\/blood-coordination\.html"/);
        assert.match(html, /href="\.\/care-portal\.html"/);
        assert.match(html, /do not use a signed-in account/i);
      }
      if (path.endsWith("/hospital-pov.html")) {
        const html = await response.text();
        assert.match(html, /Sample District Hospital/);
        assert.match(html, /Fictional workspace preview/);
        assert.match(html, /BR-SAMPLE-1001/);
        assert.match(html, /data-request-status="coordinating"/);
        assert.match(html, /data-request-status="ready_for_collection"/);
        assert.match(html, /not connected to a hospital/i);
      }
      if (path.endsWith("/blood-coordination.html")) {
        const html = await response.text();
        assert.match(html, /id="sourceFacility"/);
        assert.match(html, /id="receivingOrganization"/);
        assert.match(html, /not a live blood service/i);
        assert.match(html, /Request origin and destination/);
        assert.match(html, /id="organizationOverview" hidden/);
        assert.match(html, /id="dutyRoster"/);
        assert.match(html, /id="patientRequestSource"/);
        assert.match(html, /id="patientRequestPicker"/);
        assert.match(html, /id="startCoordination"/);
        assert.match(html, /Mark ready for collection/);
        assert.match(html, /Your requests/);
        const script = await fetch(base + "/experiments/accident-detection/frontend/js/blood-coordination.js");
        const scriptText = await script.text();
        assert.match(scriptText, /Ready for collection/);
        assert.match(scriptText, /Coordination underway/);
        assert.match(scriptText, /beginBloodCoordination/);
        assert.match(scriptText, /markReadyForCollection/);
        assert.match(scriptText, /does not confirm that a transfusion occurred/);
        assert.match(scriptText, /a coordinator has accepted the request for follow-up/i);
        assert.match(scriptText, /patientRequestPicker/);
        assert.match(scriptText, /patientRequests = \[\.\.\.requests\]\.sort/);
        assert.match(scriptText, /element\("patientRequestPicker"\)\.addEventListener\("change"/);
      }
    }
    for (const path of [
      "/experiments/accident-detection/frontend/css/healthcare-hub.css",
      "/experiments/accident-detection/frontend/js/healthcare-hub.js",
      "/experiments/accident-detection/frontend/js/hospital-pov.js",
      "/experiments/accident-detection/frontend/js/blood-coordination.js",
      "/experiments/healthcare-ecosystem/care-hub-store.js",
      "/experiments/healthcare-ecosystem/message-contract.js",
      "/experiments/healthcare-ecosystem/blood-request-preview.js",
      "/experiments/healthcare-ecosystem/notification-plan.js",
      "/experiments/healthcare-ecosystem/notification-tracking.js",
      "/experiments/healthcare-ecosystem/notification-queue.js",
      "/experiments/healthcare-ecosystem/staff-roster.js"
    ]) {
      const response = await fetch(base + path);
      assert.equal(response.status, 200, path);
      assertSecurityHeaders(response);
    }
    const news = await fetch(base + "/api/public/news");
    assertSecurityHeaders(news);
    assert.deepEqual(await news.json(), { posts: [] });
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});


test("public server exposes the fictional workspace preview", async () => {
  let databaseCalls = 0;
  const server = createPublicServer({ async query() {
    databaseCalls++;
    throw new Error("UNEXPECTED_DATABASE_QUERY");
  } });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    const response = await fetch(base + "/api/public/workspace-preview/blood_coordination");
    assert.equal(response.status, 200);
    assertSecurityHeaders(response);
    assert.deepEqual(await response.json(), {
      workspaces: [
        { type: "patient" },
        { type: "blood_coordination" }
      ]
    });
    assert.equal(databaseCalls, 0);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
