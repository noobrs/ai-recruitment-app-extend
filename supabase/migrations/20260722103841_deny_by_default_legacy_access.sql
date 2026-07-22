-- VIN-8 Phase 0 containment for the legacy schema.
--
-- This migration intentionally preserves only the authenticated candidate
-- paths that can be expressed safely with the legacy model. Staff
-- provisioning and recruiter writes remain denied until organizations,
-- protected memberships, invitations, and FastAPI authorization exist.

-- Reassert the separately committed emergency boundary before installing the
-- reviewed candidate access. If a preflight below rejects managed-project
-- drift, this migration rolls back to the denied state established by
-- 20260722103840_emergency_deny_legacy_access.sql.
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.application ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_requirement ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_seeker ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruiter ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.application FORCE ROW LEVEL SECURITY;
ALTER TABLE public.company FORCE ROW LEVEL SECURITY;
ALTER TABLE public.job FORCE ROW LEVEL SECURITY;
ALTER TABLE public.job_requirement FORCE ROW LEVEL SECURITY;
ALTER TABLE public.job_seeker FORCE ROW LEVEL SECURITY;
ALTER TABLE public.notification FORCE ROW LEVEL SECURITY;
ALTER TABLE public.recruiter FORCE ROW LEVEL SECURITY;
ALTER TABLE public.resume FORCE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;

-- The legacy auth trigger is outside the public schema dump and may still
-- depend on public.handle_new_user() in an existing managed project.
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.cleanup_incomplete_users(integer);
DROP FUNCTION IF EXISTS public.is_user_onboarded(uuid);
DROP FUNCTION IF EXISTS public.handle_new_user();

-- Stop before any selective grant if the managed project does not match the
-- reviewed legacy relation, column, or policy inventory.
DO $assert_legacy_schema_fingerprint$
DECLARE
  incompatible_tables text;
  unexpected_tables text;
BEGIN
  WITH expected(table_name, required_columns) AS (
    VALUES
      (
        'application',
        ARRAY[
          'application_id', 'job_seeker_id', 'job_id', 'resume_id',
          'match_score', 'is_bookmark', 'status', 'created_at', 'updated_at'
        ]::text[]
      ),
      (
        'company',
        ARRAY[
          'company_id', 'comp_name', 'comp_industry', 'comp_website',
          'created_at', 'comp_logo_path', 'comp_size', 'comp_location',
          'comp_rating', 'comp_description', 'comp_founded'
        ]::text[]
      ),
      (
        'job',
        ARRAY[
          'job_id', 'recruiter_id', 'job_title', 'job_description',
          'job_location', 'job_benefits', 'job_type', 'job_mode',
          'job_industry', 'salary_range', 'job_status', 'created_at',
          'updated_at'
        ]::text[]
      ),
      (
        'job_requirement',
        ARRAY[
          'job_requirement_id', 'job_id', 'requirement',
          'normalized_requirement', 'type', 'weightage', 'created_at'
        ]::text[]
      ),
      (
        'job_seeker',
        ARRAY['job_seeker_id', 'user_id', 'about_me', 'location', 'created_at']::text[]
      ),
      (
        'notification',
        ARRAY[
          'notification_id', 'user_id', 'application_id', 'message', 'type',
          'opened_at', 'created_at', 'updated_at'
        ]::text[]
      ),
      (
        'recruiter',
        ARRAY['recruiter_id', 'user_id', 'company_id', 'position', 'created_at']::text[]
      ),
      (
        'resume',
        ARRAY[
          'resume_id', 'job_seeker_id', 'is_profile', 'original_file_path',
          'redacted_file_path', 'extracted_skills', 'extracted_education',
          'extracted_experiences', 'status', 'feedback', 'created_at',
          'updated_at', 'filename'
        ]::text[]
      ),
      (
        'users',
        ARRAY[
          'id', 'first_name', 'last_name', 'profile_picture_path', 'status',
          'role', 'created_at', 'updated_at'
        ]::text[]
      )
  ),
  actual AS (
    SELECT
      columns.table_name,
      array_agg(columns.column_name::text ORDER BY columns.ordinal_position) AS columns
    FROM information_schema.columns AS columns
    WHERE columns.table_schema = 'public'
    GROUP BY columns.table_name
  )
  SELECT string_agg(expected.table_name, ', ' ORDER BY expected.table_name)
  INTO incompatible_tables
  FROM expected
  LEFT JOIN actual USING (table_name)
  WHERE actual.columns IS NULL
    OR expected.required_columns <> actual.columns;

  SELECT string_agg(relation.relname, ', ' ORDER BY relation.relname)
  INTO unexpected_tables
  FROM pg_catalog.pg_class AS relation
  INNER JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname <> ALL (ARRAY[
      'application',
      'company',
      'job',
      'job_requirement',
      'job_seeker',
      'notification',
      'recruiter',
      'resume',
      'users'
    ]);

  IF incompatible_tables IS NOT NULL OR unexpected_tables IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '42P01',
      MESSAGE = 'VIN-8 preflight failed: the public schema differs from the reviewed legacy fingerprint',
      DETAIL = format(
        'missing/incompatible tables: %s; unexpected tables: %s',
        COALESCE(incompatible_tables, 'none'),
        COALESCE(unexpected_tables, 'none')
      ),
      HINT = 'Keep the emergency deny migration applied and reconcile schema drift under owner review.';
  END IF;
