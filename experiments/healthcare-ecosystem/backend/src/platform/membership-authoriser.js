import { createRequestContextPool } from "../storage/request-context-pool.js";

function requiredText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function requiredRoles(roles) {
  if (!Array.isArray(roles) || roles.length === 0 ||
      roles.some(role => !requiredText(role))) {
    throw new Error("INVALID_ALLOWED_ROLES");
  }
  return [...new Set(roles.map(role => role.trim()))];
}

const organisationMembershipQuery = `
  SELECT
    membership.id AS membership_id,
    membership.person_id,
    membership.organisation_id,
    membership.role
  FROM platform.membership AS membership
  JOIN platform.organisation AS organisation
    ON organisation.id = membership.organisation_id
  WHERE membership.id = $1
    AND membership.person_id = $2
    AND membership.organisation_id = $3
    AND membership.status = 'active'
    AND organisation.status = 'active'
    AND membership.role = ANY($4::text[])
    AND membership.starts_at <= $5::timestamptz
    AND (membership.ends_at IS NULL OR membership.ends_at > $5::timestamptz)
  LIMIT 1
`;

const facilityMembershipQuery = `
  SELECT
    membership.id AS membership_id,
    membership.person_id,
    membership.organisation_id,
    membership.role,
    facility.id AS facility_id
  FROM platform.membership AS membership
  JOIN platform.organisation AS organisation
    ON organisation.id = membership.organisation_id
  JOIN directory.facility AS facility
    ON facility.organisation_id = organisation.id
  WHERE membership.id = $1
    AND membership.person_id = $2
    AND facility.id = $3
    AND membership.status = 'active'
    AND organisation.status = 'active'
    AND facility.status = 'active'
    AND membership.role = ANY($4::text[])
    AND membership.starts_at <= $5::timestamptz
    AND (membership.ends_at IS NULL OR membership.ends_at > $5::timestamptz)
  LIMIT 1
`;

export function createMembershipAuthoriser(pool, { clock = () => new Date() } = {}) {
  if (!pool || typeof pool.query !== "function") {
    throw new Error("INVALID_DATABASE_POOL");
  }
  if (typeof clock !== "function") throw new Error("INVALID_CLOCK");

  async function verify(query, values, personId) {
    const now = clock();
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
      throw new Error("INVALID_AUTHORIZATION_TIME");
    }
    const scopedPool = typeof pool.connect === "function"
      ? createRequestContextPool(pool, { personId }) : pool;
    const result = await scopedPool.query(query, [...values, now.toISOString()]);
    const membership = result.rows?.[0];
    if (!membership) throw new Error("MEMBERSHIP_NOT_AUTHORIZED");
    return Object.freeze({
      membershipId: membership.membership_id,
      personId: membership.person_id,
      organisationId: membership.organisation_id,
      role: membership.role,
      ...(membership.facility_id ? { facilityId: membership.facility_id } : {})
    });
  }

  return Object.freeze({
    async requireOrganisationMembership({ personId, membershipId, organisationId, allowedRoles }) {
      if (![personId, membershipId, organisationId].every(requiredText)) {
        throw new Error("INVALID_MEMBERSHIP_CONTEXT");
      }
      const roles = requiredRoles(allowedRoles);
      return verify(organisationMembershipQuery, [
        membershipId.trim(),
        personId.trim(),
        organisationId.trim(),
        roles
      ], personId);
    },

    async requireFacilityMembership({ personId, membershipId, facilityId, allowedRoles }) {
      if (![personId, membershipId, facilityId].every(requiredText)) {
        throw new Error("INVALID_MEMBERSHIP_CONTEXT");
      }
      const roles = requiredRoles(allowedRoles);
      return verify(facilityMembershipQuery, [
        membershipId.trim(),
        personId.trim(),
        facilityId.trim(),
        roles
      ], personId);
    }
  });
}
