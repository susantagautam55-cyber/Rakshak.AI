import pg from "pg";

const domains = ["identity", "organisation", "blood"];

function connectionDetails(value, variable) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("MISSING_DATABASE_CONFIGURATION:" + variable);
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("INVALID_DATABASE_CONFIGURATION:" + variable);
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
      !url.hostname || !url.pathname || url.pathname === "/") {
    throw new Error("INVALID_DATABASE_CONFIGURATION:" + variable);
  }
  return {
    connectionString: value,
    target: [url.hostname.toLowerCase(), url.port || "5432",
      decodeURIComponent(url.pathname.slice(1))].join(":")
  };
}

export function createDomainPools({
  env = process.env,
  PoolClass = pg.Pool,
  urlSuffix = "DATABASE_URL",
  poolOptions = {}
} = {}) {
  if (!env || typeof env !== "object" || typeof PoolClass !== "function") {
    throw new Error("INVALID_DOMAIN_DATABASE_CONFIGURATION");
  }
  const connections = Object.fromEntries(domains.map(domain => {
    const variable = "RAKSHAK_" + domain.toUpperCase() + "_" + urlSuffix;
    return [domain, connectionDetails(env[variable], variable)];
  }));
  const targets = domains.map(domain => connections[domain].target);
  if (new Set(targets).size !== domains.length) {
    throw new Error("DOMAIN_DATABASES_MUST_BE_DISTINCT");
  }

  const pools = {};
  try {
    for (const domain of domains) {
      pools[domain] = new PoolClass({
        ...poolOptions,
        connectionString: connections[domain].connectionString,
        application_name: "rakshak-" + domain
      });
    }
  } catch (error) {
    for (const pool of Object.values(pools)) {
      Promise.resolve(pool.end()).catch(() => {});
    }
    throw error;
  }
  return Object.freeze(pools);
}

export async function closeDomainPools(pools) {
  if (!pools || typeof pools !== "object") throw new Error("INVALID_DOMAIN_POOLS");
  const results = await Promise.allSettled(domains.map(domain => {
    const pool = pools[domain];
    if (!pool || typeof pool.end !== "function") {
      throw new Error("INVALID_DOMAIN_POOL:" + domain);
    }
    return pool.end();
  }));
  const failures = results.filter(result => result.status === "rejected");
  if (failures.length) {
    throw new AggregateError(failures.map(result => result.reason),
      "DOMAIN_DATABASE_SHUTDOWN_FAILED");
  }
}