END;
$assert_legacy_schema_fingerprint$;

-- Any surviving user-defined trigger can run before or after a reviewed guard
-- and mutate protected fields. The emergency migration removed the one known
-- legacy auth trigger, so every remaining trigger in this boundary is drift.
DO $assert_legacy_trigger_inventory$
DECLARE
  unexpected_triggers text;
BEGIN
  SELECT string_agg(
    format('%I.%I:%I', namespace.nspname, relation.relname, trigger.tgname),
    ', '
    ORDER BY namespace.nspname, relation.relname, trigger.tgname
  )
  INTO unexpected_triggers
  FROM pg_catalog.pg_trigger AS trigger
  INNER JOIN pg_catalog.pg_class AS relation
    ON relation.oid = trigger.tgrelid
  INNER JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE NOT trigger.tgisinternal
    AND (
      (namespace.nspname = 'auth' AND relation.relname = 'users')
      OR (
        namespace.nspname = 'public'
        AND relation.relname = ANY (ARRAY[
          'application',
          'company',
          'job',
          'job_requirement',
          'job_seeker',
          'notification',
          'recruiter',
          'resume',
          'users'
        ])
      )
    );

  IF unexpected_triggers IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'VIN-8 preflight failed: unreviewed triggers exist on authorization-boundary tables',
      DETAIL = unexpected_triggers,
      HINT = 'Keep the emergency deny migration applied and reconcile every trigger under owner review.';
  END IF;
END;
$assert_legacy_trigger_inventory$;

-- The candidate ownership helpers rely on exact identity uniqueness and
-- foreign-key relationships. Validate the reviewed constraints structurally,
-- and reject additional constraints rather than silently adopting drift.
DO $assert_authorization_constraints$
DECLARE
  expected_constraint record;
  constraint_matches boolean;
  unexpected_constraints text;
  resume_profile_index_matches boolean;
