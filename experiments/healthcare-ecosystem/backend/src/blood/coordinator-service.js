import { getOrganisationRequest } from "./get-request.js";
import { listRequests } from "./list-requests.js";
import { requestHistory } from "./request-history.js";
import { recordOrganisationTransition } from "./requests.js";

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
      return listRequests(pool, organisationId, limit, before);
    },

    async detail(organisationId, requestId) {
      requireOrganisationId(organisationId);
      const request = await getOrganisationRequest(pool, requestId, organisationId);
      if (!request) return null;
      const history = await requestHistory(pool, requestId);
      return { request, history };
    },

    async transition(organisationId, requestId, actor, input) {
      requireOrganisationId(organisationId);
      return recordOrganisationTransition(pool, organisationId, requestId, actor, input);
    }
  };
}
