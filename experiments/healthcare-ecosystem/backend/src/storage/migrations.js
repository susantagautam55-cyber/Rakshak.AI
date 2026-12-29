import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const migrations = [
  "001_foundation.sql",
  "002_notifications.sql",
  "003_notification_reads.sql",
  "004_public_content.sql",
  "005_person_access_status.sql",
  "006_application_sessions.sql",
  "007_rate_limit_buckets.sql",
  "008_audit_outbox.sql"
];

export async function applyMigrations(pool) {
  const files = await Promise.all(migrations.map(async name => {
    const sql = await readFile(new URL(`../../migrations/${name}`, import.meta.url), "utf8");
    return { name, sql, checksum: createHash("sha256").update(sql).digest("hex") };
  }));
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(741026, 1)");
    await client.query(`CREATE TABLE IF NOT EXISTS public.rakshak_migration (
      name text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query("SELECT name, checksum FROM public.rakshak_migration ORDER BY name");
    if (rows.length > files.length) throw new Error("UNKNOWN_MIGRATION");
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].name !== files[i].name) throw new Error("MIGRATION_ORDER_MISMATCH");
      if (rows[i].checksum !== files[i].checksum) throw new Error("MIGRATION_CHECKSUM_MISMATCH");
    }
    const applied = [];
    for (const file of files.slice(rows.length)) {
      await client.query(file.sql);
      await client.query("INSERT INTO public.rakshak_migration (name, checksum) VALUES ($1, $2)", [file.name, file.checksum]);
      applied.push(file.name);
    }
    await client.query("COMMIT");
    return applied;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
