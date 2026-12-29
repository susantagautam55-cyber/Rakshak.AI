import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

export const DOMAIN_MIGRATIONS = Object.freeze({
  identity: Object.freeze(["001_identity.sql", "002_security.sql", "003_audit_outbox.sql"]),
  organisation: Object.freeze(["001_organisation.sql", "002_security.sql"]),
  blood: Object.freeze(["001_blood.sql", "002_security.sql", "003_audit_outbox.sql"]),
  notification: Object.freeze(["001_notification.sql", "002_security.sql", "003_audit_outbox.sql"])
});

function assertDomain(domain) {
  if (!Object.hasOwn(DOMAIN_MIGRATIONS, domain)) throw new Error("UNKNOWN_DATABASE_DOMAIN");
}

export async function applyDomainMigrations(pool, domain) {
  assertDomain(domain);
  if (!pool || typeof pool.connect !== "function") throw new Error("INVALID_DATABASE_POOL");

  const names = DOMAIN_MIGRATIONS[domain];
  const files = await Promise.all(names.map(async name => {
    const sql = await readFile(
      new URL("../../migrations/" + domain + "/" + name, import.meta.url),
      "utf8"
    );
    return { name, sql, checksum: createHash("sha256").update(sql).digest("hex") };
  }));

  const client = await pool.connect();
  let started = false;
  try {
    await client.query("BEGIN");
    started = true;
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      "rakshak.domain.migrations." + domain
    ]);
    await client.query("CREATE TABLE IF NOT EXISTS public.rakshak_domain_migration (" +
      "domain_name text NOT NULL, name text NOT NULL, checksum text NOT NULL, " +
      "applied_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (domain_name, name))");

    const appliedRows = await client.query(
      "SELECT name, checksum FROM public.rakshak_domain_migration " +
      "WHERE domain_name = $1 ORDER BY name",
      [domain]
    );
    const rows = appliedRows.rows ?? [];
    if (rows.length > files.length) throw new Error("UNKNOWN_DOMAIN_MIGRATION");
    for (let index = 0; index < rows.length; index++) {
      if (rows[index].name !== files[index].name) {
        throw new Error("DOMAIN_MIGRATION_ORDER_MISMATCH");
      }
      if (rows[index].checksum !== files[index].checksum) {
        throw new Error("DOMAIN_MIGRATION_CHECKSUM_MISMATCH");
      }
    }

    const completed = [];
    for (const file of files.slice(rows.length)) {
      await client.query(file.sql);
      await client.query(
        "INSERT INTO public.rakshak_domain_migration " +
        "(domain_name, name, checksum) VALUES ($1, $2, $3)",
        [domain, file.name, file.checksum]
      );
      completed.push(file.name);
    }
    await client.query("COMMIT");
    started = false;
    return completed;
  } catch (error) {
    if (started) {
      try { await client.query("ROLLBACK"); } catch {}
    }
    throw error;
  } finally {
    await client.release();
  }
}

export async function applyAllDomainMigrations(pools) {
  if (!pools || typeof pools !== "object") throw new Error("INVALID_DOMAIN_POOLS");
  const result = {};
  for (const domain of Object.keys(DOMAIN_MIGRATIONS)) {
    result[domain] = await applyDomainMigrations(pools[domain], domain);
  }
  return Object.freeze(result);
}