BEGIN
  FOR expected_constraint IN
    SELECT *
    FROM (VALUES
      ('application_pkey', 'application', 'p', ARRAY['application_id']::text[], NULL::text, NULL::text[], NULL::text),
      ('company_pkey', 'company', 'p', ARRAY['company_id']::text[], NULL::text, NULL::text[], NULL::text),
      ('job_pkey', 'job', 'p', ARRAY['job_id']::text[], NULL::text, NULL::text[], NULL::text),
      ('job_requirement_pkey', 'job_requirement', 'p', ARRAY['job_requirement_id']::text[], NULL::text, NULL::text[], NULL::text),
      ('job_seeker_pkey', 'job_seeker', 'p', ARRAY['job_seeker_id']::text[], NULL::text, NULL::text[], NULL::text),
      ('job_seeker_user_id_key', 'job_seeker', 'u', ARRAY['user_id']::text[], NULL::text, NULL::text[], NULL::text),
      ('notification_pkey', 'notification', 'p', ARRAY['notification_id']::text[], NULL::text, NULL::text[], NULL::text),
      ('recruiter_pkey', 'recruiter', 'p', ARRAY['recruiter_id']::text[], NULL::text, NULL::text[], NULL::text),
      ('recruiter_user_id_key', 'recruiter', 'u', ARRAY['user_id']::text[], NULL::text, NULL::text[], NULL::text),
      ('resume_pkey', 'resume', 'p', ARRAY['resume_id']::text[], NULL::text, NULL::text[], NULL::text),
      ('users_pkey', 'users', 'p', ARRAY['id']::text[], NULL::text, NULL::text[], NULL::text),
      ('application_job_id_fkey', 'application', 'f', ARRAY['job_id']::text[], 'public.job', ARRAY['job_id']::text[], 'c'),
      ('application_job_seeker_id_fkey', 'application', 'f', ARRAY['job_seeker_id']::text[], 'public.job_seeker', ARRAY['job_seeker_id']::text[], 'c'),
      ('application_resume_id_fkey', 'application', 'f', ARRAY['resume_id']::text[], 'public.resume', ARRAY['resume_id']::text[], 'c'),
      ('job_recruiter_id_fkey', 'job', 'f', ARRAY['recruiter_id']::text[], 'public.recruiter', ARRAY['recruiter_id']::text[], 'c'),
      ('job_requirement_job_id_fkey', 'job_requirement', 'f', ARRAY['job_id']::text[], 'public.job', ARRAY['job_id']::text[], 'c'),
      ('job_seeker_user_id_fkey', 'job_seeker', 'f', ARRAY['user_id']::text[], 'public.users', ARRAY['id']::text[], 'c'),
      ('notification_application_id_fkey', 'notification', 'f', ARRAY['application_id']::text[], 'public.application', ARRAY['application_id']::text[], 'c'),
      ('notification_user_id_fkey', 'notification', 'f', ARRAY['user_id']::text[], 'public.users', ARRAY['id']::text[], 'c'),
      ('recruiter_company_id_fkey', 'recruiter', 'f', ARRAY['company_id']::text[], 'public.company', ARRAY['company_id']::text[], 'c'),
      ('recruiter_user_id_fkey', 'recruiter', 'f', ARRAY['user_id']::text[], 'public.users', ARRAY['id']::text[], 'c'),
      ('resume_job_seeker_id_fkey', 'resume', 'f', ARRAY['job_seeker_id']::text[], 'public.job_seeker', ARRAY['job_seeker_id']::text[], 'c'),
      ('users_id_fkey', 'users', 'f', ARRAY['id']::text[], 'auth.users', ARRAY['id']::text[], 'c')
    ) AS expected(
      constraint_name,
      table_name,
      constraint_type,
      source_columns,
      reference_relation,
      reference_columns,
      delete_action
    )
  LOOP
    SELECT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_constraint AS constraint_record
      WHERE constraint_record.conname = expected_constraint.constraint_name
        AND constraint_record.conrelid = to_regclass(
          format('public.%I', expected_constraint.table_name)
        )
        AND constraint_record.contype::text = expected_constraint.constraint_type
        AND constraint_record.convalidated
        AND constraint_record.conkey = (
          SELECT array_agg(attribute.attnum::smallint ORDER BY requested.ordinality)
          FROM unnest(expected_constraint.source_columns)
            WITH ORDINALITY AS requested(column_name, ordinality)
          INNER JOIN pg_catalog.pg_attribute AS attribute
            ON attribute.attrelid = constraint_record.conrelid
            AND attribute.attname = requested.column_name
            AND NOT attribute.attisdropped
        )
        AND (
          constraint_record.contype <> 'f'
          OR (
            constraint_record.confrelid = to_regclass(expected_constraint.reference_relation)
            AND constraint_record.confkey = (
              SELECT array_agg(attribute.attnum::smallint ORDER BY requested.ordinality)
              FROM unnest(expected_constraint.reference_columns)
                WITH ORDINALITY AS requested(column_name, ordinality)
              INNER JOIN pg_catalog.pg_attribute AS attribute
                ON attribute.attrelid = constraint_record.confrelid
                AND attribute.attname = requested.column_name
                AND NOT attribute.attisdropped
            )
            AND constraint_record.confdeltype::text = expected_constraint.delete_action
          )
        )
    )
    INTO constraint_matches;

    IF NOT constraint_matches THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = format(
          'VIN-8 preflight failed: authorization constraint %s does not match the reviewed baseline',
          expected_constraint.constraint_name
        ),
        HINT = 'Keep the emergency deny migration applied and reconcile constraint drift under owner review.';
    END IF;
  END LOOP;

  SELECT string_agg(
    format('%I.%I:%I', namespace.nspname, relation.relname, constraint_record.conname),
    ', '
    ORDER BY relation.relname, constraint_record.conname
  )
  INTO unexpected_constraints
  FROM pg_catalog.pg_constraint AS constraint_record
  INNER JOIN pg_catalog.pg_class AS relation
    ON relation.oid = constraint_record.conrelid
  INNER JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relname = ANY (ARRAY[
      'application',
      'company',
      'job',
      'job_requirement',
      'job_seeker',
      'notification',
      'recruiter',
      'resume',
      'users'
    ])
    AND NOT (
      (
        relation.relname = 'application'
        AND constraint_record.conname IN (
          'application_job_id_fkey',
          'application_job_seeker_id_fkey',
          'application_pkey',
          'application_resume_id_fkey'
        )
      )
      OR (
        relation.relname = 'company'
        AND constraint_record.conname = 'company_pkey'
      )
      OR (
        relation.relname = 'job'
        AND constraint_record.conname IN ('job_pkey', 'job_recruiter_id_fkey')
      )
      OR (
        relation.relname = 'job_requirement'
        AND constraint_record.conname IN (
          'job_requirement_job_id_fkey',
          'job_requirement_pkey'
        )
      )
      OR (
        relation.relname = 'job_seeker'
        AND constraint_record.conname IN (
          'job_seeker_pkey',
          'job_seeker_user_id_fkey',
          'job_seeker_user_id_key'
        )
      )
      OR (
        relation.relname = 'notification'
        AND constraint_record.conname IN (
          'notification_application_id_fkey',
          'notification_pkey',
          'notification_user_id_fkey'
        )
      )
      OR (
        relation.relname = 'recruiter'
        AND constraint_record.conname IN (
          'recruiter_company_id_fkey',
          'recruiter_pkey',
          'recruiter_user_id_fkey',
          'recruiter_user_id_key'
        )
      )
      OR (
        relation.relname = 'resume'
        AND constraint_record.conname IN (
          'resume_job_seeker_id_fkey',
          'resume_pkey'
        )
      )
      OR (
        relation.relname = 'users'
        AND constraint_record.conname IN ('users_id_fkey', 'users_pkey')
      )
    );

  IF unexpected_constraints IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'VIN-8 preflight failed: unreviewed public constraints exist',
      DETAIL = unexpected_constraints,
      HINT = 'Keep the emergency deny migration applied and reconcile every constraint under owner review.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index AS index_record
    INNER JOIN pg_catalog.pg_class AS index_relation
      ON index_relation.oid = index_record.indexrelid
    WHERE index_relation.relnamespace = 'public'::regnamespace
      AND index_relation.relname = 'uq_resume_profile_one'
      AND index_record.indrelid = 'public.resume'::regclass
      AND index_record.indisunique
      AND index_record.indisvalid
      AND index_record.indisready
      AND index_record.indnkeyatts = 1
      AND index_record.indkey::text = (
        SELECT attribute.attnum::text
        FROM pg_catalog.pg_attribute AS attribute
        WHERE attribute.attrelid = 'public.resume'::regclass
          AND attribute.attname = 'job_seeker_id'
          AND NOT attribute.attisdropped
      )
      AND pg_catalog.pg_get_expr(index_record.indpred, index_record.indrelid)
        = '(is_profile = true)'
  )
  INTO resume_profile_index_matches;

  IF NOT resume_profile_index_matches THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'VIN-8 preflight failed: the one-profile-resume index differs from the reviewed baseline',
      HINT = 'Keep the emergency deny migration applied and reconcile index drift under owner review.';
  END IF;
