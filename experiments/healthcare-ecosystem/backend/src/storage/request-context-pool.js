const settingByContextKey = Object.freeze({
  personId: "rakshak.person_id",
  organisationId: "rakshak.organisation_id",
  facilityId: "rakshak.facility_id"
});

function contextSettings(context) {
  if (!context || typeof context !== "object" || Array.isArray(context)) {
    throw new Error("INVALID_REQUEST_CONTEXT");
  }
  const settings = [];
  for (const [key, value] of Object.entries(context)) {
    const setting = settingByContextKey[key];
    if (!setting || typeof value !== "string" || !value.trim()) {
      throw new Error("INVALID_REQUEST_CONTEXT");
    }
    settings.push([setting, value.trim()]);
  }
  return settings;
}

async function applyContext(client, settings) {
  for (const [setting, value] of settings) {
    await client.query("SELECT set_config($1, $2, true)", [setting, value]);
  }
}

function isTransactionStart(statement) {
  return typeof statement === "string" && /^BEGIN\\s*;?$/i.test(statement.trim());
}

function isTransactionEnd(statement) {
  return typeof statement === "string" && /^(COMMIT|ROLLBACK)\\s*;?$/i.test(statement.trim());
}

export function createRequestContextPool(pool, context) {
  if (!pool || typeof pool.connect !== "function") {
    throw new Error("INVALID_DATABASE_POOL");
  }
  const settings = contextSettings(context);

  return Object.freeze({
    async query(statement, values) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await applyContext(client, settings);
        const result = await client.query(statement, values);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch {
          error.rollbackFailed = true;
        }
        throw error;
      } finally {
        client.release();
      }
    },

    async connect() {
      const client = await pool.connect();
      let contextApplied = false;
      return {
        async query(statement, values) {
          const result = await client.query(statement, values);
          if (!contextApplied && isTransactionStart(statement)) {
            await applyContext(client, settings);
            contextApplied = true;
          } else if (contextApplied && isTransactionEnd(statement)) {
            contextApplied = false;
          }
          return result;
        },
        release(error) {
          client.release(error);
        }
      };
    }
  });
}
