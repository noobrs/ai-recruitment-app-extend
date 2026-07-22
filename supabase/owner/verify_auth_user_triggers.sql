-- VIN-8 managed Auth trigger prerequisite query.
--
-- Public Auth/user mutation endpoints must already be externally paused. Run
-- this read-only query before the emergency migrations. A compliant result has
-- no rows; the one reviewed legacy trigger is removed by its own independently
-- committed migration. Any returned trigger requires owner evidence and
-- explicit disablement or removal before Auth may be resumed.

SELECT
  trigger.tgname AS trigger_name,
  trigger.tgenabled AS enabled_state,
  pg_catalog.pg_get_triggerdef(trigger.oid, true) AS trigger_definition
FROM pg_catalog.pg_trigger AS trigger
WHERE trigger.tgrelid = 'auth.users'::regclass
  AND NOT trigger.tgisinternal
  AND trigger.tgname <> 'on_auth_user_created'
ORDER BY trigger.tgname;
