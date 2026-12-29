import { submitRequest } from "./requests.js";
import { listPatientRequests } from "./list-patient-requests.js";
import { getPatientRequest } from "./get-request.js";
import { requestHistory } from "./request-history.js";
import { listFacilities, listBloodServices } from "../directory/participating.js";
import { createRequestContextPool } from "../storage/request-context-pool.js";

function requirePersonId(personId) {
  if (typeof personId !== "string" || !personId.trim()) throw new Error("INVALID_PERSON");
}

export function createPatientBloodService(pool) {
  if (!pool || typeof pool.query !== "function") throw new Error("INVALID_DATABASE_POOL");

  return {
    async directory() {
      const [facilities, bloodServices] = await Promise.all([
        listFacilities(pool),
        listBloodServices(pool)
      ]);
      return { facilities, bloodServices };
    },

    async submit(personId, input) {
      requirePersonId(personId);
      const scopedPool = typeof pool.connect === "function"
        ? createRequestContextPool(pool, { personId }) : pool;
      return submitRequest(scopedPool, personId, input);
    },

    async list(personId, limit = 25, before = null) {
      requirePersonId(personId);
      const scopedPool = typeof pool.connect === "function"
        ? createRequestContextPool(pool, { personId }) : pool;
      return listPatientRequests(scopedPool, personId, limit, before);
    },

    async detail(personId, requestId) {
      requirePersonId(personId);
      const scopedPool = typeof pool.connect === "function"
        ? createRequestContextPool(pool, { personId }) : pool;
      const request = await getPatientRequest(scopedPool, requestId, personId);
      if (!request) return null;
      const history = await requestHistory(scopedPool, requestId);
      return { request, history };
    }
  };
}
