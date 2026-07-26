BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(35);

SELECT set_config(
  'request.jwt.claim.sub',
  '33333333-3333-4333-8333-333333333333',
  true
);
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}',
  true
);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*) FROM public.users),
  1::bigint,
  'pending users can read only their own account row'
);

SELECT is(
  (SELECT count(*) FROM public.company),
  0::bigint,
  'pending users cannot browse candidate catalog data'
);

SELECT throws_ok(
  $$
    UPDATE public.users
    SET role = 'jobseeker', status = 'active'
    WHERE id = '33333333-3333-4333-8333-333333333333'
  $$,
  '42501',
  NULL,
  'candidate activation is denied before an owned candidate profile exists'
);

SELECT lives_ok(
  $$
    INSERT INTO public.job_seeker (user_id, about_me, location)
    VALUES (
      '33333333-3333-4333-8333-333333333333',
      'Synthetic onboarding test profile.',
      'Kuala Lumpur'
    )
  $$,
  'a pending user can create exactly their own candidate profile'
);

SELECT lives_ok(
  $$
    INSERT INTO public.job_seeker (user_id, about_me, location)
    VALUES (
      '33333333-3333-4333-8333-333333333333',
      'Synthetic onboarding retry profile.',
      'Selangor'
    )
    ON CONFLICT (user_id) DO UPDATE
    SET
      about_me = EXCLUDED.about_me,
      location = EXCLUDED.location
  $$,
  'a pending onboarding retry can safely upsert its existing candidate profile'
);

SELECT is(
  (
    SELECT count(*)
    FROM public.job_seeker
    WHERE user_id = '33333333-3333-4333-8333-333333333333'
      AND about_me = 'Synthetic onboarding retry profile.'
      AND location = 'Selangor'
  ),
  1::bigint,
  'an onboarding retry updates one owned profile without creating a duplicate'
);

SELECT lives_ok(
  $$
    UPDATE public.users
    SET
      role = 'jobseeker',
      status = 'active',
      first_name = 'Synthetic',
      last_name = 'Activated Candidate'
    WHERE id = '33333333-3333-4333-8333-333333333333'
  $$,
  'the fixed pending candidate transition succeeds after profile creation'
);

SELECT is(
  (
    SELECT role::text || ':' || status::text
    FROM public.users
    WHERE id = '33333333-3333-4333-8333-333333333333'
  ),
  'jobseeker:active',
  'candidate activation persists the fixed public role and status'
);

SELECT throws_ok(
  $$
    UPDATE public.users
    SET role = 'recruiter'
    WHERE id = '33333333-3333-4333-8333-333333333333'
  $$,
  '42501',
  NULL,
  'an activated candidate cannot self-promote to recruiter'
);

RESET ROLE;

SELECT set_config(
  'request.jwt.claim.sub',
  '11111111-1111-4111-8111-111111111111',
  true
);
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*) FROM public.users),
  1::bigint,
  'candidate one cannot read another user row'
);

SELECT lives_ok(
  $$
    UPDATE public.users
    SET first_name = 'Synthetic Updated'
    WHERE id = '11111111-1111-4111-8111-111111111111'
  $$,
  'a candidate can update an allowed own profile field'
);

SELECT results_eq(
  $$
    WITH changed AS (
      UPDATE public.users
      SET first_name = 'Cross-user mutation'
      WHERE id = '22222222-2222-4222-8222-222222222222'
      RETURNING id
    )
    SELECT count(*)::bigint FROM changed
  $$,
  $$ VALUES (0::bigint) $$,
  'cross-user profile updates match no rows'
);

SELECT is(
  (SELECT count(*) FROM public.job WHERE job_id = 1000),
  1::bigint,
  'an active candidate can read an open job'
);

SELECT is(
  (SELECT count(*) FROM public.job WHERE job_id = 2000),
  0::bigint,
  'a candidate cannot read another candidate historical closed job'
);

SELECT is(
  (SELECT count(*) FROM public.recruiter WHERE recruiter_id = 10),
  1::bigint,
  'a candidate can read recruiter metadata tied to a visible job'
);

SELECT is(
  (SELECT count(*) FROM public.recruiter WHERE recruiter_id = 20),
  0::bigint,
  'a candidate cannot read recruiter metadata for an invisible job'
);

