# Healthcare platform product specification

## Direction

Rakshak Healthcare is one connected platform, not a separate website for each profession. The public landing page introduces the platform. After login, a person sees a shared dashboard with a welcome message and a menu based on their available workspaces.

This document describes the intended experience. It does not claim these screens or services are implemented. Use fictional data until the required partner and readiness reviews are complete.

## Public landing page

The landing page is accessible without an account. It should provide:

- Rakshak Healthcare introduction and available services
- Healthcare news and public notices
- Blood donation events and public information
- A healthcare provider directory
- Login and registration entry points

News and notices should be distinct: news is informational, while notices communicate announcements with a relevant audience and publication period. Public content must be reviewed before publication. Start with fictional editorial content; do not imply an official partnership.

## Signed-in experience

Use the same visual shell across workspaces. Show the person's display name in a welcome heading, a workspace selector when needed, notifications, profile and a link back to the public landing page.

The menu changes with the selected workspace. Common news and notices remain accessible. Personal notifications and organization-specific notices are shown only to their intended audience.

A person can have more than one workspace. A doctor can also use patient services through the same account. Professional and organization roles require a separate approval process; registration alone does not grant them. A workspace is not the same as a person or an organization.

## Current interface preview

The root landing page contains a sample account selector and an active-workspace selector. When the local public server is running, the page requests the selected sample profile from GET /api/public/workspace-preview/:profile. The endpoint passes fictional membership records through the backend workspace model and returns the available workspace types. The selected workspace changes the welcome panel and its example menu.

The sample profiles are fixed examples, not real identity or organisation records. This endpoint does not authenticate a person, retrieve approved memberships or grant access. The real signed-in dashboard, identity provider and approved membership retrieval still need to be implemented.

## Proposed workspaces

### Patient

- Request blood coordination and view request history
- View status updates and notifications
- Browse healthcare providers
- Request appointments in a later milestone

### Doctor

- View assigned professional requests
- Manage appointment availability and requests in a later milestone
- Switch to patient services when needed

### Hospital

- Maintain facility information
- Coordinate requests within the hospital's agreed scope
- Manage hospital staff through approved processes

### Ambulance driver and organization

- View assigned coordination tasks
- Maintain availability where appropriate
- Use a separate approved emergency workflow before any live dispatch integration

### Medical store

- Maintain a verified store listing
- Explore medicine-related coordination only after the scope and partner responsibilities are agreed
- Do not present fictional availability as real stock or authorize dispensing

### Red Cross coordinator

- View blood coordination requests routed to the organization
- Acknowledge and coordinate requests
- Record status changes and notify the requester
- Preserve the existing Red Cross paperwork and collection process

These are candidate workspaces. Only blood coordination is the first integrated workflow. The others require separate specifications and acceptance criteria before implementation.

## Shared services

- Identity and person profiles
- Organization and membership management
- Workspace navigation
- News and notices
- Notifications and delivery tracking
- Provider and facility directory
- Request history and audit events

The backend is authoritative for workspace access and request state. The frontend must not infer access from a menu selection. Organization-specific content and requests must not appear in unrelated workspaces.

## First integrated workflow

1. A fictional patient obtains a hospital blood request slip outside the application.
2. The patient submits a minimal coordination request.
3. The designated Red Cross coordinator receives a notification.
4. The coordinator acknowledges the request and accepts responsibility for follow-up.
5. The coordinator records that coordination has started.
6. When the blood service has confirmed the next step with the patient, the coordinator marks the request ready for collection and provides the agreed instructions.
7. The coordinator closes the request when the coordination process ends.

A notification delivery receipt is not a staff acknowledgment. The system does not determine blood compatibility, guarantee stock, arrange transfusion or replace Red Cross forms. Slip uploads and automated phone calls are outside the first milestone.

The backend patient operation layer now supports directory lookup, request submission, patient history and patient request detail. The request body contains only a submission key, hospital facility and receiving blood-service organisation. The patient route factory is not yet connected to the public server or a signed-in page. A verified identity context must be established before that connection is made.

## Coordinator queue context

An incoming blood request must retain both the requesting facility and the receiving blood-service organisation. The coordinator queue should display those organisation references and names so staff can identify which facility submitted the request and which service is expected to coordinate it.

The first coordinator view does not need patient names, blood groups, medical details or uploaded documents. Any later clinical or document workflow needs a separate purpose, access decision, retention policy and partner review. A delivery receipt confirms only a delivery-provider outcome; it does not acknowledge the request or confirm that a staff member has taken responsibility.

Use distinct workflow meanings:

- **Submitted:** the request has been recorded and is waiting for a coordinator response.
- **Acknowledged:** a coordinator has explicitly accepted responsibility for following up.
- **Coordinating:** a coordinator has started working on the request after acknowledging responsibility.
- **Ready for collection:** the blood-service staff member has recorded that the next collection step is ready and can provide the agreed instructions. This status does not verify stock, compatibility or clinical suitability.
- **Closed:** the coordination process has ended. It does not assert that a transfusion occurred.
- **Cancelled:** the request was withdrawn before coordination was completed.

The current browser preview now lets a fictional requester choose a sample hospital and receiving blood service. The selected facility and organisation are shown in the coordinator queue and remain attached to the request summary. The patient view has a request selector for requests created in that single sample requester session, while the coordinator view has a separate organisation queue. Switching between the sample views shows the current status of the selected request. These records are held in browser memory; this is not a connection to the backend, real identity sessions or any real organisation.

## Delivery sequence

1. Agree on the shared shell, public content model and workspace navigation.
2. Complete the synthetic backend and identity foundation.
3. Connect patient and coordinator blood request views to the same persistent workflow.
4. Add asynchronous notification processing and test failure recovery.
5. Expand directory, appointments and other workspaces incrementally.

## Acceptance

- Public landing content is available without login.
- A signed-in person sees their name and only their approved workspaces.
- A person with multiple approved roles can switch workspaces without a second account.
- Patient-facing request status distinguishes submitted, acknowledged, coordinating and ready for collection.
- Shared notices are consistent across workspaces; private updates stay within their intended scope.
- Separate fictional patient and coordinator sessions can observe the same request lifecycle.
- No live healthcare service or real patient data is enabled by this specification.

## Open product decisions

- Who publishes and approves public news and notices?
- Which notices are public, organization-wide or personal?
- Which workspace is shown first for a person with multiple roles?
- Which directory fields and services are appropriate for public display?
- What partner approval and support process is required before a pilot?

See [implementation plan](IMPLEMENTATION_PLAN.md), [API contract](API_CONTRACT.md), [domain model](DOMAIN_MODEL.md) and the root [roadmap](../../ROADMAP.md) for the current technical sequence.