END;
$assert_authorization_constraints$;

DO $assert_public_policy_inventory$
DECLARE
  unexpected_policies text;
BEGIN
  SELECT string_agg(format('%I.%I:%I', schemaname, tablename, policyname), ', ')
  INTO unexpected_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public'
    AND policyname NOT IN (
      'Anyone can view active jobs',
      'Anyone can view companies',
      'Anyone can view requirements for active jobs',
      'Auth service can insert user rows',
      'Auth service can select user rows',
      'Auth service can update user rows',
      'Job seekers can delete own resumes',
      'Job seekers can insert own applications',
      'Job seekers can insert own profile',
      'Job seekers can insert own resumes',
      'Job seekers can update own applications',
      'Job seekers can update own profile',
      'Job seekers can update own resumes',
      'Job seekers can view own applications',
      'Job seekers can view own profile',
      'Job seekers can view own resumes',
      'Recruiters can delete own jobs',
      'Recruiters can insert companies',
      'Recruiters can insert own jobs',
      'Recruiters can insert own profile',
      'Recruiters can manage own job requirements',
      'Recruiters can update application status',
      'Recruiters can update own jobs',
      'Recruiters can update own profile',
      'Recruiters can update their company',
      'Recruiters can view applications to their jobs',
      'Recruiters can view job seeker profiles',
      'Recruiters can view own jobs',
      'Recruiters can view own profile',
      'Recruiters can view resumes for applications',
      'System can insert notifications',
      'Users can insert own record',
      'Users can update own notifications',
      'Users can update own record',
      'Users can view own notifications',
      'Users can view own record'
    );

  IF unexpected_policies IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'VIN-8 preflight failed: unreviewed public policies exist',
      DETAIL = unexpected_policies,
      HINT = 'Keep the emergency deny migration applied and reconcile each policy under owner review.';
  END IF;
END;
$assert_public_policy_inventory$;

DO $assert_current_application_uniqueness$
DECLARE
  duplicate_pair_count bigint;
BEGIN
  SELECT count(*)
  INTO duplicate_pair_count
  FROM (
    SELECT 1
    FROM public.application
    WHERE status IN (
      'unknown'::public.application_status_enum,
      'received'::public.application_status_enum,
      'shortlisted'::public.application_status_enum
    )
    GROUP BY job_seeker_id, job_id
    HAVING count(*) > 1
  ) AS duplicate_pairs;

  IF duplicate_pair_count > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = '23505',
      MESSAGE = format(
        'VIN-8 preflight failed: %s candidate/job pair(s) have duplicate current applications',
        duplicate_pair_count
      ),
      HINT = 'Resolve the duplicate lifecycle rows under owner review before applying this migration.';
  END IF;
END;
$assert_current_application_uniqueness$;

DO $assert_stable_private_object_paths$
DECLARE
  unsafe_profile_path_count bigint;
  unsafe_resume_path_count bigint;
BEGIN
  SELECT count(*)
  INTO unsafe_profile_path_count
  FROM public.users AS account
  WHERE account.profile_picture_path IS NOT NULL
    AND (
      account.profile_picture_path NOT LIKE account.id::text || '/%'
      OR length(account.profile_picture_path) <= 37
      OR account.profile_picture_path ~* '(^|:)//'
      OR account.profile_picture_path ~ '[?#]'
    );

  SELECT count(*)
  INTO unsafe_resume_path_count
  FROM public.resume AS candidate_resume
  INNER JOIN public.job_seeker AS candidate
    ON candidate.job_seeker_id = candidate_resume.job_seeker_id
  WHERE (
      candidate_resume.original_file_path NOT LIKE candidate.user_id::text || '/%'
      OR length(candidate_resume.original_file_path) <= 37
      OR candidate_resume.original_file_path ~* '(^|:)//'
      OR candidate_resume.original_file_path ~ '[?#]'
    )
    OR (
      candidate_resume.redacted_file_path IS NOT NULL
      AND (
        candidate_resume.redacted_file_path NOT LIKE candidate.user_id::text || '/%'
        OR length(candidate_resume.redacted_file_path) <= 37
        OR candidate_resume.redacted_file_path ~* '(^|:)//'
        OR candidate_resume.redacted_file_path ~ '[?#]'
      )
    );

  IF unsafe_profile_path_count > 0 OR unsafe_resume_path_count > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = format(
        'VIN-8 preflight failed: %s profile-picture and %s resume row(s) use URL-backed or unstable object paths',
        unsafe_profile_path_count,
        unsafe_resume_path_count
      ),
      HINT = 'Revoke long-lived links and migrate reviewed rows to UUID-prefixed private object keys before applying this migration.';
  END IF;
