import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import {
  attachProductionBonusesToPayroll,
  syncProductionBonusProposalsForPeriod,
} from "./productionBonusPayrollService";
import { lockCompany } from "../../lib/companyLocks";

interface DraftPayrollPeriod {
  id: number;
  status: string;
  periodStart: string;
  periodEnd: string;
}

/** Refresh each draft period, then attach only allocations that can affect a returned draft. */
export async function refreshDraftPayrollBonuses(
  executor: DatabaseOrTransaction,
  companyId: number,
  payrolls: DraftPayrollPeriod[]
) {
  const drafts = payrolls.filter((payroll) => payroll.status === "DRAFT");
  if (!drafts.length) return;
  const periods = new Map(drafts.map((payroll) => [`${payroll.periodStart}:${payroll.periodEnd}`, payroll]));
  for (const { periodStart, periodEnd } of periods.values()) {
    await syncProductionBonusProposalsForPeriod(executor, companyId, periodStart, periodEnd);
  }

  const candidateRows = await executor.execute<{ id: number }>(sql`
    SELECT DISTINCT p.id FROM factory_production_bonus_allocations a
    JOIN factory_production_bonus_runs r ON r.id = a.run_id
    JOIN factory_payrolls p ON p.company_id = a.company_id AND p.worker_id = a.worker_id
      AND r.production_date BETWEEN p.period_start AND p.period_end
    WHERE a.company_id = ${companyId} AND a.payroll_id IS NULL AND p.status = 'DRAFT'
      AND p.id = ANY(${sql.param(drafts.map((payroll) => payroll.id))}::int[])
  `);
  if (!candidateRows.rows.length) return;
  const candidateIds = candidateRows.rows.map((row) => row.id);
  await executor.transaction(async (tx) => {
    // Bonus decisions and direct target payouts acquire this company lock before locking payroll rows.
    await lockCompany(tx, "productionBonus", companyId);
    const locked = await tx.execute<{ id: number }>(sql`
      SELECT id FROM factory_payrolls WHERE company_id = ${companyId} AND status = 'DRAFT'
        AND id = ANY(${sql.param(candidateIds)}::int[]) ORDER BY id FOR UPDATE
    `);
    const eligible = new Set(locked.rows.map((row) => row.id));
    // Overlapping periods retain the caller's attachment order. Keep the
    // allocation, payroll amount and any voucher rebuild in the same transaction.
    for (const payroll of drafts) {
      if (eligible.has(payroll.id)) await attachProductionBonusesToPayroll(tx, payroll.id);
    }
  });
}
