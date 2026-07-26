BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(7);

SELECT is(
  (
    SELECT count(*)
    FROM supabase_migrations.schema_migrations
    WHERE version IN ('20260722103838', '20260722103839')
  ),
  2::bigint,
  'the public/Realtime and known-Auth-path denials committed independently'
);

SELECT is(
  (
    SELECT count(*)
    FROM supabase_migrations.schema_migrations
    WHERE version IN ('20260722103840', '20260722103841')
  ),
  0::bigint,
  'the guarded Storage and reviewed-access migrations did not commit'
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
  9::bigint,
  'every legacy public table keeps enabled and forced RLS'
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
        has_table_privilege('anon', relation.oid, 'SELECT,INSERT,UPDATE,DELETE')
        OR has_table_privilege('authenticated', relation.oid, 'SELECT,INSERT,UPDATE,DELETE')
        OR has_table_privilege('service_role', relation.oid, 'SELECT,INSERT,UPDATE,DELETE')
      )
  ),
  'no API role regains public-table data privileges'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_trigger AS trigger
    WHERE trigger.tgrelid = 'auth.users'::regclass
      AND trigger.tgname = 'on_auth_user_created'
      AND NOT trigger.tgisinternal
  ),
  0::bigint,
  'the reviewed legacy Auth trigger remains removed'
);

SELECT is(
  (
    SELECT count(*)
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
  ),
  0::bigint,
  'Realtime keeps an empty table publication before reviewed access'
);

SELECT ok(
  (
    SELECT pubinsert AND pubupdate AND NOT pubdelete AND NOT pubtruncate
    FROM pg_catalog.pg_publication
    WHERE pubname = 'supabase_realtime'
  ),
  'Realtime continues to exclude delete and truncate payloads'
);

SELECT * FROM finish();
ROLLBACK;