END;
$assert_stable_private_object_paths$;

DO $assert_storage_policy_inventory$
DECLARE
  unexpected_policies text;
  rls_disabled_count bigint;
BEGIN
  SELECT count(*)
  INTO rls_disabled_count
  FROM pg_catalog.pg_class AS relation
  INNER JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'storage'
    AND relation.relname IN ('buckets', 'objects')
    AND NOT relation.relrowsecurity;

  IF rls_disabled_count > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'VIN-8 preflight failed: a managed Storage table does not enforce RLS',
      HINT = 'Keep the emergency deny migration applied and reconcile the managed Storage schema under owner review.';
  END IF;

  SELECT string_agg(format('%I.%I:%I', schemaname, tablename, policyname), ', ')
  INTO unexpected_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'storage'
    AND tablename = ANY (ARRAY['buckets', 'objects'])
    AND policyname NOT IN (
      'vin8_emergency_deny_all',
      'vin8_emergency_deny_buckets',
      'profile_pictures_select_own',
      'original_resumes_select_own',
      'redacted_resumes_select_own'
    );

  IF unexpected_policies IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'VIN-8 preflight failed: unreviewed Storage policies exist',
      DETAIL = unexpected_policies,
      HINT = 'Inventory and explicitly reconcile existing Storage policies before applying this migration.';
  END IF;
END;
$assert_storage_policy_inventory$;

-- All managed-project inventories passed. Remove the inert legacy policies
-- before installing the narrow authenticated candidate policies below.
DO $drop_legacy_policies$
DECLARE
  policy_record record;
BEGIN
  FOR policy_record IN
    SELECT schemaname, tablename, policyname
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = ANY (ARRAY[
        'application',
        'company',
        'job',
        'job_requirement',
        'job_seeker',
        'notification',
        'recruiter',
        'resume',
        'users'
      ])
  LOOP
    EXECUTE format(
      'DROP POLICY %I ON %I.%I',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename
    );
  END LOOP;
END;
$drop_legacy_policies$;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA private
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  INSERT INTO public.users (id, status, created_at)
  VALUES (
    NEW.id,
    'pending'::public.user_status_enum,
    COALESCE(NEW.created_at, statement_timestamp())
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.handle_new_auth_user();

CREATE OR REPLACE FUNCTION private.current_user_can_create_job_seeker()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.users AS account
      WHERE account.id = (SELECT auth.uid())
        AND account.status = 'pending'::public.user_status_enum
        AND account.role IS NULL
    );
$function$;

CREATE OR REPLACE FUNCTION private.current_user_is_active_job_seeker()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.users AS account
      INNER JOIN public.job_seeker AS candidate
        ON candidate.user_id = account.id
      WHERE account.id = (SELECT auth.uid())
        AND account.status = 'active'::public.user_status_enum
        AND account.role = 'jobseeker'::public.user_role_enum
    );
$function$;

