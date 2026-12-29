INSERT INTO platform.person (id) VALUES
 ('00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000002');

INSERT INTO platform.identity_link (id, person_id, issuer, subject) VALUES
 ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000001',
  'https://identity.example.test', 'patient-subject-001'),
 ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000002',
  'https://identity.example.test', 'staff-subject-001');

INSERT INTO platform.organisation (id, name, type, status) VALUES
 ('00000000-0000-4000-8000-000000000101', 'Fictional Hospital', 'hospital', 'active'),
 ('00000000-0000-4000-8000-000000000102', 'Fictional Blood Service', 'blood_service', 'active');

INSERT INTO directory.facility (id, organisation_id, name, status) VALUES
 ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000101', 'Fictional Hospital Facility', 'active');

INSERT INTO platform.membership (id, person_id, organisation_id, role, status, starts_at, ends_at) VALUES
 ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000102', 'coordinator', 'active', '2026-01-01T00:00:00Z', NULL),
 ('00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000101', 'hospital_staff', 'active', '2026-01-01T00:00:00Z', NULL),
 ('00000000-0000-4000-8000-000000000303', '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000102', 'coordinator', 'active', '2025-01-01T00:00:00Z',
  '2026-12-28T23:59:59Z');
