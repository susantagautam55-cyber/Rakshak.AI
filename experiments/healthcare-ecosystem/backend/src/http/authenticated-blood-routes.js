function pickFields(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  const result = {};
  for (const key of allowed) {
    if (Object.hasOwn(body, key)) result[key] = body[key];
  }
  return result;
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
    async me(request) {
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
    },

    async directory(method, url) {
      return patientRouter(method, url, {});
    },

    async patient(method, url, request) {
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
    },

    async coordinator(method, url, request, selection) {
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
    },

    async hospital(method, url, request, selection) {
      const identity = await identityResolver.resolve(request);
      const context = await contextBuilder.hospital(identity, selection);
      return hospitalRouter(method, url, context);
    }
  });
}
