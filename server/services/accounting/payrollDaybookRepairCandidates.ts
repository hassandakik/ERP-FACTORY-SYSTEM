import { pool } from "../../db";
import { runWithDatabaseMaintenanceScope } from "../security/databaseScopeRuntimeContext";

/**
 * The companies whose payroll Daybook mirrors need the Phase 3 repair, or break
 * the invariants it enforces, found with one read over all companies.
 *
 * Each branch is the condition of one step of the repair: an unlinked row that
 * matches a paid payroll with no mirror, a zero-value bulk marker, a paid
 * payroll without exactly one mirror (rebuilt, or refused), and a mirror with
 * another amount (refused). A company in none of them has nothing to repair and
 * passes both checks. The read covers every company, so it runs in the
 * process-owned maintenance scope; if that scope is not in effect the rows of
 * other companies could be hidden, and every company is then returned.
 */
export async function companiesNeedingPayrollDaybookRepair(): Promise<Set<number>> {
  const result = await runWithDatabaseMaintenanceScope("phase3-payroll-daybook-scan", () =>
    pool.query<{ company_id: number }>(`
      WITH paid AS MATERIALIZED (
        SELECT id, company_id, net_salary FROM factory_payrolls WHERE upper(COALESCE(status,''))='PAID'
      ), entries AS MATERIALIZED (
        SELECT company_id, reference_table, reference_id, amount_currency, amount_usd, description
          FROM factory_daybook_entries
         WHERE tx_type='PAYROLL_PAYMENT'
           AND (reference_table IS NULL OR reference_table='factory_payrolls')
      ), mirrors AS MATERIALIZED (
        SELECT company_id, reference_id, COUNT(*) AS copies,
               MIN(amount_usd) AS lowest, MAX(amount_usd) AS highest
          FROM entries WHERE reference_table='factory_payrolls' AND reference_id IS NOT NULL
         GROUP BY company_id, reference_id
      )
      SELECT p.company_id
        FROM paid p LEFT JOIN mirrors m ON m.company_id=p.company_id AND m.reference_id=p.id
       WHERE p.net_salary<>0
         AND (COALESCE(m.copies,0)<>1
           OR abs(m.lowest-p.net_salary)>=0.005 OR abs(m.highest-p.net_salary)>=0.005)
      UNION
      SELECT p.company_id
        FROM entries d JOIN paid p ON p.company_id=d.company_id AND p.id=d.reference_id
        LEFT JOIN mirrors m ON m.company_id=p.company_id AND m.reference_id=p.id
       WHERE d.reference_table IS NULL AND m.copies IS NULL AND abs(d.amount_usd-p.net_salary)<0.005
      UNION
      SELECT company_id FROM entries
       WHERE reference_table IS NULL AND reference_id IS NULL
         AND amount_currency=0 AND amount_usd=0 AND description LIKE 'Payroll bulk paid:%'
      UNION
      SELECT id FROM companies WHERE NOT erp_company_scope_maintenance_enabled()`)
  );
  return new Set(result.rows.map((row) => Number(row.company_id)));
}
