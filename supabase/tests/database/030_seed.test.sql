BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(13);

SELECT is(
  (
    SELECT count(*)
    FROM auth.users
    WHERE id = ANY (ARRAY[
      '11111111-1111-4111-8111-111111111111'::uuid,
      '22222222-2222-4222-8222-222222222222'::uuid,
      '33333333-3333-4333-8333-333333333333'::uuid,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'::uuid,
      'cccccccc-cccc-4ccc-8ccc-ccccccccccc3'::uuid
    ])
  ),
  6::bigint,
  'seed creates the six fixed synthetic Auth actors'
);

SELECT is(
  (
    SELECT count(*)
    FROM auth.users
    WHERE id = ANY (ARRAY[
      '11111111-1111-4111-8111-111111111111'::uuid,
      '22222222-2222-4222-8222-222222222222'::uuid,
      '33333333-3333-4333-8333-333333333333'::uuid,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'::uuid,
      'cccccccc-cccc-4ccc-8ccc-ccccccccccc3'::uuid
    ])
      AND email LIKE '%@example.test'
  ),
  6::bigint,
  'every seeded identity uses a reserved synthetic email domain'
);

SELECT is(
  (
    SELECT count(*)
    FROM public.users
    WHERE id = ANY (ARRAY[
      '11111111-1111-4111-8111-111111111111'::uuid,
      '22222222-2222-4222-8222-222222222222'::uuid,
      '33333333-3333-4333-8333-333333333333'::uuid,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'::uuid,
      'cccccccc-cccc-4ccc-8ccc-ccccccccccc3'::uuid
    ])
  ),
  6::bigint,
  'Auth trigger and seed produce six corresponding public account rows'
);

SELECT is(
  (SELECT count(*) FROM public.job_seeker WHERE job_seeker_id IN (100, 200)),
  2::bigint,
  'seed creates two isolated candidate profiles'
);

SELECT is(
  (SELECT count(*) FROM public.recruiter WHERE recruiter_id IN (10, 20)),
  2::bigint,
  'seed creates two legacy recruiters for denial tests'
);

SELECT is(
  (SELECT count(*) FROM public.company WHERE company_id IN (10, 20)),
  2::bigint,
  'seed creates two synthetic companies'
);

SELECT is(
  (SELECT count(*) FROM public.job WHERE job_id IN (1000, 2000)),
  2::bigint,
  'seed creates one open and one closed synthetic job'
);

SELECT is(
  (
    SELECT count(*)
    FROM public.resume
    WHERE resume_id IN (5001, 5002)
      AND original_file_path !~* '^(https?:)?//'
      AND redacted_file_path !~* '^(https?:)?//'
  ),
  2::bigint,
  'seeded resume metadata uses stable object paths rather than URLs'
);

SELECT is(
  (
    SELECT count(*)
    FROM public.resume AS candidate_resume
    INNER JOIN public.job_seeker AS candidate
      ON candidate.job_seeker_id = candidate_resume.job_seeker_id
    WHERE candidate_resume.original_file_path NOT LIKE candidate.user_id::text || '/%'
      OR candidate_resume.redacted_file_path NOT LIKE candidate.user_id::text || '/%'
      OR candidate_resume.original_file_path ~ '[?#]'
      OR candidate_resume.redacted_file_path ~ '[?#]'
  ),
  0::bigint,
  'seeded resume object keys use their owning Auth UUID prefix'
);

SELECT is(
  (
    SELECT count(*)
    FROM public.application
    WHERE application_id IN (7001, 7002)
      AND match_score IS NULL
  ),
  2::bigint,
  'seed creates two unscored synthetic application histories'
);

SELECT is(
  (
    SELECT count(*)
    FROM public.notification
    WHERE notification_id IN (9001, 9002)
  ),
  2::bigint,
  'seed creates one notification per candidate'
);

SELECT ok(
  EXISTS (
    SELECT 1
    FROM public.users AS account
    WHERE account.id = '33333333-3333-4333-8333-333333333333'
      AND account.status = 'pending'
      AND account.role IS NULL
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.job_seeker AS candidate
    WHERE candidate.user_id = '33333333-3333-4333-8333-333333333333'
  ),
  'pending candidate fixture starts before profile creation'
);

SELECT ok(
  EXISTS (
    SELECT 1
    FROM public.users AS account
    WHERE account.id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3'
      AND account.status = 'pending'
      AND account.role IS NULL
  )
  AND EXISTS (
    SELECT 1
    FROM auth.users AS auth_account
    WHERE auth_account.id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3'
      AND auth_account.raw_user_meta_data ->> 'role' = 'admin'
  ),
  'forged user metadata fixture has no trusted public authorization state'
);

SELECT * FROM finish();
ROLLBACK;
