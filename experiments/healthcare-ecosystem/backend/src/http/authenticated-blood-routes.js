function pickFields(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  const result = {};
  for (const key of allowed) {
    if (Object.hasOwn(body, key)) result[key] = body[key];
  }
  return result;
}

function errorResponse(error) {
  const errors = {
    SESSION_NOT_AUTHENTICATED: [401, "AUTHENTICATION_REQUIRED"],
    VERIFIED_IDENTITY_REQUIRED: [401, "AUTHENTICATION_REQUIRED"],
    IDENTITY_NOT_AVAILABLE: [403, "ACCOUNT_UNAVAILABLE"],
    MEMBERSHIP_NOT_AUTHORIZED: [403, "MEMBERSHIP_NOT_AUTHORIZED"],
    INVALID_MEMBERSHIP_SELECTION: [400, "INVALID_MEMBERSHIP_SELECTION"]
  };
  const [status, code] = errors[error?.message] ?? [500, "INTERNAL_ERROR"];
  return { status, body: { error: code } };
}

async function safely(operation) {
  try {
    return await operation();
  } catch (error) {
    return errorResponse(error);
  }
}

export function createAuthenticatedBloodRoutes({
  identityResolver,
  contextBuilder,
  patientRouter,
  coordinatorRouter,
  hospitalRouter
}) {
  if (!identityResolver || typeof identityResolver.resolve !== "function") {
    throw new Error("IDENTITY_RESOLVER_REQUIRED");
  }
  if (!contextBuilder || typeof contextBuilder.patient !== "function" ||
      typeof contextBuilder.coordinator !== "function" ||
      typeof contextBuilder.hospital !== "function") {
    throw new Error("ROUTE_CONTEXT_BUILDER_REQUIRED");
  }
  if (typeof patientRouter !== "function") throw new Error("PATIENT_BLOOD_ROUTER_REQUIRED");
  if (typeof coordinatorRouter !== "function") throw new Error("COORDINATOR_BLOOD_ROUTER_REQUIRED");
  if (typeof hospitalRouter !== "function") throw new Error("HOSPITAL_BLOOD_ROUTER_REQUIRED");

  return Object.freeze({
    me(request) {
      return safely(async () => {
        const identity = await identityResolver.resolve(request);
        return {
          status: 200,
          body: {
            person: { id: identity.principal.personId },
            memberships: identity.memberships.map(item => ({
              id: item.id,
              organisationId: item.organisationId,
              organisationName: item.organisationName,
              organisationType: item.organisationType,
              role: item.role,
              facilities: item.facilities
            })),
            workspaces: identity.workspaces
          }
        };
      });
    },

    async directory(method, url) {
      return patientRouter(method, url, {});
    },

    patient(method, url, request) {
      return safely(async () => {
        const identity = await identityResolver.resolve(request);
        const context = contextBuilder.patient(identity);
        return patientRouter(method, url, {
          ...context,
          body: pickFields(request?.body, [
            "submissionKey",
            "hospitalFacilityId",
            "receivingOrganisationId"
          ])
        });
      });
    },

    coordinator(method, url, request, selection) {
      return safely(async () => {
        const identity = await identityResolver.resolve(request);
        const context = await contextBuilder.coordinator(identity, selection);
        return coordinatorRouter(method, url, {
          ...context,
          body: pickFields(request?.body, [
            "expectedVersion",
            "nextStatus",
            "reason"
          ])
        });
      });
    },

    hospital(method, url, request, selection) {
      return safely(async () => {
        const identity = await identityResolver.resolve(request);
        const context = await contextBuilder.hospital(identity, selection);
        return hospitalRouter(method, url, context);
      });
    }
  });
}
