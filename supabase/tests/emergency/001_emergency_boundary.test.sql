BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(21);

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
  'the emergency boundary removes anonymous public-table DML'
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
        has_table_privilege('authenticated', relation.oid, 'SELECT')
        OR has_table_privilege('authenticated', relation.oid, 'INSERT')
        OR has_table_privilege('authenticated', relation.oid, 'UPDATE')
        OR has_table_privilege('authenticated', relation.oid, 'DELETE')
      )
  ),
  'the emergency boundary removes authenticated public-table DML'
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
  'the emergency boundary removes service-role public-table DML'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    CROSS JOIN LATERAL aclexplode(
      COALESCE(relation.relacl, acldefault('r', relation.relowner))
    ) AS privilege
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
      AND privilege.grantee = 0
      AND privilege.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
  ),
  'the emergency boundary removes inherited PUBLIC table DML'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity
  ),
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
  ),
  'the emergency boundary enables and forces RLS on every public table'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
  ),
  9::bigint,
  'the reviewed emergency fixture contains the nine legacy public tables'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'auth.users'::regclass
      AND tgname = 'on_auth_user_created'
      AND NOT tgisinternal
  ),
  0::bigint,
  'the legacy auth trigger is disabled before selective access is attempted'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'storage'
      AND relation.relname IN ('buckets', 'objects')
      AND relation.relrowsecurity
  ),
  2::bigint,
  'both managed Storage tables have RLS enabled'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage'
      AND (tablename, policyname) IN (
        ('objects', 'vin8_emergency_deny_all'),
        ('buckets', 'vin8_emergency_deny_buckets')
      )
      AND permissive = 'RESTRICTIVE'
      AND roles @> ARRAY['anon', 'authenticated']::name[]
  ),
  2::bigint,
  'the emergency Storage boundary is restrictive on objects and buckets'
);

INSERT INTO storage.buckets (id, name, public)
VALUES ('vin8-emergency-fixture', 'vin8-emergency-fixture', false)
ON CONFLICT (id) DO UPDATE SET public = false;

INSERT INTO storage.objects (id, bucket_id, name, owner_id)
VALUES (
  '88888888-8888-4888-8888-888888888888',
  'vin8-emergency-fixture',
  '11111111-1111-4111-8111-111111111111/private.txt',
  '11111111-1111-4111-8111-111111111111'
);

-- Supabase may restore these managed ACLs when Storage starts. Grant them
-- explicitly so the assertions prove the restrictive policies, not a revoke.
GRANT ALL ON TABLE storage.objects, storage.buckets TO anon, authenticated;

SET LOCAL ROLE anon;

SELECT is(
  (
    SELECT count(*)
    FROM storage.objects
    WHERE bucket_id = 'vin8-emergency-fixture'
  ),
  0::bigint,
  'the anonymous role cannot read an object through retained legacy policies'
);

RESET ROLE;
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);
SET LOCAL ROLE authenticated;

SELECT is(
  (
    SELECT count(*)
    FROM storage.objects
    WHERE bucket_id = 'vin8-emergency-fixture'
  ),
  0::bigint,
  'the authenticated role cannot read an object before inventory passes'
);

SELECT is(
  (
    SELECT count(*)
    FROM storage.buckets
    WHERE id = 'vin8-emergency-fixture'
  ),
  0::bigint,
  'the authenticated role cannot read bucket metadata before inventory passes'
);

SELECT results_eq(
  $$
    WITH changed AS (
      UPDATE storage.buckets
      SET public = true
      WHERE id = 'vin8-emergency-fixture'
      RETURNING id
    )
    SELECT count(*)::bigint FROM changed
  $$,
  $$ VALUES (0::bigint) $$,
  'restored Storage grants cannot make a private bucket public'
);

RESET ROLE;

SELECT is(
  (SELECT count(*) FROM storage.buckets WHERE public),
  0::bigint,
  'every existing Storage bucket is private'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
  ),
  0::bigint,
  'the emergency Realtime publication has no member tables'
);

SELECT ok(
  (
    SELECT pubinsert AND pubupdate AND NOT pubdelete AND NOT pubtruncate
    FROM pg_catalog.pg_publication
    WHERE pubname = 'supabase_realtime'
  ),
  'the emergency Realtime publication excludes delete and truncate payloads'
);

SELECT is(
  (SELECT max(version) FROM supabase_migrations.schema_migrations),
  '20260722103840',
  'the selective-access migration is not recorded after an emergency-only reset or failed upgrade'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) AS api_role(role_name)
    WHERE namespace.nspname = 'public'
      AND relation.relkind = 'S'
      AND (
        has_sequence_privilege(api_role.role_name, relation.oid, 'USAGE')
        OR has_sequence_privilege(api_role.role_name, relation.oid, 'SELECT')
        OR has_sequence_privilege(api_role.role_name, relation.oid, 'UPDATE')
      )
  ),
  'API roles have no public-sequence privileges'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    CROSS JOIN LATERAL aclexplode(
      COALESCE(relation.relacl, acldefault('S', relation.relowner))
    ) AS privilege
    WHERE namespace.nspname = 'public'
      AND relation.relkind = 'S'
      AND privilege.grantee = 0
      AND privilege.privilege_type IN ('USAGE', 'SELECT', 'UPDATE')
  ),
  'PUBLIC has no inherited public-sequence privileges'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS function
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = function.pronamespace
    CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) AS api_role(role_name)
    WHERE namespace.nspname = 'public'
      AND has_function_privilege(api_role.role_name, function.oid, 'EXECUTE')
  ),
  'API roles cannot execute public functions'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS function
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = function.pronamespace
    CROSS JOIN LATERAL aclexplode(
      COALESCE(function.proacl, acldefault('f', function.proowner))
    ) AS privilege
    WHERE namespace.nspname = 'public'
      AND privilege.grantee = 0
      AND privilege.privilege_type = 'EXECUTE'
  ),
  'PUBLIC cannot execute public functions'
);

SELECT * FROM finish();

ROLLBACK;
