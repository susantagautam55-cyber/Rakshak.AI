import { submitRequest } from "./requests.js";
import { listPatientRequests } from "./list-patient-requests.js";
import { getPatientRequest } from "./get-request.js";
import { requestHistory } from "./request-history.js";
import { listFacilities, listBloodServices } from "../directory/participating.js";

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
      return submitRequest(pool, personId, input);
    },

    async list(personId, limit = 25, before = null) {
      requirePersonId(personId);
      return listPatientRequests(pool, personId, limit, before);
    },

    async detail(personId, requestId) {
      requirePersonId(personId);
      const request = await getPatientRequest(pool, requestId, personId);
      if (!request) return null;
      const history = await requestHistory(pool, requestId);
      return { request, history };
    }
  };
}
