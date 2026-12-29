function requireAdapter(value, method, code) {
  if (!value || typeof value[method] !== "function") throw new Error(code);
}

export function createAuthenticatedBloodRoutes({
  identityResolver,
  contextBuilder,
  patientRouter,
  coordinatorRouter,
  hospitalRouter
}) {
  requireAdapter(identityResolver, "resolve", "IDENTITY_RESOLVER_REQUIRED");
  requireAdapter(contextBuilder, "patient", "ROUTE_CONTEXT_BUILDER_REQUIRED");
  requireAdapter(patientRouter, "call", "PATIENT_BLOOD_ROUTER_REQUIRED");
  requireAdapter(coordinatorRouter, "call", "COORDINATOR_BLOOD_ROUTER_REQUIRED");
  requireAdapter(hospitalRouter, "call", "HOSPITAL_BLOOD_ROUTER_REQUIRED");

  return Object.freeze({
    async patient(method, url, request) {
      const identity = await identityResolver.resolve(request);
      const context = contextBuilder.patient(identity);
      return patientRouter(method, url, {
        ...context,
        body: request?.body
      });
    },

    async coordinator(method, url, request, selection) {
      const identity = await identityResolver.resolve(request);
      const context = await contextBuilder.coordinator(identity, selection);
      return coordinatorRouter(method, url, {
        ...context,
        body: request?.body
      });
    },

    async hospital(method, url, request, selection) {
      const identity = await identityResolver.resolve(request);
      const context = await contextBuilder.hospital(identity, selection);
      return hospitalRouter(method, url, {
        ...context,
        body: request?.body
      });
    }
  });
}
