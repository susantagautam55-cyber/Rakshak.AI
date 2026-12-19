// Local smoke test: synthetic database, no external services.
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");

async function availablePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  return port;
}

test("health demo serves its API and frontend", { timeout: 20000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rakshak-health-"));
  const port = await availablePort();
  const child = spawn(process.execPath, [path.join(__dirname, "../server.js")], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: String(port),
      DB_PATH: path.join(dir, "test.sqlite"), APP_MODE: "synthetic_demo" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  child.stdout.on("data", chunk => { output += chunk; });
  child.stderr.on("data", chunk => { output += chunk; });
  const exited = new Promise(resolve => child.once("close", resolve));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + port;
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error("Server exited: " + output);
    try {
      const res = await fetch(base + "/api/v1/health");
      if (res.ok) {
        const body = await res.json();
        assert.equal(body.ok, true);
        assert.equal(body.data.is_simulated, true);
        ready = true;
        break;
      }
    } catch (err) {
      if (err.code === "ERR_ASSERTION") throw err;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, "Server did not become ready: " + output);
  const page = await fetch(base + "/");
  assert.equal(page.status, 200);
  assert.ok((page.headers.get("content-type") || "").includes("text/html"));
  assert.match(await page.text(), /<html/i);
  const script = await fetch(base + "/js/api.js");
  assert.equal(script.status, 200);
  assert.match(await script.text(), /apiRequest/);
});