CREATE OR REPLACE FUNCTION private.current_job_seeker_id()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT candidate.job_seeker_id
  FROM public.job_seeker AS candidate
  INNER JOIN public.users AS account
    ON account.id = candidate.user_id
  WHERE candidate.user_id = (SELECT auth.uid())
    AND account.status = 'active'::public.user_status_enum
    AND account.role = 'jobseeker'::public.user_role_enum
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION private.current_user_can_view_job(target_job_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    private.current_user_is_active_job_seeker()
    AND EXISTS (
      SELECT 1
      FROM public.job AS vacancy
      WHERE vacancy.job_id = target_job_id
        AND (
          vacancy.job_status = 'open'::public.job_status_enum
          OR EXISTS (
            SELECT 1
            FROM public.application AS candidate_application
            WHERE candidate_application.job_id = vacancy.job_id
              AND candidate_application.job_seeker_id = private.current_job_seeker_id()
          )
        )
    );
$function$;

CREATE OR REPLACE FUNCTION private.current_user_can_view_recruiter(target_recruiter_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    private.current_user_is_active_job_seeker()
    AND EXISTS (
      SELECT 1
      FROM public.job AS vacancy
      WHERE vacancy.recruiter_id = target_recruiter_id
        AND (
          vacancy.job_status = 'open'::public.job_status_enum
          OR EXISTS (
            SELECT 1
            FROM public.application AS candidate_application
            WHERE candidate_application.job_id = vacancy.job_id
              AND candidate_application.job_seeker_id = private.current_job_seeker_id()
          )
        )
    );
$function$;

CREATE OR REPLACE FUNCTION private.current_user_owns_resume(target_resume_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    private.current_user_is_active_job_seeker()
    AND EXISTS (
      SELECT 1
      FROM public.resume AS candidate_resume
      WHERE candidate_resume.resume_id = target_resume_id
        AND candidate_resume.job_seeker_id = private.current_job_seeker_id()
    );
$function$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_can_create_job_seeker() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_is_active_job_seeker() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_job_seeker_id() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_can_view_job(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_can_view_recruiter(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_owns_resume(integer) TO authenticated;

CREATE OR REPLACE FUNCTION private.guard_legacy_user_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF (SELECT auth.uid()) IS NULL OR (SELECT auth.uid()) <> OLD.id THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'account update is not permitted';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'protected account identity fields are immutable';
  END IF;

  IF NEW.role IS NOT DISTINCT FROM OLD.role
     AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF OLD.role IS NULL
     AND OLD.status = 'pending'::public.user_status_enum
     AND NEW.role = 'jobseeker'::public.user_role_enum
     AND NEW.status = 'active'::public.user_status_enum
     AND EXISTS (
       SELECT 1
       FROM public.job_seeker AS candidate
       WHERE candidate.user_id = OLD.id
     ) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION USING
    ERRCODE = '42501',
    MESSAGE = 'account role or status transition is not permitted';
END;
$function$;

DROP TRIGGER IF EXISTS guard_legacy_user_update ON public.users;
CREATE TRIGGER guard_legacy_user_update
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_legacy_user_update();

CREATE OR REPLACE FUNCTION private.guard_legacy_resume_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF NOT private.current_user_owns_resume(OLD.resume_id) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'resume update is not permitted';
  END IF;

  IF NEW.resume_id IS DISTINCT FROM OLD.resume_id
     OR NEW.job_seeker_id IS DISTINCT FROM OLD.job_seeker_id
     OR NEW.original_file_path IS DISTINCT FROM OLD.original_file_path
     OR NEW.redacted_file_path IS DISTINCT FROM OLD.redacted_file_path
     OR NEW.filename IS DISTINCT FROM OLD.filename
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'resume ownership and object paths are immutable';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (
       OLD.status IN (
         'uploaded'::public.resume_status_enum,
         'processed'::public.resume_status_enum
       )
       AND NEW.status = 'deleted'::public.resume_status_enum
     ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'resume status transition is not permitted';
  END IF;

  IF NEW.status = 'deleted'::public.resume_status_enum AND NEW.is_profile THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'a deleted resume cannot be the profile resume';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS guard_legacy_resume_update ON public.resume;
CREATE TRIGGER guard_legacy_resume_update
  BEFORE UPDATE ON public.resume
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_legacy_resume_update();

CREATE OR REPLACE FUNCTION private.guard_legacy_application_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF NOT private.current_user_is_active_job_seeker()
     OR OLD.job_seeker_id IS DISTINCT FROM private.current_job_seeker_id() THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'application update is not permitted';
  END IF;

  IF NEW.application_id IS DISTINCT FROM OLD.application_id
     OR NEW.job_seeker_id IS DISTINCT FROM OLD.job_seeker_id
     OR NEW.job_id IS DISTINCT FROM OLD.job_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'application ownership fields are immutable';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (
       (
         OLD.status = 'unknown'::public.application_status_enum
         AND NEW.status = 'received'::public.application_status_enum
       )
       OR (
         OLD.status IN (
           'received'::public.application_status_enum,
           'shortlisted'::public.application_status_enum
         )
         AND NEW.status = 'withdrawn'::public.application_status_enum
       )
     ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'candidate application status transition is not permitted';
  END IF;

  IF NEW.resume_id IS DISTINCT FROM OLD.resume_id
     AND NOT (
       OLD.status = 'unknown'::public.application_status_enum
       AND NEW.status = 'received'::public.application_status_enum
       AND NEW.resume_id IS NOT NULL
       AND private.current_user_owns_resume(NEW.resume_id)
     ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'application resume change is not permitted';
  END IF;

  IF NEW.match_score IS DISTINCT FROM OLD.match_score
     AND NOT (
       OLD.status = 'unknown'::public.application_status_enum
       AND NEW.status = 'received'::public.application_status_enum
       AND NEW.match_score IS NULL
     ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'candidate cannot change an application match score';
  END IF;

  IF OLD.status = 'unknown'::public.application_status_enum
     AND NEW.status = 'received'::public.application_status_enum
     AND (
       NEW.resume_id IS NULL
       OR NOT private.current_user_owns_resume(NEW.resume_id)
       OR NOT EXISTS (
         SELECT 1
         FROM public.job AS vacancy
         WHERE vacancy.job_id = OLD.job_id
           AND vacancy.job_status = 'open'::public.job_status_enum
       )
     ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'submitted applications require an owned resume and an open job';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS guard_legacy_application_update ON public.application;
CREATE TRIGGER guard_legacy_application_update
  BEFORE UPDATE ON public.application
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_legacy_application_update();

-- Guard functions are created after the authorization helpers. Revoke again
-- so every private function has an explicit ACL, then restore only the helper
-- calls needed by authenticated policies.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.current_user_can_create_job_seeker() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_is_active_job_seeker() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_job_seeker_id() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_can_view_job(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_can_view_recruiter(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_owns_resume(integer) TO authenticated;

-- Browser roles receive only the candidate operations and columns reviewed
-- below. Column grants ensure a later ALTER TABLE does not expose a new field.
GRANT SELECT (
  id,
  first_name,
  last_name,
  profile_picture_path,
  status,
  role,
  created_at,
  updated_at
) ON TABLE public.users TO authenticated;
GRANT SELECT (job_seeker_id, user_id, about_me, location, created_at)
  ON TABLE public.job_seeker TO authenticated;
GRANT SELECT (
  company_id,
  comp_name,
  comp_industry,
  comp_website,
  created_at,
  comp_logo_path,
  comp_size,
  comp_location,
  comp_rating,
  comp_description,
  comp_founded
) ON TABLE public.company TO authenticated;
GRANT SELECT (recruiter_id, user_id, company_id, position, created_at)
  ON TABLE public.recruiter TO authenticated;
GRANT SELECT (
  job_id,
  recruiter_id,
  job_title,
  job_description,
  job_location,
  job_benefits,
  job_type,
  job_mode,
  job_industry,
  salary_range,
  job_status,
  created_at,
  updated_at
) ON TABLE public.job TO authenticated;
GRANT SELECT (
  job_requirement_id,
  job_id,
  requirement,
  normalized_requirement,
  type,
  weightage,
  created_at
) ON TABLE public.job_requirement TO authenticated;
GRANT SELECT (
  resume_id,
  job_seeker_id,
  is_profile,
  original_file_path,
  redacted_file_path,
  extracted_skills,
  extracted_education,
  extracted_experiences,
  status,
  feedback,
  created_at,
  updated_at,
  filename
) ON TABLE public.resume TO authenticated;
GRANT SELECT (
  application_id,
  job_seeker_id,
  job_id,
  resume_id,
  match_score,
  is_bookmark,
  status,
  created_at,
  updated_at
) ON TABLE public.application TO authenticated;
GRANT SELECT (
  notification_id,
  user_id,
  application_id,
  message,
  type,
  opened_at,
  created_at,
  updated_at
) ON TABLE public.notification TO authenticated;

GRANT INSERT (user_id, about_me, location)
  ON TABLE public.job_seeker TO authenticated;
GRANT INSERT (
  job_seeker_id,
  job_id,
  resume_id,
  match_score,
  is_bookmark,
  status
) ON TABLE public.application TO authenticated;

GRANT UPDATE (first_name, last_name, role, status, updated_at)
  ON TABLE public.users TO authenticated;
GRANT UPDATE (user_id, about_me, location)
  ON TABLE public.job_seeker TO authenticated;
GRANT UPDATE (
  extracted_skills,
  extracted_education,
  extracted_experiences,
  is_profile,
  status,
  feedback,
  updated_at
) ON TABLE public.resume TO authenticated;
GRANT UPDATE (resume_id, match_score, is_bookmark, status, updated_at)
  ON TABLE public.application TO authenticated;
GRANT UPDATE (opened_at, updated_at)
  ON TABLE public.notification TO authenticated;

GRANT USAGE, SELECT ON SEQUENCE public.job_seeker_job_seeker_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.application_application_id_seq TO authenticated;

CREATE POLICY users_select_own
ON public.users
FOR SELECT
TO authenticated
USING ((SELECT auth.uid()) IS NOT NULL AND id = (SELECT auth.uid()));

CREATE POLICY users_update_own
ON public.users
FOR UPDATE
TO authenticated
USING ((SELECT auth.uid()) IS NOT NULL AND id = (SELECT auth.uid()))
WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND id = (SELECT auth.uid()));

CREATE POLICY job_seeker_select_own
ON public.job_seeker
FOR SELECT
TO authenticated
USING ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()));

CREATE POLICY job_seeker_insert_own_pending
ON public.job_seeker
FOR INSERT
TO authenticated
WITH CHECK (
  (SELECT auth.uid()) IS NOT NULL
  AND user_id = (SELECT auth.uid())
  AND (SELECT private.current_user_can_create_job_seeker())
);

CREATE POLICY job_seeker_update_own
ON public.job_seeker
FOR UPDATE
TO authenticated
USING ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()))
WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()));

CREATE POLICY company_select_for_active_candidates
ON public.company
FOR SELECT
TO authenticated
USING ((SELECT private.current_user_is_active_job_seeker()));

CREATE POLICY recruiter_select_for_visible_jobs
ON public.recruiter
FOR SELECT
TO authenticated
USING ((SELECT private.current_user_can_view_recruiter(recruiter_id)));

CREATE POLICY job_select_for_active_candidates
ON public.job
FOR SELECT
TO authenticated
USING ((SELECT private.current_user_can_view_job(job_id)));

CREATE POLICY job_requirement_select_for_open_jobs
ON public.job_requirement
FOR SELECT
TO authenticated
USING (
  (SELECT private.current_user_is_active_job_seeker())
  AND EXISTS (
    SELECT 1
    FROM public.job AS vacancy
    WHERE vacancy.job_id = job_requirement.job_id
      AND vacancy.job_status = 'open'::public.job_status_enum
  )
);

CREATE POLICY resume_select_own
ON public.resume
FOR SELECT
TO authenticated
USING (
  (SELECT private.current_user_is_active_job_seeker())
  AND job_seeker_id = (SELECT private.current_job_seeker_id())
);

CREATE POLICY resume_update_own
ON public.resume
FOR UPDATE
TO authenticated
USING (
  (SELECT private.current_user_is_active_job_seeker())
  AND job_seeker_id = (SELECT private.current_job_seeker_id())
)
WITH CHECK (
  (SELECT private.current_user_is_active_job_seeker())
  AND job_seeker_id = (SELECT private.current_job_seeker_id())
  AND NOT (status = 'deleted'::public.resume_status_enum AND is_profile)
);

CREATE POLICY application_select_own
ON public.application
FOR SELECT
TO authenticated
USING (
  (SELECT private.current_user_is_active_job_seeker())
  AND job_seeker_id = (SELECT private.current_job_seeker_id())
);

CREATE POLICY application_insert_own_open_job
ON public.application
FOR INSERT
TO authenticated
WITH CHECK (
  (SELECT private.current_user_is_active_job_seeker())
  AND job_seeker_id = (SELECT private.current_job_seeker_id())
  AND EXISTS (
    SELECT 1
    FROM public.job AS vacancy
    WHERE vacancy.job_id = application.job_id
      AND vacancy.job_status = 'open'::public.job_status_enum
  )
  AND (
    (
      status = 'unknown'::public.application_status_enum
      AND is_bookmark
      AND resume_id IS NULL
      AND COALESCE(match_score, 0) = 0
    )
    OR (
      status = 'received'::public.application_status_enum
      AND resume_id IS NOT NULL
      AND (SELECT private.current_user_owns_resume(resume_id))
      AND match_score IS NULL
    )
  )
);

CREATE POLICY application_update_own
ON public.application
FOR UPDATE
TO authenticated
USING (
  (SELECT private.current_user_is_active_job_seeker())
  AND job_seeker_id = (SELECT private.current_job_seeker_id())
)
WITH CHECK (
  (SELECT private.current_user_is_active_job_seeker())
  AND job_seeker_id = (SELECT private.current_job_seeker_id())
  AND (
    resume_id IS NULL
    OR (SELECT private.current_user_owns_resume(resume_id))
  )
);

CREATE POLICY notification_select_own
ON public.notification
FOR SELECT
TO authenticated
USING ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()));

CREATE POLICY notification_update_own
ON public.notification
FOR UPDATE
TO authenticated
USING ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()))
WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND user_id = (SELECT auth.uid()));

