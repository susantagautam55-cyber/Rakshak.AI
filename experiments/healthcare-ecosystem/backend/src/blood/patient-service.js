import { submitRequest } from "./requests.js";
import { listPatientRequests } from "./list-patient-requests.js";
import { getPatientRequest } from "./get-request.js";
import { requestHistory } from "./request-history.js";
import { listFacilities, listBloodServices } from "../directory/participating.js";
import { createRequestContextPool } from "../storage/request-context-pool.js";

function requirePersonId(personId) {
  if (typeof personId !== "string" || !personId.trim()) throw new Error("INVALID_PERSON");
}

function dependencies(value, options = {}) {
  if (value && typeof value === "object" && value.bloodPool && value.organisationPool) {
    return { bloodPool: value.bloodPool, organisationPool: value.organisationPool };
  }
  return { bloodPool: value, organisationPool: options.organisationPool ?? value };
}

export function createPatientBloodService(value, options = {}) {
  const { bloodPool, organisationPool } = dependencies(value, options);
  if (!bloodPool || typeof bloodPool.query !== "function" ||
      !organisationPool || typeof organisationPool.query !== "function") {
    throw new Error("INVALID_DOMAIN_DATABASE_POOLS");
  }

  return {
    async directory() {
      const [facilities, bloodServices] = await Promise.all([
        listFacilities(organisationPool),
        listBloodServices(organisationPool)
      ]);
      return { facilities, bloodServices };
    },

    async submit(personId, input) {
      requirePersonId(personId);
      const scopedPool = typeof bloodPool.connect === "function"
        ? createRequestContextPool(bloodPool, { personId }) : bloodPool;
      return submitRequest(scopedPool, personId, input, organisationPool);
    },

    async list(personId, limit = 25, before = null) {
      requirePersonId(personId);
      const scopedPool = typeof bloodPool.connect === "function"
        ? createRequestContextPool(bloodPool, { personId }) : bloodPool;
      return listPatientRequests(scopedPool, personId, limit, before);
    },

    async detail(personId, requestId) {
      requirePersonId(personId);
      const scopedPool = typeof bloodPool.connect === "function"
        ? createRequestContextPool(bloodPool, { personId }) : bloodPool;
      const request = await getPatientRequest(scopedPool, requestId, personId);
      if (!request) return null;
      const history = await requestHistory(scopedPool, requestId);
      return { request, history };
    }
  };
}
