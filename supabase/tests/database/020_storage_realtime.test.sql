BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(24);

INSERT INTO storage.objects (bucket_id, name, owner_id)
VALUES
  (
    'profile-pictures',
    '11111111-1111-4111-8111-111111111111/avatar.webp',
    '11111111-1111-4111-8111-111111111111'
  ),
  (
    'resumes-original',
    '11111111-1111-4111-8111-111111111111/resume-one.pdf',
    '11111111-1111-4111-8111-111111111111'
  ),
  (
    'resumes-original',
    '22222222-2222-4222-8222-222222222222/resume-two.pdf',
    '22222222-2222-4222-8222-222222222222'
  ),
  (
    'resumes-redacted',
    '11111111-1111-4111-8111-111111111111/resume-one-redacted.pdf',
    '11111111-1111-4111-8111-111111111111'
  )
ON CONFLICT (bucket_id, name) DO UPDATE
SET owner_id = EXCLUDED.owner_id;

SELECT is(
  (
    SELECT count(*)
    FROM storage.buckets
    WHERE id = ANY (ARRAY[
      'profile-pictures',
      'resumes-original',
      'resumes-redacted'
    ])
  ),
  3::bigint,
  'all three private application buckets exist'
);

SELECT is(
  (
    SELECT count(*)
    FROM storage.buckets
    WHERE id = ANY (ARRAY[
      'profile-pictures',
      'resumes-original',
      'resumes-redacted'
    ])
      AND public
  ),
  0::bigint,
  'application Storage buckets are not public'
);

SELECT is(
  (
    SELECT file_size_limit
    FROM storage.buckets
    WHERE id = 'profile-pictures'
  ),
  5242880::bigint,
  'profile pictures have a 5 MiB bucket limit'
);

SELECT ok(
  (
    SELECT
      allowed_mime_types @> ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
      AND allowed_mime_types <@ ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
    FROM storage.buckets
    WHERE id = 'profile-pictures'
  ),
  'profile pictures accept only JPEG, PNG, and WebP'
);

SELECT is(
  (
    SELECT count(*)
    FROM storage.buckets
    WHERE id IN ('resumes-original', 'resumes-redacted')
      AND file_size_limit = 52428800
  ),
  2::bigint,
  'resume buckets have explicit 50 MiB limits'
);

SELECT is(
  (
    SELECT count(*)
    FROM storage.buckets
    WHERE id IN ('resumes-original', 'resumes-redacted')
      AND allowed_mime_types @> ARRAY[
        'application/pdf',
        'image/jpeg',
        'image/png'
      ]::text[]
      AND allowed_mime_types <@ ARRAY[
        'application/pdf',
        'image/jpeg',
        'image/png'
      ]::text[]
  ),
  2::bigint,
  'resume buckets accept only PDF, JPEG, and PNG'
);

SELECT ok(
  (
    SELECT relrowsecurity
    FROM pg_catalog.pg_class
    WHERE oid = 'storage.objects'::regclass
  )
  AND (
    SELECT relrowsecurity
    FROM pg_catalog.pg_class
    WHERE oid = 'storage.buckets'::regclass
  ),
  'Storage objects and buckets enforce RLS'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_policy
    WHERE polrelid = 'storage.objects'::regclass
  ),
  3::bigint,
  'Storage object policy surface is the three-policy read allowlist'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_policy
    WHERE polrelid = 'storage.objects'::regclass
      AND polcmd = 'w'
      AND (polqual IS NULL OR polwithcheck IS NULL)
  ),
  0::bigint,
  'Storage UPDATE policies have USING and WITH CHECK expressions'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
  ),
  1::bigint,
  'Realtime publication contains exactly one table across all schemas'
);

SELECT is(
  (
    SELECT format('%I.%I', schemaname, tablename)
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
  ),
  'public.notification',
  'public.notification is the complete Realtime table allowlist'
);

SELECT ok(
  (
    SELECT pubinsert AND pubupdate AND NOT pubdelete AND NOT pubtruncate
    FROM pg_catalog.pg_publication
    WHERE pubname = 'supabase_realtime'
  ),
  'Realtime publishes INSERT and UPDATE but not DELETE or TRUNCATE'
);

SELECT is(
  (
    SELECT relreplident::text
    FROM pg_catalog.pg_class
    WHERE oid = 'public.notification'::regclass
  ),
  'd',
  'notification uses default primary-key replica identity'
);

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

SELECT throws_ok(
  $$
    INSERT INTO storage.objects (bucket_id, name, owner_id)
    VALUES (
      'profile-pictures',
      '11111111-1111-4111-8111-111111111111/new-avatar.webp',
      '11111111-1111-4111-8111-111111111111'
    )
  $$,
  '42501',
  NULL,
  'browser profile-picture writes remain denied pending a stable-path contract'
);

SELECT is(
  (
    SELECT count(*)
    FROM storage.objects
    WHERE bucket_id = 'profile-pictures'
      AND name = '11111111-1111-4111-8111-111111111111/avatar.webp'
  ),
  1::bigint,
  'a candidate can select their own profile object'
);

SELECT throws_ok(
  $$
    INSERT INTO storage.objects (bucket_id, name, owner_id)
    VALUES (
      'profile-pictures',
      '22222222-2222-4222-8222-222222222222/cross-user.webp',
      '11111111-1111-4111-8111-111111111111'
    )
  $$,
  '42501',
  NULL,
  'a candidate cannot insert under another UUID prefix'
);

SELECT results_eq(
  $$
    WITH changed AS (
      UPDATE storage.objects
      SET name = '22222222-2222-4222-8222-222222222222/moved.webp'
      WHERE bucket_id = 'profile-pictures'
        AND name = '11111111-1111-4111-8111-111111111111/avatar.webp'
      RETURNING id
    )
    SELECT count(*)::bigint FROM changed
  $$,
  $$ VALUES (0::bigint) $$,
  'a candidate cannot move an owned object into another UUID prefix'
);

SELECT is(
  (
    SELECT count(*)
    FROM storage.objects
    WHERE bucket_id = 'resumes-original'
  ),
  1::bigint,
  'a candidate can select only their own original resume object'
);

SELECT is(
  (
    SELECT count(*)
    FROM storage.objects
    WHERE bucket_id = 'resumes-redacted'
  ),
  1::bigint,
  'a candidate can select only their own redacted resume object'
);

SELECT throws_ok(
  $$
    INSERT INTO storage.objects (bucket_id, name, owner_id)
    VALUES (
      'resumes-original',
      '11111111-1111-4111-8111-111111111111/unvalidated.pdf',
      '11111111-1111-4111-8111-111111111111'
    )
  $$,
  '42501',
  NULL,
  'browser resume uploads remain denied pending validated backend ingestion'
);

SELECT throws_ok(
  $$
    DELETE FROM storage.objects
    WHERE bucket_id = 'profile-pictures'
      AND name = '11111111-1111-4111-8111-111111111111/avatar.webp'
  $$,
  '42501',
  NULL,
  'browser profile-picture deletion remains denied pending a stable-path contract'
);

RESET ROLE;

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
  (SELECT count(*) FROM storage.objects),
  0::bigint,
  'a pending account cannot read private application objects'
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
  (SELECT count(*) FROM storage.objects),
  0::bigint,
  'a legacy recruiter cannot read private candidate objects'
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
  (
    SELECT count(*)
    FROM storage.objects
    WHERE bucket_id = 'resumes-original'
      AND name = '11111111-1111-4111-8111-111111111111/resume-one.pdf'
  ),
  0::bigint,
  'a second candidate cannot read the first candidate resume object'
);

RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
