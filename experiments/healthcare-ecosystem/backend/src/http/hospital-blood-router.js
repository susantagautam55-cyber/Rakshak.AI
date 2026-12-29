function errorResponse(error) {
  if (error && error.name === "URIError") {
    return { status: 400, body: { error: "INVALID_REQUEST_ID" } };
  }
  const errors = {
    INVALID_FACILITY: [401, "FACILITY_CONTEXT_REQUIRED"],
    INVALID_REQUEST: [400, "INVALID_REQUEST"],
    INVALID_LIMIT: [400, "INVALID_LIMIT"],
    INVALID_CURSOR: [400, "INVALID_CURSOR"],
    REQUEST_NOT_FOUND: [404, "REQUEST_NOT_FOUND"]
  };
  const [status, code] = errors[error?.message] ?? [500, "INTERNAL_ERROR"];
  return { status, body: { error: code } };
}

function hasFacilityContext(context) {
  return typeof context.facilityId === "string" && context.facilityId.trim().length > 0;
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

export function createHospitalBloodRouter(service) {
  if (!service) throw new Error("HOSPITAL_BLOOD_SERVICE_REQUIRED");

  return async function route(method, url, context = {}) {
    try {
      let parsed;
      try {
        parsed = new URL(url, "http://localhost");
      } catch {
        return { status: 400, body: { error: "INVALID_URL" } };
      }
      const path = parsed.pathname.replace(/\/+$/, "") || "/";
      const base = "/api/v1/facilities/current/blood/requests";

      if (path === base) {
        if (method !== "GET") return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
        if (!hasFacilityContext(context)) {
          return { status: 401, body: { error: "FACILITY_CONTEXT_REQUIRED" } };
        }
        const pagination = parsePagination(parsed.searchParams);
        const result = await service.list(context.facilityId, pagination.limit, pagination.before);
        return { status: 200, body: result };
      }

      const detail = /^\/api\/v1\/facilities\/current\/blood\/requests\/([^/]+)$/.exec(path);
      if (detail) {
        if (method !== "GET") return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
        if (!hasFacilityContext(context)) {
          return { status: 401, body: { error: "FACILITY_CONTEXT_REQUIRED" } };
        }
        const result = await service.detail(context.facilityId, decodeURIComponent(detail[1]));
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
