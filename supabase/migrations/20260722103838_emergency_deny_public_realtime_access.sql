-- VIN-8 independently committed public-schema and Realtime emergency boundary.
--
-- This data-independent deny migration commits before Auth and managed Storage
-- are inspected. It therefore remains active if a later owner-controlled
-- prerequisite blocks remediation.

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

-- Cover every current public table without assuming that a drifted managed
-- project has the exact reviewed relation inventory. The reviewed-access
-- migration performs the strict fingerprint check after this deny has committed.
DO $force_public_rls$
DECLARE
  relation_record record;
BEGIN
  FOR relation_record IN
    SELECT namespace.nspname AS schema_name, relation.relname AS table_name
    FROM pg_catalog.pg_class AS relation
    INNER JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',
      relation_record.schema_name,
      relation_record.table_name
    );
    EXECUTE format(
      'ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY',
      relation_record.schema_name,
      relation_record.table_name
    );
  END LOOP;
END;
$force_public_rls$;

-- Empty Postgres Changes until the reviewed notification-only allowlist is
-- installed. This denial commits independently of Auth and Storage state.
DO $empty_realtime_publication$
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
END;
$empty_realtime_publication$;

ALTER PUBLICATION supabase_realtime SET (publish = 'insert, update');
