-- VIN-8 managed Storage emergency boundary for an existing deployment.
--
-- The preceding public/Realtime and known-Auth-path denials are already
-- committed. Keep this migration free of data-dependent inventory preflights
-- and selective grants so its Storage boundary remains active if reviewed
-- access rejects legacy data or policy drift.

-- HARD MANAGED-PLATFORM PRECONDITION: Auth/user mutation endpoints must remain
-- externally paused. The migration role can inspect but cannot disable an
-- arbitrary trigger owned by the managed Auth schema. The preceding committed
-- version removed the one reviewed legacy trigger; stop on every other
-- user-defined auth.users trigger so it cannot be silently adopted.
DO $require_reviewed_auth_trigger_inventory$
DECLARE
  unreviewed_triggers text;
BEGIN
  SELECT string_agg(trigger.tgname, ', ' ORDER BY trigger.tgname)
  INTO unreviewed_triggers
  FROM pg_catalog.pg_trigger AS trigger
  WHERE trigger.tgrelid = 'auth.users'::regclass
    AND NOT trigger.tgisinternal;

  IF unreviewed_triggers IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'VIN-8 emergency boundary requires owner review of auth.users triggers',
      DETAIL = unreviewed_triggers,
      HINT = 'Keep Auth externally paused and have an authorized owner disable and reconcile every trigger before applying VIN-8.';
  END IF;
END;
$require_reviewed_auth_trigger_inventory$;

-- HARD MANAGED-PLATFORM PRECONDITION: restrictive policies do not protect a
-- table when RLS is disabled, and the normal hosted migration role does not own
-- Supabase's managed Storage tables. Refuse to present this migration as a
-- durable Storage boundary until an authorized owner has restored managed RLS.
-- If this guard fails, externally disable the Storage API before remediation.
DO $require_managed_storage_rls$
DECLARE
  missing_or_unprotected_tables text;
BEGIN
  WITH expected(table_name) AS (
    VALUES ('buckets'), ('objects')
  )
  SELECT string_agg(expected.table_name, ', ' ORDER BY expected.table_name)
  INTO missing_or_unprotected_tables
  FROM expected
  LEFT JOIN pg_catalog.pg_class AS relation
    ON relation.relname = expected.table_name
    AND relation.relkind IN ('r', 'p')
    AND relation.relnamespace = 'storage'::regnamespace
  WHERE relation.oid IS NULL OR NOT relation.relrowsecurity;

  IF missing_or_unprotected_tables IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'VIN-8 emergency boundary requires RLS on managed Storage tables',
      DETAIL = format(
        'missing or RLS-disabled tables: %s',
        missing_or_unprotected_tables
      ),
      HINT = 'Disable the Storage API externally and have an authorized owner restore RLS before applying VIN-8.';
  END IF;
END;
$require_managed_storage_rls$;

-- Storage policies are retained for the next migration to inventory, but no
-- browser role can use them while that inventory is unresolved. Supabase may
-- restore managed Storage table grants when its service starts, so the
-- restrictive policies are the durable deny boundary only because the hard
-- RLS prerequisite above passed. Public buckets are made private immediately.
-- The service-role credential remains a VIN-6 rotation dependency because
-- that role bypasses RLS by design.
REVOKE ALL ON TABLE storage.objects, storage.buckets
  FROM PUBLIC, anon, authenticated, service_role;
UPDATE storage.buckets SET public = false WHERE public;

DROP POLICY IF EXISTS vin8_emergency_deny_all ON storage.objects;
CREATE POLICY vin8_emergency_deny_all
ON storage.objects
AS RESTRICTIVE
FOR ALL
TO anon, authenticated
USING (false)
WITH CHECK (false);

DROP POLICY IF EXISTS vin8_emergency_deny_buckets ON storage.buckets;
CREATE POLICY vin8_emergency_deny_buckets
ON storage.buckets
AS RESTRICTIVE
FOR ALL
TO anon, authenticated
USING (false)
WITH CHECK (false);
