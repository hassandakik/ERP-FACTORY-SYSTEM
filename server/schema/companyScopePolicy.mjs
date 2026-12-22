/**
 * The company-scope row-security expression, as PostgreSQL deparses it into
 * pg_policies and migrations/manifest/schema.tsv (migration 0097).
 *
 * It is the body of erp_company_scope_matches(column) with each scope
 * function in a scalar subquery, so the session scope is read once per query
 * instead of once per row. Checks that a table is company-scoped compare a
 * policy with this exact text rather than looking for a function name.
 *
 * @param {string} column the scoped column, e.g. "company_id"
 * @returns {string}
 */
export function companyScopePolicyExpression(column) {
  if (!/^[a-z_]+$/.test(column)) throw new Error(`Unexpected company scope column: ${column}`);
  return (
    "(( SELECT erp_company_scope_maintenance_enabled() AS erp_company_scope_maintenance_enabled)" +
    ` OR (${column} = ( SELECT erp_current_company_id() AS erp_current_company_id))` +
    ` OR (${column} = ANY (( SELECT erp_authorized_company_ids() AS erp_authorized_company_ids)::integer[])))`
  );
}

/** The scope expression for the usual `company_id` column. */
export const COMPANY_SCOPE_POLICY = companyScopePolicyExpression("company_id");
