"use strict";

const { parseCommand, runCommand } = require("./review-workflow");

async function main() {
  const args = process.argv.slice(2);
  parseCommand(args);
  if (!process.env.SYNTHETIC_DATABASE_URL) throw new Error("Set SYNTHETIC_DATABASE_URL for a disposable database");
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.SYNTHETIC_DATABASE_URL });
  try {
    const result = await runCommand(pool, args);
    if (result === null) throw new Error("Review not found");
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch(error => {
    process.stderr.write(error.message + "\n");
    process.exitCode = 1;
  });
}
