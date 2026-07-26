-- Deterministic synthetic development data for VIN-8 authorization tests.
-- Reserved .test addresses and fictional names only; never replace these rows
-- with applicant, employee, or managed-project data.

INSERT INTO auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
VALUES
  (
    '00000000-0000-0000-0000-000000000000',
    '11111111-1111-4111-8111-111111111111',
    'authenticated',
    'authenticated',
    'candidate.one@example.test',
    '2026-01-01T00:00:00Z',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '22222222-2222-4222-8222-222222222222',
    'authenticated',
    'authenticated',
    'candidate.two@example.test',
    '2026-01-01T00:00:00Z',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '33333333-3333-4333-8333-333333333333',
    'authenticated',
    'authenticated',
    'pending.candidate@example.test',
    '2026-01-01T00:00:00Z',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    'authenticated',
    'authenticated',
    'recruiter.one@example.test',
    '2026-01-01T00:00:00Z',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
    'authenticated',
    'authenticated',
    'recruiter.two@example.test',
    '2026-01-01T00:00:00Z',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
    'authenticated',
    'authenticated',
    'forged.admin@example.test',
    '2026-01-01T00:00:00Z',
    '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
    '{"role":"admin"}'::jsonb,
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  )
ON CONFLICT (id) DO UPDATE
SET
  email = EXCLUDED.email,
  raw_app_meta_data = EXCLUDED.raw_app_meta_data,
  raw_user_meta_data = EXCLUDED.raw_user_meta_data,
  updated_at = EXCLUDED.updated_at;

INSERT INTO public.users (
  id,
  first_name,
  last_name,
  status,
  role,
  created_at,
  updated_at
)
VALUES
  (
    '11111111-1111-4111-8111-111111111111',
    'Synthetic',
    'Candidate One',
    'active',
    'jobseeker',
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'Synthetic',
    'Candidate Two',
    'active',
    'jobseeker',
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    '33333333-3333-4333-8333-333333333333',
    'Synthetic',
    'Pending Candidate',
    'pending',
    NULL,
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    'Synthetic',
    'Recruiter One',
    'active',
    'recruiter',
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
    'Synthetic',
    'Recruiter Two',
    'active',
    'recruiter',
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
    'Synthetic',
    'Forged Admin',
    'pending',
    NULL,
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  )
ON CONFLICT (id) DO UPDATE
SET
  first_name = EXCLUDED.first_name,
  last_name = EXCLUDED.last_name,
  status = EXCLUDED.status,
  role = EXCLUDED.role,
  created_at = EXCLUDED.created_at,
  updated_at = EXCLUDED.updated_at;

INSERT INTO public.company (
  company_id,
  comp_name,
  comp_industry,
  comp_website,
  comp_size,
  comp_location,
  comp_description,
  comp_founded,
  created_at
)
VALUES
  (
    10,
    'Synthetic SME Alpha',
    'Software',
    'https://alpha.example.test',
    '1-20',
    'Kuala Lumpur',
    'Synthetic company for local authorization tests.',
    2020,
    '2026-01-01T00:00:00Z'
  ),
  (
    20,
    'Synthetic SME Beta',
    'Manufacturing',
    'https://beta.example.test',
    '21-50',
    'Johor Bahru',
    'Second synthetic company for cross-company denial tests.',
    2018,
    '2026-01-01T00:00:00Z'
  )
ON CONFLICT (company_id) DO UPDATE
SET
  comp_name = EXCLUDED.comp_name,
  comp_industry = EXCLUDED.comp_industry,
  comp_website = EXCLUDED.comp_website,
  comp_size = EXCLUDED.comp_size,
  comp_location = EXCLUDED.comp_location,
  comp_description = EXCLUDED.comp_description,
  comp_founded = EXCLUDED.comp_founded,
  created_at = EXCLUDED.created_at;

INSERT INTO public.job_seeker (
  job_seeker_id,
  user_id,
  about_me,
  location,
  created_at
)
VALUES
  (
    100,
    '11111111-1111-4111-8111-111111111111',
    'Synthetic candidate profile one.',
    'Kuala Lumpur',
    '2026-01-01T00:00:00Z'
  ),
  (
    200,
    '22222222-2222-4222-8222-222222222222',
    'Synthetic candidate profile two.',
    'Johor Bahru',
    '2026-01-01T00:00:00Z'
  )
ON CONFLICT (job_seeker_id) DO UPDATE
SET
  user_id = EXCLUDED.user_id,
  about_me = EXCLUDED.about_me,
  location = EXCLUDED.location,
  created_at = EXCLUDED.created_at;

INSERT INTO public.recruiter (
  recruiter_id,
  user_id,
  company_id,
  position,
  created_at
)
VALUES
  (
    10,
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    10,
    'Synthetic Recruiter',
    '2026-01-01T00:00:00Z'
  ),
  (
    20,
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
    20,
    'Synthetic Recruiter',
    '2026-01-01T00:00:00Z'
  )
ON CONFLICT (recruiter_id) DO UPDATE
SET
  user_id = EXCLUDED.user_id,
  company_id = EXCLUDED.company_id,
  position = EXCLUDED.position,
  created_at = EXCLUDED.created_at;

