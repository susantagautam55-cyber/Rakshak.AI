import pg from "pg";

const bloodRoles = ["patient", "coordinator", "hospital", "outbox"];

function connectionDetails(value, variable) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("MISSING_DATABASE_CONFIGURATION:" + variable);
  }
  let url;
  try { url = new URL(value); } catch {
    throw new Error("INVALID_DATABASE_CONFIGURATION:" + variable);
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
      !url.hostname || !url.pathname || url.pathname === "/") {
    throw new Error("INVALID_DATABASE_CONFIGURATION:" + variable);
  }
  return {
    connectionString: value,
    target: [url.hostname.toLowerCase(), url.port || "5432",
      decodeURIComponent(url.pathname.slice(1))].join(":"),
    username: decodeURIComponent(url.username)
  };
}

function buildPools(connections, PoolClass, poolOptions, namePrefix) {
  const pools = {};
  try {
    for (const [key, connection] of Object.entries(connections)) {
      pools[key] = new PoolClass({
        ...poolOptions,
        connectionString: connection.connectionString,
        application_name: namePrefix + key.replace(/[A-Z]/g, value => "-" + value.toLowerCase())
      });
    }
  } catch (error) {
    for (const pool of Object.values(pools)) Promise.resolve(pool.end()).catch(() => {});
    throw error;
  }
  return Object.freeze(pools);
}

export function createDomainPools({
  env = process.env, PoolClass = pg.Pool, urlSuffix = "DATABASE_URL", poolOptions = {}
} = {}) {
  if (!env || typeof env !== "object" || typeof PoolClass !== "function") {
    throw new Error("INVALID_DOMAIN_DATABASE_CONFIGURATION");
  }

  const variables = {
    identity: "RAKSHAK_IDENTITY_" + urlSuffix,
    organisation: "RAKSHAK_ORGANISATION_" + urlSuffix,
    bloodPatient: "RAKSHAK_BLOOD_PATIENT_" + urlSuffix,
    bloodCoordinator: "RAKSHAK_BLOOD_COORDINATOR_" + urlSuffix,
    bloodHospital: "RAKSHAK_BLOOD_HOSPITAL_" + urlSuffix,
    bloodOutbox: "RAKSHAK_BLOOD_OUTBOX_" + urlSuffix,
    notificationRecipient: "RAKSHAK_NOTIFICATION_RECIPIENT_" + urlSuffix,
    notificationWorker: "RAKSHAK_NOTIFICATION_WORKER_" + urlSuffix
  };
  const connections = Object.fromEntries(Object.entries(variables).map(([key, variable]) => [
    key, connectionDetails(env[variable], variable)
  ]));

  const domainTargets = [
    connections.identity.target,
    connections.organisation.target,
    connections.bloodPatient.target,
    connections.notificationWorker.target
  ];
  if (new Set(domainTargets).size !== domainTargets.length) {
    throw new Error("DOMAIN_DATABASES_MUST_BE_DISTINCT");
  }

  const bloodTarget = connections.bloodPatient.target;
  const bloodUsers = [];
  for (const key of [
    "bloodPatient", "bloodCoordinator", "bloodHospital", "bloodOutbox"
  ]) {
    const connection = connections[key];
    if (connection.target !== bloodTarget) throw new Error("BLOOD_RUNTIME_DATABASE_MISMATCH");
    if (!connection.username) throw new Error("RUNTIME_USERNAME_REQUIRED:" + key);
    bloodUsers.push(connection.username);
  }
  if (new Set(bloodUsers).size !== bloodUsers.length) {
    throw new Error("BLOOD_RUNTIME_LOGINS_MUST_BE_DISTINCT");
  }

  const notificationTarget = connections.notificationWorker.target;
  const notificationUsers = ["notificationRecipient", "notificationWorker"].map(key => {
    const connection = connections[key];
    if (connection.target !== notificationTarget) {
      throw new Error("NOTIFICATION_RUNTIME_DATABASE_MISMATCH");
    }
    if (!connection.username) throw new Error("RUNTIME_USERNAME_REQUIRED:" + key);
    return connection.username;
  });
  if (new Set(notificationUsers).size !== notificationUsers.length) {
    throw new Error("NOTIFICATION_RUNTIME_LOGINS_MUST_BE_DISTINCT");
  }

  const allRuntimeUsers = Object.values(connections).map(connection => connection.username);
  if (allRuntimeUsers.some(username => !username) ||
      new Set(allRuntimeUsers).size !== allRuntimeUsers.length) {
    throw new Error("ALL_RUNTIME_LOGINS_MUST_BE_DISTINCT");
  }

  return buildPools(connections, PoolClass, poolOptions, "rakshak-");
}

export function createMigrationPools({
  env = process.env, PoolClass = pg.Pool, urlSuffix = "MIGRATION_DATABASE_URL", poolOptions = {}
} = {}) {
  if (!env || typeof env !== "object" || typeof PoolClass !== "function") {
    throw new Error("INVALID_MIGRATION_DATABASE_CONFIGURATION");
  }
  const domains = ["identity", "organisation", "blood", "notification"];
  const connections = Object.fromEntries(domains.map(domain => {
    const variable = "RAKSHAK_" + domain.toUpperCase() + "_" + urlSuffix;
    return [domain, connectionDetails(env[variable], variable)];
  }));
  if (new Set(domains.map(domain => connections[domain].target)).size !== domains.length) {
    throw new Error("DOMAIN_DATABASES_MUST_BE_DISTINCT");
  }
  const migrationUsers = domains.map(domain => connections[domain].username);
  if (migrationUsers.some(username => !username) ||
      new Set(migrationUsers).size !== migrationUsers.length) {
    throw new Error("MIGRATION_LOGINS_MUST_BE_DISTINCT");
  }
  return buildPools(connections, PoolClass, poolOptions, "rakshak-migrations-");
}

export async function closeDomainPools(pools) {
  if (!pools || typeof pools !== "object" || Object.keys(pools).length === 0) {
    throw new Error("INVALID_DOMAIN_POOLS");
  }
  const results = await Promise.allSettled(Object.values(pools).map(pool => {
    if (!pool || typeof pool.end !== "function") throw new Error("INVALID_DOMAIN_POOL");
    return pool.end();
  }));
  const failures = results.filter(result => result.status === "rejected");
  if (failures.length) {
    throw new AggregateError(failures.map(result => result.reason),
      "DOMAIN_DATABASE_SHUTDOWN_FAILED");
  }
}
