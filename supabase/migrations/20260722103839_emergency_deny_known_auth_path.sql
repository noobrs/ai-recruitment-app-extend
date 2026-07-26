-- VIN-8 independently committed denial of the reviewed legacy Auth trigger.
--
-- Public Auth/user mutation endpoints must be externally paused before this
-- migration sequence and remain paused until the reviewed-access migration has
-- succeeded. The hosted migration role cannot disable arbitrary user triggers
-- on the owner-controlled auth.users table. The following Storage migration
-- rejects any trigger other than this reviewed legacy path.

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
