import pg from "pg";
import { createPublicServer } from "../src/http/public-server.js";

const connectionString = process.env.RAKSHAK_PUBLIC_DATABASE_URL;
if (!connectionString) throw new Error("Set RAKSHAK_PUBLIC_DATABASE_URL for a local development database");
const port = Number(process.env.PORT ?? 3002);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("INVALID_PORT");

const pool = new pg.Pool({ connectionString });
const server = createPublicServer(pool);
server.listen(port, "127.0.0.1", () => {
  console.log("Public content API listening on http://127.0.0.1:" + port);
});

async function stop() {
  server.close(async () => {
    await pool.end();
  });
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
