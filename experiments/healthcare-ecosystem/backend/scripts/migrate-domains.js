import pg from "pg";
import { createDomainPools, closeDomainPools } from "../src/storage/domain-pools.js";
import { applyAllDomainMigrations } from "../src/storage/domain-migrations.js";

const pools = createDomainPools({
  PoolClass: pg.Pool,
  urlSuffix: "MIGRATION_DATABASE_URL",
  poolOptions: { max: 1, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 }
});

try {
  const applied = await applyAllDomainMigrations(pools);
  for (const [domain, migrations] of Object.entries(applied)) {
    process.stdout.write(domain + ": " +
      (migrations.length ? migrations.join(", ") : "up to date") + "\n");
  }
} finally {
  await closeDomainPools(pools);
}
