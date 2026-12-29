function errorResponse(error) {
  if (error && error.name === "URIError") {
    return { status: 400, body: { error: "INVALID_REQUEST_ID" } };
  }
  const errors = {
    INVALID_INPUT: [400, "INVALID_INPUT"],
    INVALID_LIMIT: [400, "INVALID_LIMIT"],
    INVALID_CURSOR: [400, "INVALID_CURSOR"],
    INVALID_PERSON: [401, "AUTHENTICATION_REQUIRED"],
    DIRECTORY_SELECTION_UNAVAILABLE: [409, "DIRECTORY_SELECTION_UNAVAILABLE"],
    SUBMISSION_CONFLICT: [409, "SUBMISSION_CONFLICT"]
  };
  const [status, code] = errors[error?.message] ?? [500, "INTERNAL_ERROR"];
  return { status, body: { error: code } };
}

function validSubmission(body) {
  return Boolean(body && typeof body === "object" &&
    ["submissionKey", "hospitalFacilityId", "receivingOrganisationId"].every(
      key => typeof body[key] === "string" && body[key].trim()
    ));
}

export function createPatientBloodRouter(service) {
  if (!service) throw new Error("PATIENT_BLOOD_SERVICE_REQUIRED");

  return async function route(method, url, context = {}) {
    const parsed = new URL(url, "http://localhost");
    const path = parsed.pathname.replace(/\/+$/, "") || "/";

    try {
      if (path === "/api/v1/directory/facilities") {
        if (method !== "GET") return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
        const { facilities } = await service.directory();
        return { status: 200, body: { facilities } };
      }

      if (path === "/api/v1/directory/blood-services") {
        if (method !== "GET") return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
        const { bloodServices } = await service.directory();
        return { status: 200, body: { bloodServices } };
      }

      if (path === "/api/v1/blood/requests") {
        if (!["GET", "POST"].includes(method)) {
          return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
        }
        if (typeof context.personId !== "string" || !context.personId.trim()) {
          return { status: 401, body: { error: "AUTHENTICATION_REQUIRED" } };
        }

        if (method === "POST") {
          if (!validSubmission(context.body)) {
            return { status: 400, body: { error: "INVALID_INPUT" } };
          }
          const result = await service.submit(context.personId, {
            submissionKey: context.body.submissionKey.trim(),
            hospitalFacilityId: context.body.hospitalFacilityId.trim(),
            receivingOrganisationId: context.body.receivingOrganisationId.trim()
          });
          return {
            status: result.created ? 201 : 200,
            body: { request: result.request, created: result.created }
          };
        }

        const rawLimit = parsed.searchParams.get("limit");
        if (rawLimit !== null && !/^\d+$/.test(rawLimit)) {
          return { status: 400, body: { error: "INVALID_LIMIT" } };
        }
        const beforeCreatedAt = parsed.searchParams.get("beforeCreatedAt");
        const beforeId = parsed.searchParams.get("beforeId");
        if ((beforeCreatedAt === null) !== (beforeId === null)) {
          return { status: 400, body: { error: "INVALID_CURSOR" } };
        }
        const before = beforeCreatedAt === null ? null : {
          createdAt: beforeCreatedAt,
          id: beforeId
        };
        const result = await service.list(
          context.personId,
          rawLimit === null ? 25 : Number(rawLimit),
          before
        );
        return { status: 200, body: result };
      }

      const detail = /^\/api\/v1\/blood\/requests\/([^/]+)$/.exec(path);
      if (detail) {
        if (method !== "GET") return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
        if (typeof context.personId !== "string" || !context.personId.trim()) {
          return { status: 401, body: { error: "AUTHENTICATION_REQUIRED" } };
        }
        const result = await service.detail(context.personId, decodeURIComponent(detail[1]));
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
