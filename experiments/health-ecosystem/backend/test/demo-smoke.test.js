// Local smoke test: synthetic database, no external services.
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

async function startServer(t, envOverrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rakshak-health-"));
  const child = spawn(process.execPath, [path.join(__dirname, "../server.js")], {
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: "0",
      DB_PATH: path.join(dir, "test.sqlite"),
      APP_MODE: "synthetic_demo",
      ...envOverrides
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });
  const exited = new Promise((resolve) => child.once("close", resolve));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const port = await new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      child.stdout.off("data", onData);
      child.off("close", onClose);
    };
    const onData = () => {
      const match = output.match(/listening on http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        cleanup();
        resolve(Number(match[1]));
      }
    };
    const onClose = (code) => {
      cleanup();
      reject(new Error(`Server exited (${code}) before ready: ${output}`));
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Server did not become ready: " + output));
    }, 30000);
    child.stdout.on("data", onData);
    child.once("close", onClose);
    onData();
  });

  return { base: `http://127.0.0.1:${port}`, output: () => output };
}

test("health demo serves its API and frontend", { timeout: 40000 }, async (t) => {
  const { base } = await startServer(t);
  const health = await fetch(base + "/api/v1/health");
  assert.equal(health.status, 200);
  const body = await health.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.is_simulated, true);
  const page = await fetch(base + "/");
  assert.equal(page.status, 200);
  assert.ok((page.headers.get("content-type") || "").includes("text/html"));
  assert.match(await page.text(), /<html/i);
  const script = await fetch(base + "/js/api.js");
  assert.equal(script.status, 200);
  assert.match(await script.text(), /apiRequest/);
});

test("CORS allowlist reads CORS_ALLOWED_ORIGINS", { timeout: 40000 }, async (t) => {
  const { base } = await startServer(t, { CORS_ALLOWED_ORIGINS: "http://allowed.example" });

  const allowed = await fetch(base + "/api/v1/health", {
    headers: { Origin: "http://allowed.example" }
  });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://allowed.example");

  const denied = await fetch(base + "/api/v1/health", {
    headers: { Origin: "http://denied.example" }
  });
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
});

test("ALLOW_PUBLIC_REGISTER=false disables public registration", { timeout: 40000 }, async (t) => {
  const { base } = await startServer(t, { ALLOW_PUBLIC_REGISTER: "false" });
  const response = await fetch(base + "/api/v1/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "new.patient@example.test",
      password: "correct-horse-battery",
      display_name: "Test Patient"
    })
  });
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /disabled/i);
});

test("public registration is enabled by default", { timeout: 40000 }, async (t) => {
  const { base } = await startServer(t);
  const response = await fetch(base + "/api/v1/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "new.patient@example.test",
      password: "correct-horse-battery",
      display_name: "Test Patient"
    })
  });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.role, "patient");
  assert.equal(body.data.is_simulated, true);
});