INSERT INTO public.job (
  job_id,
  recruiter_id,
  job_title,
  job_description,
  job_location,
  job_type,
  job_mode,
  job_industry,
  salary_range,
  job_status,
  created_at,
  updated_at
)
VALUES
  (
    1000,
    10,
    'Synthetic Software Engineer',
    'Synthetic open vacancy for local tests.',
    'Kuala Lumpur',
    'Full-time',
    'Hybrid',
    'Software',
    'MYR 5000-7000',
    'open',
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    2000,
    20,
    'Synthetic Operations Executive',
    'Synthetic closed vacancy for denial and history tests.',
    'Johor Bahru',
    'Full-time',
    'On-site',
    'Manufacturing',
    'MYR 3500-4500',
    'closed',
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  )
ON CONFLICT (job_id) DO UPDATE
SET
  recruiter_id = EXCLUDED.recruiter_id,
  job_title = EXCLUDED.job_title,
  job_description = EXCLUDED.job_description,
  job_location = EXCLUDED.job_location,
  job_type = EXCLUDED.job_type,
  job_mode = EXCLUDED.job_mode,
  job_industry = EXCLUDED.job_industry,
  salary_range = EXCLUDED.salary_range,
  job_status = EXCLUDED.job_status,
  created_at = EXCLUDED.created_at,
  updated_at = EXCLUDED.updated_at;

INSERT INTO public.job_requirement (
  job_requirement_id,
  job_id,
  requirement,
  normalized_requirement,
  type,
  weightage,
  created_at
)
VALUES
  (
    1001,
    1000,
    'TypeScript',
    'typescript',
    'skill',
    0.8,
    '2026-01-01T00:00:00Z'
  ),
  (
    2001,
    2000,
    'Operations coordination',
    'operations coordination',
    'skill',
    0.7,
    '2026-01-01T00:00:00Z'
  )
ON CONFLICT (job_requirement_id) DO UPDATE
SET
  job_id = EXCLUDED.job_id,
  requirement = EXCLUDED.requirement,
  normalized_requirement = EXCLUDED.normalized_requirement,
  type = EXCLUDED.type,
  weightage = EXCLUDED.weightage,
  created_at = EXCLUDED.created_at;

INSERT INTO public.resume (
  resume_id,
  job_seeker_id,
  is_profile,
  original_file_path,
  redacted_file_path,
  extracted_skills,
  extracted_education,
  extracted_experiences,
  status,
  filename,
  created_at,
  updated_at
)
VALUES
  (
    5001,
    100,
    true,
    '11111111-1111-4111-8111-111111111111/resume-one.pdf',
    '11111111-1111-4111-8111-111111111111/resume-one-redacted.pdf',
    '["TypeScript"]',
    '[]',
    '[]',
    'processed',
    'synthetic-resume-one.pdf',
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    5002,
    200,
    true,
    '22222222-2222-4222-8222-222222222222/resume-two.pdf',
    '22222222-2222-4222-8222-222222222222/resume-two-redacted.pdf',
    '["Operations"]',
    '[]',
    '[]',
    'processed',
    'synthetic-resume-two.pdf',
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  )
ON CONFLICT (resume_id) DO UPDATE
SET
  job_seeker_id = EXCLUDED.job_seeker_id,
  is_profile = EXCLUDED.is_profile,
  original_file_path = EXCLUDED.original_file_path,
  redacted_file_path = EXCLUDED.redacted_file_path,
  extracted_skills = EXCLUDED.extracted_skills,
  extracted_education = EXCLUDED.extracted_education,
  extracted_experiences = EXCLUDED.extracted_experiences,
  status = EXCLUDED.status,
  filename = EXCLUDED.filename,
  created_at = EXCLUDED.created_at,
  updated_at = EXCLUDED.updated_at;

INSERT INTO public.application (
  application_id,
  job_seeker_id,
  job_id,
  resume_id,
  match_score,
  is_bookmark,
  status,
  created_at,
  updated_at
)
VALUES
  (
    7001,
    100,
    1000,
    5001,
    NULL,
    false,
    'received',
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    7002,
    200,
    2000,
    5002,
    NULL,
    false,
    'received',
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  )
ON CONFLICT (application_id) DO UPDATE
SET
  job_seeker_id = EXCLUDED.job_seeker_id,
  job_id = EXCLUDED.job_id,
  resume_id = EXCLUDED.resume_id,
  match_score = EXCLUDED.match_score,
  is_bookmark = EXCLUDED.is_bookmark,
  status = EXCLUDED.status,
  created_at = EXCLUDED.created_at,
  updated_at = EXCLUDED.updated_at;

INSERT INTO public.notification (
  notification_id,
  user_id,
  application_id,
  message,
  type,
  opened_at,
  created_at,
  updated_at
)
VALUES
  (
    9001,
    '11111111-1111-4111-8111-111111111111',
    7001,
    'Synthetic notification for candidate one.',
    'application',
    NULL,
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  ),
  (
    9002,
    '22222222-2222-4222-8222-222222222222',
    7002,
    'Synthetic notification for candidate two.',
    'application',
    NULL,
    '2026-01-01T00:00:00Z',
    '2026-01-01T00:00:00Z'
  )
ON CONFLICT (notification_id) DO UPDATE
SET
  user_id = EXCLUDED.user_id,
  application_id = EXCLUDED.application_id,
  message = EXCLUDED.message,
  type = EXCLUDED.type,
  opened_at = EXCLUDED.opened_at,
  created_at = EXCLUDED.created_at,
  updated_at = EXCLUDED.updated_at;

SELECT pg_catalog.setval('public.company_company_id_seq', 20, true);
SELECT pg_catalog.setval('public.job_seeker_job_seeker_id_seq', 200, true);
SELECT pg_catalog.setval('public.recruiter_recruiter_id_seq', 20, true);
SELECT pg_catalog.setval('public.job_job_id_seq', 2000, true);
SELECT pg_catalog.setval('public.job_requirement_job_requirement_id_seq', 2001, true);
SELECT pg_catalog.setval('public.resume_resume_id_seq', 5002, true);
SELECT pg_catalog.setval('public.application_application_id_seq', 7002, true);
SELECT pg_catalog.setval('public.notification_notification_id_seq', 9002, true);