ALTER TABLE public.application ALTER COLUMN match_score DROP DEFAULT;

CREATE UNIQUE INDEX application_one_current_candidate_job
  ON public.application (job_seeker_id, job_id)
  WHERE status IN (
    'unknown'::public.application_status_enum,
    'received'::public.application_status_enum,
    'shortlisted'::public.application_status_enum
  );

-- Private object stores. Browser writes remain denied until a validated,
-- idempotent ingestion contract replaces the legacy service-role flows.
INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES
  (
    'profile-pictures',
    'profile-pictures',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
  ),
  (
    'resumes-original',
    'resumes-original',
    false,
    52428800,
    ARRAY['application/pdf', 'image/jpeg', 'image/png']::text[]
  ),
  (
    'resumes-redacted',
    'resumes-redacted',
    false,
    52428800,
    ARRAY['application/pdf', 'image/jpeg', 'image/png']::text[]
  )
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $drop_vin8_storage_policies$
DECLARE
  policy_record record;
BEGIN
  FOR policy_record IN
    SELECT schemaname, tablename, policyname
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage'
      AND tablename = ANY (ARRAY['buckets', 'objects'])
      AND policyname IN (
        'vin8_emergency_deny_all',
        'vin8_emergency_deny_buckets',
        'profile_pictures_select_own',
        'original_resumes_select_own',
        'redacted_resumes_select_own'
      )
  LOOP
    EXECUTE format(
      'DROP POLICY %I ON %I.%I',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename
    );
  END LOOP;
