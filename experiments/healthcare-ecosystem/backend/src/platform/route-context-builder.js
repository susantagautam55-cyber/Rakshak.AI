import { isVerifiedPrincipal } from "./identity-context.js";

function requireIdentity(identityContext) {
  if (!identityContext || !isVerifiedPrincipal(identityContext.principal) ||
      !Array.isArray(identityContext.memberships)) {
    throw new Error("VERIFIED_IDENTITY_REQUIRED");
  }
  const expiresAt = Date.parse(identityContext.principal.expiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw new Error("SESSION_NOT_AUTHENTICATED");
  }
  return identityContext.principal;
}

export function createRouteContextBuilder(authoriser) {
  if (!authoriser ||
      typeof authoriser.requireOrganisationMembership !== "function" ||
      typeof authoriser.requireFacilityMembership !== "function") {
    throw new Error("MEMBERSHIP_AUTHORISER_REQUIRED");
  }

  return Object.freeze({
    patient(identityContext) {
      const principal = requireIdentity(identityContext);
      return Object.freeze({ personId: principal.personId });
    },

    async coordinator(identityContext, selection) {
      const principal = requireIdentity(identityContext);
      if (!selection || typeof selection.membershipId !== "string" ||
          typeof selection.organisationId !== "string") {
        throw new Error("INVALID_MEMBERSHIP_SELECTION");
      }
      const membership = identityContext.memberships.find(item =>
        item.id === selection.membershipId &&
        item.organisationId === selection.organisationId &&
        item.role === "coordinator"
      );
      if (!membership) throw new Error("MEMBERSHIP_NOT_AUTHORIZED");
      const verified = await authoriser.requireOrganisationMembership({
        personId: principal.personId,
        membershipId: membership.id,
        organisationId: membership.organisationId,
        allowedRoles: ["coordinator"]
      });
      return Object.freeze({
        principal,
        membershipId: verified.membershipId,
        organisationId: verified.organisationId
      });
    },

    async hospital(identityContext, selection) {
      const principal = requireIdentity(identityContext);
      if (!selection || typeof selection.membershipId !== "string" ||
          typeof selection.facilityId !== "string") {
        throw new Error("INVALID_MEMBERSHIP_SELECTION");
      }
      const membership = identityContext.memberships.find(item =>
        item.id === selection.membershipId &&
        item.role === "hospital_staff" &&
        item.facilities.some(facility => facility.id === selection.facilityId)
      );
      if (!membership) throw new Error("MEMBERSHIP_NOT_AUTHORIZED");
      const verified = await authoriser.requireFacilityMembership({
        personId: principal.personId,
        membershipId: membership.id,
        facilityId: selection.facilityId,
        allowedRoles: ["hospital_staff"]
      });
      return Object.freeze({
        principal,
        membershipId: verified.membershipId,
        facilityId: verified.facilityId
      });
    }
  });
}
