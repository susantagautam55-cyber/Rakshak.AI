import { getFacilityRequest } from "./facility-request.js";
import { listFacilityRequests } from "./list-facility-requests.js";
import { requestHistory } from "./request-history.js";
import { attachFacilityAndOrganisationNames } from "../directory/participating.js";
import { createRequestContextPool } from "../storage/request-context-pool.js";

function requireFacilityId(facilityId) {
  if (typeof facilityId !== "string" || !facilityId.trim()) {
    throw new Error("INVALID_FACILITY");
  }
}

function dependencies(value, options = {}) {
  if (value && typeof value === "object" && value.bloodPool && value.organisationPool) {
    return { bloodPool: value.bloodPool, organisationPool: value.organisationPool };
  }
  return { bloodPool: value, organisationPool: options.organisationPool ?? value };
}

export function createHospitalBloodService(value, options = {}) {
  const { bloodPool, organisationPool } = dependencies(value, options);
  if (!bloodPool || typeof bloodPool.query !== "function" ||
      !organisationPool || typeof organisationPool.query !== "function") {
    throw new Error("INVALID_DOMAIN_DATABASE_POOLS");
  }

  return {
    async list(facilityId, limit = 25, before = null) {
      requireFacilityId(facilityId);
      const scopedPool = typeof bloodPool.connect === "function"
        ? createRequestContextPool(bloodPool, { facilityId }) : bloodPool;
      const result = await listFacilityRequests(scopedPool, facilityId, limit, before);
      return {
        ...result,
        requests: await attachFacilityAndOrganisationNames(organisationPool, result.requests)
      };
    },

    async detail(facilityId, requestId) {
      requireFacilityId(facilityId);
      const scopedPool = typeof bloodPool.connect === "function"
        ? createRequestContextPool(bloodPool, { facilityId }) : bloodPool;
      const request = await getFacilityRequest(scopedPool, requestId, facilityId);
      if (!request) return null;
      const [requests, history] = await Promise.all([
        attachFacilityAndOrganisationNames(organisationPool, [request]),
        requestHistory(scopedPool, requestId)
      ]);
      return { request: requests[0], history };
    }
  };
}
