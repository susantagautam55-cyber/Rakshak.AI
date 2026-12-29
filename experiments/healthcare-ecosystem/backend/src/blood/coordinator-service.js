import { getOrganisationRequest } from "./get-request.js";
import { listRequests } from "./list-requests.js";
import { requestHistory } from "./request-history.js";
import { recordOrganisationTransition } from "./requests.js";
import { createRequestContextPool } from "../storage/request-context-pool.js";

function requireOrganisationId(organisationId) {
  if (typeof organisationId !== "string" || !organisationId.trim()) {
    throw new Error("INVALID_ORGANISATION");
  }
}

export function createBloodCoordinatorService(pool) {
  if (!pool || typeof pool.query !== "function") throw new Error("INVALID_DATABASE_POOL");

  return {
    async list(organisationId, limit = 25, before = null) {
      requireOrganisationId(organisationId);
      const scopedPool = typeof pool.connect === "function"
        ? createRequestContextPool(pool, { organisationId }) : pool;
      return listRequests(scopedPool, organisationId, limit, before);
    },

    async detail(organisationId, requestId) {
      requireOrganisationId(organisationId);
      const scopedPool = typeof pool.connect === "function"
        ? createRequestContextPool(pool, { organisationId }) : pool;
      const request = await getOrganisationRequest(scopedPool, requestId, organisationId);
      if (!request) return null;
      const history = await requestHistory(scopedPool, requestId);
      return { request, history };
    },

    async transition(organisationId, requestId, actor, input) {
      requireOrganisationId(organisationId);
      if (!actor || typeof actor.personId !== "string" || !actor.personId.trim()) {
        throw new Error("INVALID_ACTOR");
      }
      const scopedPool = typeof pool.connect === "function"
        ? createRequestContextPool(pool, {
          organisationId,
          personId: actor.personId
        }) : pool;
      return recordOrganisationTransition(scopedPool, organisationId, requestId, actor, input);
    }
  };
}
