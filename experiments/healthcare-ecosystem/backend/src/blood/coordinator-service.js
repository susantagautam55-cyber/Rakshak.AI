import { getOrganisationRequest } from "./get-request.js";
import { listRequests } from "./list-requests.js";
import { requestHistory } from "./request-history.js";
import { recordOrganisationTransition } from "./requests.js";
import { attachFacilityNames } from "../directory/participating.js";
import { createRequestContextPool } from "../storage/request-context-pool.js";

function requireOrganisationId(organisationId) {
  if (typeof organisationId !== "string" || !organisationId.trim()) {
    throw new Error("INVALID_ORGANISATION");
  }
}

function dependencies(value, options = {}) {
  if (value && typeof value === "object" && value.bloodPool && value.organisationPool) {
    return { bloodPool: value.bloodPool, organisationPool: value.organisationPool };
  }
  return { bloodPool: value, organisationPool: options.organisationPool ?? value };
}

export function createBloodCoordinatorService(value, options = {}) {
  const { bloodPool, organisationPool } = dependencies(value, options);
  if (!bloodPool || typeof bloodPool.query !== "function" ||
      !organisationPool || typeof organisationPool.query !== "function") {
    throw new Error("INVALID_DOMAIN_DATABASE_POOLS");
  }

  return {
    async list(organisationId, limit = 25, before = null) {
      requireOrganisationId(organisationId);
      const scopedPool = typeof bloodPool.connect === "function"
        ? createRequestContextPool(bloodPool, { organisationId }) : bloodPool;
      const result = await listRequests(scopedPool, organisationId, limit, before);
      return { ...result, requests: await attachFacilityNames(organisationPool, result.requests) };
    },

    async detail(organisationId, requestId) {
      requireOrganisationId(organisationId);
      const scopedPool = typeof bloodPool.connect === "function"
        ? createRequestContextPool(bloodPool, { organisationId }) : bloodPool;
      const request = await getOrganisationRequest(scopedPool, requestId, organisationId);
      if (!request) return null;
      const [requests, history] = await Promise.all([
        attachFacilityNames(organisationPool, [request]),
        requestHistory(scopedPool, requestId)
      ]);
      return { request: requests[0], history };
    },

    async transition(organisationId, requestId, actor, input) {
      requireOrganisationId(organisationId);
      if (!actor || typeof actor.personId !== "string" || !actor.personId.trim()) {
        throw new Error("INVALID_ACTOR");
      }
      const scopedPool = typeof bloodPool.connect === "function"
        ? createRequestContextPool(bloodPool, {
          organisationId,
          personId: actor.personId
        }) : bloodPool;
      return recordOrganisationTransition(scopedPool, organisationId, requestId, actor, input);
    }
  };
}
