BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(21);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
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
      AND relation.relrowsecurity
  ),
  9::bigint,
  'RLS is enabled on every legacy public table'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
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
      AND relation.relforcerowsecurity
  ),
  9::bigint,
  'RLS is forced on every legacy public table'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
      AND (
        has_table_privilege('anon', relation.oid, 'SELECT')
        OR has_table_privilege('anon', relation.oid, 'INSERT')
        OR has_table_privilege('anon', relation.oid, 'UPDATE')
        OR has_table_privilege('anon', relation.oid, 'DELETE')
      )
  ),
  'anon has no public table data privileges'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
      AND (
        has_table_privilege('service_role', relation.oid, 'SELECT')
        OR has_table_privilege('service_role', relation.oid, 'INSERT')
        OR has_table_privilege('service_role', relation.oid, 'UPDATE')
        OR has_table_privilege('service_role', relation.oid, 'DELETE')
      )
  ),
  'service_role is contained from legacy public application tables'
);

SELECT ok(
  has_any_column_privilege('authenticated', 'public.job_seeker', 'INSERT')
  AND has_any_column_privilege('authenticated', 'public.application', 'INSERT')
  AND has_column_privilege(
    'authenticated',
    'public.job_seeker',
    'user_id',
    'INSERT'
  )
  AND NOT has_column_privilege(
    'authenticated',
    'public.job_seeker',
    'created_at',
    'INSERT'
  )
  AND has_column_privilege(
    'authenticated',
    'public.application',
    'status',
    'INSERT'
  )
  AND NOT has_column_privilege(
    'authenticated',
    'public.application',
    'created_at',
    'INSERT'
  )
  AND NOT has_table_privilege('authenticated', 'public.users', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.recruiter', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.company', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.job', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.job_requirement', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.resume', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.notification', 'INSERT'),
  'authenticated insert access is limited to candidate profile and application rows'
);

SELECT ok(
  has_sequence_privilege(
    'authenticated',
    'public.job_seeker_job_seeker_id_seq',
    'USAGE'
  )
  AND has_sequence_privilege(
    'authenticated',
    'public.application_application_id_seq',
    'USAGE'
  )
  AND NOT has_sequence_privilege(
    'authenticated',
    'public.recruiter_recruiter_id_seq',
    'USAGE'
  )
  AND NOT has_sequence_privilege(
    'authenticated',
    'public.job_job_id_seq',
    'USAGE'
  )
  AND NOT has_sequence_privilege(
    'authenticated',
    'public.resume_resume_id_seq',
    'USAGE'
  ),
  'authenticated sequence access is limited to browser-insertable tables'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_proc AS procedure
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = procedure.pronamespace
    WHERE namespace.nspname = 'public'
      AND procedure.prosecdef
  ),
  0::bigint,
  'no SECURITY DEFINER function remains in the exposed public schema'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS procedure
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = procedure.pronamespace
    WHERE namespace.nspname = 'private'
      AND procedure.prosecdef
      AND NOT COALESCE('search_path=""' = ANY (procedure.proconfig), false)
  ),
  'every private SECURITY DEFINER function has an empty search_path'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS procedure
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = procedure.pronamespace
    CROSS JOIN LATERAL pg_catalog.aclexplode(
      COALESCE(
        procedure.proacl,
        pg_catalog.acldefault('f', procedure.proowner)
      )
    ) AS acl
    WHERE namespace.nspname = 'private'
      AND acl.grantee = 0
      AND acl.privilege_type = 'EXECUTE'
  ),
  'PUBLIC cannot execute private authorization functions'
);

