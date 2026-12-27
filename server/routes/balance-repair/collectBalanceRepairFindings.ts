// Extracted from ./scan.ts
import type { Request, Response } from "express";
import { db } from "../../db";
import { propertyMonthlyLedger, propertyContracts, propertyUnits } from "../../../shared/schema";
import { eq, sql } from "drizzle-orm";
import { LedgerDrift, VoucherEntryMissing, parseNum } from "../../services/balance-repair/_helpers";
import { resultRows } from "../../lib/queryResult";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export async function collectBalanceRepairFindings(req: Request, res: Response) {
  const companyId: number | undefined = req.session.currentCompanyId;
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  // ── 1. Ledger drift: paid_amount vs sum of property_payments ─────────
  const allLedger = await db.select().from(propertyMonthlyLedger).where(eq(propertyMonthlyLedger.companyId, companyId));

  const pmtSumsRows = await db.execute(sql`
          SELECT ledger_row_id, COALESCE(SUM(amount::numeric), 0) AS total_paid
          FROM property_payments
          WHERE company_id = ${companyId} AND ledger_row_id IS NOT NULL
          GROUP BY ledger_row_id
        `);
  const pmtMap = new Map<number, number>();
  for (const row of resultRows(pmtSumsRows)) {
    pmtMap.set(Number(row.ledger_row_id), parseNum(row.total_paid));
  }

  // Load contract + unit info for labels
  const contracts = await db.select().from(propertyContracts).where(eq(propertyContracts.companyId, companyId));
  const contractMap = new Map(contracts.map((c) => [c.id, c]));

  const allUnits = await db
    .select({
      id: propertyUnits.id,
      locationGroup: propertyUnits.locationGroup,
      unitNumber: propertyUnits.unitNumber,
      unitType: propertyUnits.unitType,
    })
    .from(propertyUnits)
    .where(eq(propertyUnits.companyId, companyId));
  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const ledgerDrifts: LedgerDrift[] = [];
  for (const row of allLedger) {
    const computed = pmtMap.get(row.id) ?? 0;
    const stored = parseNum(row.paidAmount);
    const diff = Math.abs(computed - stored);
    if (diff > 0.005) {
      const contract = contractMap.get(row.contractId);
      const unit = unitMap.get(row.unitId ?? contract?.unitId ?? 0);
      const buildLedgerDriftsEntry = () => ({
        id: row.id,
        contractId: row.contractId,
        year: row.year,
        month: row.month,
        module: row.module ?? "PROPERTIES",
        tenantName: contract?.tenantName ?? `Contract #${row.contractId}`,
        unitLabel: unit ? `${unit.locationGroup}/${unit.unitNumber}` : `Unit#${row.unitId}`,
        storedPaid: stored,
        computedPaid: computed,
        diff,
      });
      ledgerDrifts.push(buildLedgerDriftsEntry());
    }
  }

  // ── 2. Rent voucher entry missing: payment has voucher_id but entries absent/voucher soft-deleted ──
  const paymentsWithVoucher = await readRepairCandidates(companyId);

  const voucherEntryMissing: VoucherEntryMissing[] = [];
  const seenVoucherIds = new Set<number>(); // deduplicate (split payments share one voucher)
  for (const row of resultRows<{
    payment_id: number;
    voucher_id: number;
    contract_id: number;
    unit_id: number | null;
    module: string | null;
    amount: string | null;
    payment_date: string;
    entry_count: string | number | null;
    voucher_deleted_at: string | null;
    cash_account_id: number | null;
    cash_account_name: string | null;
    unit_type: string | null;
  }>(paymentsWithVoucher)) {
    const vid = Number(row.voucher_id);
    if (seenVoucherIds.has(vid)) continue;
    const entryCount = Number(row.entry_count ?? 0);
    const checkDeletedVoucher = () => {
      const isDeleted = !!row.voucher_deleted_at;
      if (entryCount === 0 || isDeleted) {
        seenVoucherIds.add(vid);
        const contract = contractMap.get(Number(row.contract_id));
        const unit = unitMap.get(Number(row.unit_id));
        voucherEntryMissing.push({
          paymentId: Number(row.payment_id),
          voucherId: vid,
          contractId: Number(row.contract_id),
          module: row.module ?? "PROPERTIES",
          tenantName: contract?.tenantName ?? `Contract #${row.contract_id}`,
          unitLabel: unit ? `${unit.locationGroup}/${unit.unitNumber}` : `Unit#${row.unit_id}`,
          amount: parseNum(row.amount),
          paymentDate: row.payment_date,
          cashAccountId: row.cash_account_id ? Number(row.cash_account_id) : null,
          cashAccountName: row.cash_account_name ?? "(unknown account)",
          unitType: row.unit_type ?? "WAREHOUSE",
          issue: isDeleted ? "SOFT_DELETED_VOUCHER" : "EMPTY_VOUCHER",
        });
      }
    };
    checkDeletedVoucher();
  }
  return { done: false as const, companyId, contracts, unitMap, ledgerDrifts, voucherEntryMissing };
}

function readRepairCandidates(companyId: number) {
  return db.execute(sql`
          SELECT
            pp.id          AS payment_id,
            pp.voucher_id,
            pp.contract_id,
            pp.module,
            pp.amount,
            pp.payment_date,
            pp.cash_account_id,
            pp.unit_id,
            v.deleted_at   AS voucher_deleted_at,
            (SELECT COUNT(*) FROM voucher_entries ve WHERE ve.voucher_id = pp.voucher_id) AS entry_count,
            la.name        AS cash_account_name,
            pu.unit_type
          FROM property_payments pp
          JOIN vouchers v ON v.id = pp.voucher_id
          LEFT JOIN ledger_accounts la ON la.id = pp.cash_account_id
          LEFT JOIN property_units pu ON pu.id = pp.unit_id
          WHERE pp.company_id = ${companyId}
            AND pp.voucher_id IS NOT NULL
        `);
}
