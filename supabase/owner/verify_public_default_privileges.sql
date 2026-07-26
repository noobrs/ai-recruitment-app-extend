-- VIN-8 managed-owner evidence query.
--
-- Run this read-only query after VIN-6 credential rotation and the platform
-- owner/Data API remediation. A compliant result has no rows: no default grant
-- from a role that can create API-visible objects may target PUBLIC or an API
-- role. The normal hosted migration role cannot alter supabase_admin defaults.

WITH creator_roles AS (
  SELECT creator.oid, creator.rolname
  FROM pg_catalog.pg_roles AS creator
  WHERE has_schema_privilege(creator.rolname, 'public', 'CREATE')
),
object_types(object_type) AS (
  VALUES ('r'::"char"), ('S'::"char"), ('f'::"char")
),
global_defaults AS (
  SELECT
    creator.oid AS creator_oid,
    creator.rolname AS creator_role,
    object_types.object_type,
    'global'::text AS target_namespace,
    COALESCE(
      default_acl.defaclacl,
      pg_catalog.acldefault(object_types.object_type, creator.oid)
    ) AS privileges
  FROM creator_roles AS creator
  CROSS JOIN object_types
  LEFT JOIN pg_catalog.pg_default_acl AS default_acl
    ON default_acl.defaclrole = creator.oid
    AND default_acl.defaclnamespace = 0
    AND default_acl.defaclobjtype = object_types.object_type
),
public_schema_defaults AS (
  SELECT
    creator.oid AS creator_oid,
    creator.rolname AS creator_role,
    default_acl.defaclobjtype AS object_type,
    namespace.nspname AS target_namespace,
    default_acl.defaclacl AS privileges
  FROM creator_roles AS creator
  INNER JOIN pg_catalog.pg_default_acl AS default_acl
    ON default_acl.defaclrole = creator.oid
  INNER JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = default_acl.defaclnamespace
    AND namespace.nspname = 'public'
  WHERE default_acl.defaclobjtype IN ('r', 'S', 'f')
),
effective_acl_sources AS (
  SELECT * FROM global_defaults
  UNION ALL
  SELECT * FROM public_schema_defaults
)
SELECT
  effective_acl.creator_role,
  effective_acl.target_namespace,
  effective_acl.object_type,
  CASE
    WHEN privilege.grantee = 0 THEN 'PUBLIC'
    ELSE grantee.rolname
  END AS granted_role,
  privilege.privilege_type
FROM effective_acl_sources AS effective_acl
CROSS JOIN LATERAL pg_catalog.aclexplode(effective_acl.privileges) AS privilege
LEFT JOIN pg_catalog.pg_roles AS grantee
  ON grantee.oid = privilege.grantee
WHERE (
    privilege.grantee = 0
    OR grantee.rolname IN ('anon', 'authenticated', 'service_role')
  )
ORDER BY
  effective_acl.creator_role,
  effective_acl.target_namespace,
  effective_acl.object_type,
  granted_role,
  privilege.privilege_type;
