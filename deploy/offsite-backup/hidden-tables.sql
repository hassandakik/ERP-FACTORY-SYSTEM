-- Tables whose row rules could hide rows from the backup, with their size on disk.
-- The size does not go through the row rules, so 0 means the table really is empty.
--
-- The backup reads in the maintenance scope. A table is safe when its rules do not
-- bind this login, or when one of them starts by admitting that scope and nothing
-- else narrows it.
SELECT c.oid::regclass::text AS table_name, pg_relation_size(c.oid) AS bytes
  FROM pg_class c
 WHERE c.relkind IN ('r', 'p')
   AND c.relrowsecurity
   AND (c.relforcerowsecurity OR NOT pg_has_role(current_user, c.relowner, 'USAGE'))
   AND (
     EXISTS (
       SELECT 1 FROM pg_policy p
        WHERE p.polrelid = c.oid AND NOT p.polpermissive AND p.polcmd IN ('*', 'r')
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_policy p
        WHERE p.polrelid = c.oid AND p.polpermissive AND p.polcmd IN ('*', 'r')
          AND p.polroles = '{0}'
          AND pg_get_expr(p.polqual, p.polrelid) ~ (
            '^\(+(( SELECT erp_company_scope_maintenance_enabled\(\) AS erp_company_scope_maintenance_enabled\))'
            || '|(current_setting\(''app\.company_scope_maintenance''::text, true\) = ''on''::text\))) OR '
          )
     )
   )
 ORDER BY c.oid::regclass::text COLLATE "C";
