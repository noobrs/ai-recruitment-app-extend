BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(9);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
      AND relation.relrowsecurity
  ),
  9::bigint,
  'the sanitized baseline enables RLS on all nine legacy tables'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) AS api_role(role_name)
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
      AND (
        has_table_privilege(api_role.role_name, relation.oid, 'SELECT')
        OR has_table_privilege(api_role.role_name, relation.oid, 'INSERT')
        OR has_table_privilege(api_role.role_name, relation.oid, 'UPDATE')
        OR has_table_privilege(api_role.role_name, relation.oid, 'DELETE')
      )
  ),
  'the sanitized baseline denies public-table DML to every API role'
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
  'the sanitized baseline denies inherited PUBLIC table DML'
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
  'the sanitized baseline denies public sequences to every API role'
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
  'the sanitized baseline denies public functions to every API role'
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
  'the sanitized baseline denies public-function execution to PUBLIC'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
  ),
  0::bigint,
  'the sanitized baseline publishes no Realtime tables'
);

SELECT is(
  (SELECT max(version) FROM supabase_migrations.schema_migrations),
  '20260722103833',
  'the baseline-only reset records no later VIN-8 migration'
);

SELECT ok(
  NOT has_schema_privilege('anon', 'public', 'CREATE')
    AND NOT has_schema_privilege('authenticated', 'public', 'CREATE')
    AND NOT has_schema_privilege('service_role', 'public', 'CREATE'),
  'the sanitized baseline denies API-role object creation in public'
);

SELECT * FROM finish();

ROLLBACK;