END;
$drop_vin8_storage_policies$;

CREATE POLICY profile_pictures_select_own
ON storage.objects
FOR SELECT
TO authenticated
USING (
  (SELECT private.current_user_is_active_job_seeker())
  AND bucket_id = 'profile-pictures'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY original_resumes_select_own
ON storage.objects
FOR SELECT
TO authenticated
USING (
  (SELECT private.current_user_is_active_job_seeker())
  AND bucket_id = 'resumes-original'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY redacted_resumes_select_own
ON storage.objects
FOR SELECT
TO authenticated
USING (
  (SELECT private.current_user_is_active_job_seeker())
  AND bucket_id = 'resumes-redacted'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

-- Ensure SELECT is available after inventory passes. Supabase may restore its
-- managed DML grants at service startup, so browser writes are denied by the
-- absence of permissive write policies rather than by table ACLs alone.
GRANT SELECT ON TABLE storage.buckets, storage.objects TO authenticated;

-- Realtime is an explicit allowlist. Postgres Changes applies table RLS to
-- INSERT/UPDATE records; DELETE is deliberately excluded.
DO $restrict_realtime$
DECLARE
  publication_table record;
BEGIN
  FOR publication_table IN
    SELECT schemaname, tablename
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
  LOOP
    EXECUTE format(
      'ALTER PUBLICATION supabase_realtime DROP TABLE %I.%I',
      publication_table.schemaname,
      publication_table.tablename
    );
  END LOOP;

  EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.notification';
END;
$restrict_realtime$;

ALTER PUBLICATION supabase_realtime SET (publish = 'insert, update');
ALTER TABLE public.notification REPLICA IDENTITY DEFAULT;
