function errorResponse(error) {
  if (error && error.name === "URIError") {
    return { status: 400, body: { error: "INVALID_REQUEST_ID" } };
  }
  const errors = {
    INVALID_ORGANISATION: [401, "ORGANISATION_CONTEXT_REQUIRED"],
    INVALID_ACTOR: [401, "AUTHENTICATION_REQUIRED"],
    INVALID_REQUEST: [400, "INVALID_REQUEST"],
    INVALID_INPUT: [400, "INVALID_INPUT"],
    INVALID_LIMIT: [400, "INVALID_LIMIT"],
    INVALID_CURSOR: [400, "INVALID_CURSOR"],
    INVALID_VERSION: [400, "INVALID_VERSION"],
    REQUEST_NOT_FOUND: [404, "REQUEST_NOT_FOUND"],
    VERSION_CONFLICT: [409, "VERSION_CONFLICT"],
    INVALID_TRANSITION: [409, "INVALID_TRANSITION"]
  };
  const [status, code] = errors[error?.message] ?? [500, "INTERNAL_ERROR"];
  return { status, body: { error: code } };
}

function hasOrganisationContext(context) {
  return typeof context.organisationId === "string" && context.organisationId.trim().length > 0;
}

function hasActorContext(context) {
  return Boolean(context.actor &&
    typeof context.actor.personId === "string" && context.actor.personId.trim() &&
    typeof context.actor.membershipId === "string" && context.actor.membershipId.trim());
}

function validTransition(body) {
  return Boolean(body && typeof body === "object" &&
    Number.isInteger(body.expectedVersion) && body.expectedVersion > 0 &&
    typeof body.nextStatus === "string" && body.nextStatus.trim() &&
    (body.reason === undefined ||
      (typeof body.reason === "string" && body.reason.length <= 500)));
}

function parsePagination(searchParams) {
  const rawLimit = searchParams.get("limit");
  if (rawLimit !== null && !/^\d+$/.test(rawLimit)) throw new Error("INVALID_LIMIT");
  const beforeCreatedAt = searchParams.get("beforeCreatedAt");
  const beforeId = searchParams.get("beforeId");
  if ((beforeCreatedAt === null) !== (beforeId === null)) throw new Error("INVALID_CURSOR");
  return {
    limit: rawLimit === null ? 25 : Number(rawLimit),
    before: beforeCreatedAt === null ? null : { createdAt: beforeCreatedAt, id: beforeId }
  };
}

export function createCoordinatorBloodRouter(service) {
  if (!service) throw new Error("COORDINATOR_BLOOD_SERVICE_REQUIRED");

  return async function route(method, url, context = {}) {
    try {
      let parsed;
      try {
        parsed = new URL(url, "http://localhost");
      } catch {
        return { status: 400, body: { error: "INVALID_URL" } };
      }
      const path = parsed.pathname.replace(/\/+$/, "") || "/";
      const base = "/api/v1/organisations/current/blood/requests";
      if (path === base) {
        if (method !== "GET") return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
        if (!hasOrganisationContext(context)) {
          return { status: 401, body: { error: "ORGANISATION_CONTEXT_REQUIRED" } };
        }
        const pagination = parsePagination(parsed.searchParams);
        const result = await service.list(context.organisationId, pagination.limit, pagination.before);
        return { status: 200, body: result };
      }

      const transition = /^\/api\/v1\/organisations\/current\/blood\/requests\/([^/]+)\/transitions$/.exec(path);
      if (transition) {
        if (method !== "POST") return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
        if (!hasOrganisationContext(context)) {
          return { status: 401, body: { error: "ORGANISATION_CONTEXT_REQUIRED" } };
        }
        if (!hasActorContext(context)) {
          return { status: 401, body: { error: "AUTHENTICATION_REQUIRED" } };
        }
        if (!validTransition(context.body)) {
          return { status: 400, body: { error: "INVALID_INPUT" } };
        }
        const request = await service.transition(
          context.organisationId,
          decodeURIComponent(transition[1]),
          {
            personId: context.actor.personId,
            membershipId: context.actor.membershipId
          },
          {
            expectedVersion: context.body.expectedVersion,
            nextStatus: context.body.nextStatus.trim(),
            reason: context.body.reason?.trim() || undefined
          }
        );
        return { status: 200, body: { request } };
      }

      const detail = /^\/api\/v1\/organisations\/current\/blood\/requests\/([^/]+)$/.exec(path);
      if (detail) {
        if (method !== "GET") return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
        if (!hasOrganisationContext(context)) {
          return { status: 401, body: { error: "ORGANISATION_CONTEXT_REQUIRED" } };
        }
        const result = await service.detail(context.organisationId, decodeURIComponent(detail[1]));
        return result
          ? { status: 200, body: result }
          : { status: 404, body: { error: "REQUEST_NOT_FOUND" } };
      }

      return { status: 404, body: { error: "NOT_FOUND" } };
    } catch (error) {
      return errorResponse(error);
    }
  };
}
