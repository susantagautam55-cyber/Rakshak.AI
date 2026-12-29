import { createRequestContextPool } from "../storage/request-context-pool.js";
import { workspaceList } from "./workspaces.js";

const verifiedPrincipals = new WeakSet();

const membershipQuery = \`
  SELECT
    membership.id,
    membership.organisation_id,
    organisation.name AS organisation_name,
    organisation.type AS organisation_type,
    membership.role,
    membership.starts_at,
    membership.ends_at,
    COALESCE(
      json_agg(json_build_object('id', facility.id, 'name', facility.name))
        FILTER (WHERE facility.id IS NOT NULL),
      '[]'::json
    ) AS facilities
  FROM platform.membership AS membership
  JOIN platform.organisation AS organisation
    ON organisation.id = membership.organisation_id
  LEFT JOIN directory.facility AS facility
    ON facility.organisation_id = organisation.id
    AND facility.status = 'active'
  WHERE membership.person_id = $1
    AND membership.status = 'active'
    AND organisation.status = 'active'
    AND membership.starts_at <= $2::timestamptz
    AND (membership.ends_at IS NULL OR membership.ends_at > $2::timestamptz)
  GROUP BY membership.id, membership.organisation_id, organisation.name,
           organisation.type, membership.role, membership.starts_at, membership.ends_at
  ORDER BY organisation.name, membership.role, membership.id
\`;

function nonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function verifiedClaims(session, now) {
  if (!session || typeof session !== "object" ||
      !nonEmptyText(session.issuer) ||
      !nonEmptyText(session.subject) ||
      !nonEmptyText(session.sessionId)) {
    throw new Error("SESSION_NOT_AUTHENTICATED");
  }
  const expiresAt = new Date(session.expiresAt);
  if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= now) {
    throw new Error("SESSION_NOT_AUTHENTICATED");
  }
  return Object.freeze({
    issuer: session.issuer,
    subject: session.subject,
    sessionId: session.sessionId,
    expiresAt: expiresAt.toISOString()
  });
}

function freezeMembership(row) {
  const facilities = Array.isArray(row.facilities)
    ? row.facilities.map(item => Object.freeze({ id: item.id, name: item.name }))
    : [];
  return Object.freeze({
    id: row.id,
    organisationId: row.organisation_id,
    organisationName: row.organisation_name,
    organisationType: row.organisation_type,
    role: row.role,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status: "active",
    facilities: Object.freeze(facilities)
  });
}

export function createIdentityContextResolver({
  identityPool,
  organisationPool,
  pool,
  verifySession,
  clock = () => new Date()
}) {
  const identityStore = identityPool ?? pool;
  const organisationStore = organisationPool ?? pool;

  if (!identityStore || typeof identityStore.query !== "function" ||
      typeof identityStore.connect !== "function" ||
      !organisationStore || typeof organisationStore.query !== "function" ||
      typeof organisationStore.connect !== "function") {
    throw new Error("INVALID_DOMAIN_DATABASE_POOLS");
  }
  if (typeof verifySession !== "function") throw new Error("SESSION_VERIFIER_REQUIRED");
  if (typeof clock !== "function") throw new Error("INVALID_CLOCK");

  return Object.freeze({
    async resolve(request) {
      const now = clock();
      if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
        throw new Error("INVALID_AUTHORIZATION_TIME");
      }

      let claims;
      try {
        claims = verifiedClaims(await verifySession(request), now);
      } catch {
        throw new Error("SESSION_NOT_AUTHENTICATED");
      }

      const identity = await identityStore.query(
        "SELECT platform.resolve_active_identity($1, $2) AS person_id",
        [claims.issuer, claims.subject]
      );
      const personId = identity.rows?.[0]?.person_id;
      if (!nonEmptyText(personId)) throw new Error("IDENTITY_NOT_AVAILABLE");

      const scopedOrganisationPool = createRequestContextPool(organisationStore, { personId });
      const result = await scopedOrganisationPool.query(membershipQuery, [
        personId,
        now.toISOString()
      ]);
      const memberships = Object.freeze((result.rows ?? []).map(freezeMembership));
      const principal = Object.freeze({
        personId,
        issuer: claims.issuer,
        subject: claims.subject,
        sessionId: claims.sessionId,
        expiresAt: claims.expiresAt
      });
      verifiedPrincipals.add(principal);

      return Object.freeze({
        principal,
        memberships,
        workspaces: Object.freeze(workspaceList(memberships.map(item => ({
          id: item.id,
          organisation_id: item.organisationId,
          role: item.role,
          status: item.status
        }))))
      });
    }
  });
}

export function isVerifiedPrincipal(principal) {
  return Boolean(principal && typeof principal === "object" && verifiedPrincipals.has(principal));
}