SELECT ok(
  to_regprocedure('public.cleanup_incomplete_users(integer)') IS NULL
  AND to_regprocedure('public.is_user_onboarded(uuid)') IS NULL
  AND to_regprocedure('public.handle_new_user()') IS NULL,
  'unsafe legacy public functions are removed'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_policy AS policy
    WHERE policy.polcmd = 'w'
      AND (
        policy.polqual IS NULL
        OR policy.polwithcheck IS NULL
      )
      AND policy.polrelid = ANY (
        ARRAY[
          'public.users'::regclass,
          'public.job_seeker'::regclass,
          'public.resume'::regclass,
          'public.application'::regclass,
          'public.notification'::regclass
        ]
      )
  ),
  0::bigint,
  'every application UPDATE policy has USING and WITH CHECK expressions'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policy AS policy
    WHERE policy.polrelid = ANY (
      ARRAY[
        'public.application'::regclass,
        'public.company'::regclass,
        'public.job'::regclass,
        'public.job_requirement'::regclass,
        'public.job_seeker'::regclass,
        'public.notification'::regclass,
        'public.recruiter'::regclass,
        'public.resume'::regclass,
        'public.users'::regclass
      ]
    )
      AND policy.polroles <> ARRAY[
        (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'authenticated')
      ]::oid[]
  ),
  'every public application policy targets authenticated explicitly'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_policy AS policy
    WHERE policy.polcmd = 'd'
      AND policy.polrelid = ANY (
        ARRAY[
          'public.application'::regclass,
          'public.company'::regclass,
          'public.job'::regclass,
          'public.job_requirement'::regclass,
          'public.job_seeker'::regclass,
          'public.notification'::regclass,
          'public.recruiter'::regclass,
          'public.resume'::regclass,
          'public.users'::regclass
        ]
      )
  ),
  0::bigint,
  'browser hard-delete policies are absent'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_default_acl AS default_acl
    INNER JOIN pg_catalog.pg_roles AS creator
      ON creator.oid = default_acl.defaclrole
    CROSS JOIN LATERAL pg_catalog.aclexplode(default_acl.defaclacl) AS acl
    WHERE creator.rolname = 'postgres'
      AND (
        default_acl.defaclnamespace = 'public'::regnamespace
        OR (
          default_acl.defaclnamespace = 0
          AND default_acl.defaclobjtype = 'f'
        )
      )
      AND acl.grantee = ANY (
        ARRAY[
          0::oid,
          (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'anon'),
          (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'authenticated'),
          (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'service_role')
        ]
      )
  ),
  'future migration-owned public objects receive no API-role default ACL'
);

SELECT ok(
  NOT has_schema_privilege('anon', 'public', 'CREATE')
  AND NOT has_schema_privilege('authenticated', 'public', 'CREATE')
  AND NOT has_schema_privilege('service_role', 'public', 'CREATE'),
  'untrusted API roles cannot create objects in public'
);

SELECT ok(
  to_regclass('public.application_one_current_candidate_job') IS NOT NULL,
  'one-current-application partial unique index exists'
);

SELECT ok(
  (
    SELECT column_default IS NULL
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'application'
      AND column_name = 'match_score'
  ),
  'new application match scores default to NULL'
);

SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger
    WHERE trigger.tgrelid = 'auth.users'::regclass
      AND trigger.tgname = 'on_auth_user_created'
      AND NOT trigger.tgisinternal
  ),
  'auth user creation has a reproducible pending-account trigger'
);

SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger
    WHERE trigger.tgrelid = 'public.users'::regclass
      AND trigger.tgname = 'guard_legacy_user_update'
      AND NOT trigger.tgisinternal
  ),
  'protected account transitions have a guard trigger'
);

SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger
    WHERE trigger.tgrelid = 'public.resume'::regclass
      AND trigger.tgname = 'guard_legacy_resume_update'
      AND NOT trigger.tgisinternal
  ),
  'resume ownership and lifecycle have a guard trigger'
);

SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger
    WHERE trigger.tgrelid = 'public.application'::regclass
      AND trigger.tgname = 'guard_legacy_application_update'
      AND NOT trigger.tgisinternal
  ),
  'candidate application transitions have a guard trigger'
);

SELECT * FROM finish();
ROLLBACK;
