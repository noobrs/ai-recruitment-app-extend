-- VIN-8 managed Storage RLS prerequisite query.
--
-- Run this read-only query before applying the emergency deny migration. A
-- compliant result has no rows. If a row is returned, disable the Storage API
-- externally and have an authorized owner restore RLS before applying VIN-8;
-- restrictive policies cannot protect a table while RLS is disabled.

WITH expected(table_name) AS (
  VALUES ('buckets'), ('objects')
)
SELECT
  expected.table_name,
  CASE
    WHEN relation.oid IS NULL THEN 'missing'
    ELSE 'RLS disabled'
  END AS blocking_condition
FROM expected
LEFT JOIN pg_catalog.pg_class AS relation
  ON relation.relname = expected.table_name
  AND relation.relkind IN ('r', 'p')
  AND relation.relnamespace = 'storage'::regnamespace
WHERE relation.oid IS NULL OR NOT relation.relrowsecurity
ORDER BY expected.table_name;