SELECT is(
  (SELECT count(*) FROM public.resume),
  1::bigint,
  'a candidate can read only their own resume metadata'
);

SELECT is(
  (SELECT count(*) FROM public.application),
  1::bigint,
  'a candidate can read only their own applications'
);

SELECT throws_ok(
  $$
    INSERT INTO public.application (
      job_seeker_id,
      job_id,
      resume_id,
      match_score,
      is_bookmark,
      status
    )
    VALUES (100, 1000, 5002, NULL, false, 'received')
  $$,
  '42501',
  NULL,
  'a candidate cannot submit another candidate resume'
);

SELECT throws_ok(
  $$
    INSERT INTO public.application (
      job_seeker_id,
      job_id,
      resume_id,
      match_score,
      is_bookmark,
      status
    )
    VALUES (100, 2000, 5001, NULL, false, 'received')
  $$,
  '42501',
  NULL,
  'a candidate cannot submit an application to a closed job'
);

SELECT throws_ok(
  $$
    UPDATE public.application
    SET status = 'shortlisted'
    WHERE application_id = 7001
  $$,
  '42501',
  NULL,
  'a candidate cannot shortlist their own application'
);

SELECT throws_ok(
  $$
    UPDATE public.application
    SET match_score = 99
    WHERE application_id = 7001
  $$,
  '42501',
  NULL,
  'a candidate cannot set their own match score'
);

SELECT lives_ok(
  $$
    UPDATE public.application
    SET status = 'withdrawn', updated_at = statement_timestamp()
    WHERE application_id = 7001
  $$,
  'a candidate can withdraw an eligible own application'
);

SELECT is(
  (
    SELECT status::text
    FROM public.application
    WHERE application_id = 7001
  ),
  'withdrawn',
  'the allowed withdrawal transition is persisted'
);

SELECT throws_ok(
  $$
    UPDATE public.resume
    SET status = 'uploaded'
    WHERE resume_id = 5001
  $$,
  '42501',
  NULL,
  'a candidate cannot reverse a processed resume lifecycle'
);

SELECT lives_ok(
  $$
    UPDATE public.resume
    SET status = 'deleted', is_profile = false
    WHERE resume_id = 5001
  $$,
  'a candidate can soft-delete an owned resume'
);

SELECT is(
  (SELECT count(*) FROM public.notification),
  1::bigint,
  'a candidate can read only their own notifications'
);

SELECT throws_ok(
  $$
    INSERT INTO public.notification (user_id, message, type)
    VALUES (
      '11111111-1111-4111-8111-111111111111',
      'Forged notification',
      'general'
    )
  $$,
  '42501',
  NULL,
  'a candidate cannot forge a system notification'
);

RESET ROLE;

SELECT set_config(
  'request.jwt.claim.sub',
  '22222222-2222-4222-8222-222222222222',
  true
);
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}',
  true
);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*) FROM public.job WHERE job_id = 2000),
  1::bigint,
  'a candidate retains read access to their own historical closed job'
);

RESET ROLE;

SELECT set_config(
  'request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  true
);
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","role":"authenticated"}',
  true
);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*) FROM public.users),
  1::bigint,
  'a legacy recruiter can read only their own account row'
);

SELECT is(
  (SELECT count(*) FROM public.company),
  0::bigint,
  'legacy recruiter company access is disabled until protected membership exists'
);

SELECT throws_ok(
  $$
    INSERT INTO public.job (
      recruiter_id,
      job_title,
      job_status
    )
    VALUES (10, 'Unauthorized legacy recruiter job', 'draft')
  $$,
  '42501',
  NULL,
  'legacy recruiter job creation is denied at the privilege boundary'
);

RESET ROLE;

SELECT set_config(
  'request.jwt.claim.sub',
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
  true
);
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-cccc-4ccc-8ccc-ccccccccccc3","role":"authenticated","app_metadata":{"role":"admin"},"user_metadata":{"role":"admin"}}',
  true
);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*) FROM public.application),
  0::bigint,
  'forged admin metadata grants no application access'
);

SELECT is(
  (SELECT count(*) FROM public.company),
  0::bigint,
  'forged admin metadata grants no company access'
);

RESET ROLE;
SET LOCAL ROLE service_role;

SELECT throws_ok(
  $$ SELECT count(*) FROM public.users $$,
  '42501',
  NULL,
  'service_role cannot reach the contained legacy users table'
);

RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
