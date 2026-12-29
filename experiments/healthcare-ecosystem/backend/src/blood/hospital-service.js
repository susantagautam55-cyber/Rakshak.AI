import { getFacilityRequest } from "./facility-request.js";
import { listFacilityRequests } from "./list-facility-requests.js";
import { requestHistory } from "./request-history.js";

function requireFacilityId(facilityId) {
  if (typeof facilityId !== "string" || !facilityId.trim()) {
    throw new Error("INVALID_FACILITY");
  }
}

export function createHospitalBloodService(pool) {
  if (!pool || typeof pool.query !== "function") throw new Error("INVALID_DATABASE_POOL");

  return {
    async list(facilityId, limit = 25, before = null) {
      requireFacilityId(facilityId);
      return listFacilityRequests(pool, facilityId, limit, before);
    },

    async detail(facilityId, requestId) {
      requireFacilityId(facilityId);
      const request = await getFacilityRequest(pool, requestId, facilityId);
      if (!request) return null;
      const history = await requestHistory(pool, requestId);
      return { request, history };
    }
  };
}
