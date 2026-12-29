import { and, eq, sql } from "drizzle-orm";
import { factoryDaybookEntries, factorySettings, voucherEntries, vouchers } from "@shared/schema";
import type { db } from "../../db";

/** The concrete drizzle transaction handle, inferred from the shared client. */
type DrizzleTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
import { classifyVoucherLedgerExpectation } from "./accounting-audit/voucherLedgerExpectation";
import {
  ConvergenceReconciliationError,
  type AccountingConvergenceSnapshot,
  type ConvergenceReconciliationAdapter,
  type StockConvergenceSnapshot,
} from "./convergence/convergenceReconciliation";
import { positiveIdCheck, requiredTextCheck } from "../../lib/requiredValue";

export type AuthoritativeStockSnapshotLoader = (input: {
  tx: DrizzleTransaction;
  companyId: number;
}) => Promise<StockConvergenceSnapshot[]>;

const asInteger = positiveIdCheck(
  (message) => new ConvergenceReconciliationError("CONVERGENCE_DATABASE_ROW_INVALID", message)
);

const asDecimalString = requiredTextCheck(
  (message) => new ConvergenceReconciliationError("CONVERGENCE_DATABASE_ROW_INVALID", message)
);

/**
 * The Factory Daybook side of one voucher row. The writers mirror a Payment or
 * Receipt only for a company with factory settings, so only there must such a
 * voucher have exactly one mirror. Journals are mirrored on a best-effort basis: a
 * mirror may be absent, but one that exists must agree. Duplicate mirrors fail
 * closed rather than being hidden by aggregation.
 */
function readDaybookMirror(
  row: Record<string, unknown>,
  voucherId: number
): Pick<AccountingConvergenceSnapshot, "daybookBaseAmount" | "expectsDaybook" | "allowsDaybook"> {
  const daybookCount = Number(row.daybookCount ?? 0);
  if (!Number.isInteger(daybookCount) || daybookCount < 0) {
    throw new ConvergenceReconciliationError(
      "CONVERGENCE_DATABASE_ROW_INVALID",
      `Voucher ${voucherId} returned an invalid Daybook count`
    );
  }
  if (daybookCount > 1) {
    throw new ConvergenceReconciliationError(
      "CONVERGENCE_DUPLICATE_DAYBOOK",
      `Voucher ${voucherId} has ${daybookCount} Factory Daybook mirrors`
    );
  }
  const isPaymentOrReceipt = row.voucherType === "Payment" || row.voucherType === "Receipt";
  return {
    daybookBaseAmount:
      row.daybookBaseAmount == null ? null : asDecimalString(row.daybookBaseAmount, "daybookBaseAmount"),
    expectsDaybook: isPaymentOrReceipt && row.keepsFactoryDaybook === true,
    allowsDaybook: isPaymentOrReceipt || row.voucherType === "Journal",
  };
}

/**
 * Loads the authoritative accounting reconciliation surface directly from the
 * persisted Voucher/VoucherEntry/Factory Daybook rows. This adapter is read-only:
 * discrepancies are returned to the reconciler and are never repaired here.
 *
 * The voucher total is the source-document expectation. VoucherEntry rows are the
 * canonical ledger posting evidence, and readDaybookMirror states the Daybook rules.
 */
export async function loadDatabaseAccountingConvergenceSnapshots(input: {
  tx: DrizzleTransaction;
  companyId: number;
}): Promise<AccountingConvergenceSnapshot[]> {
  const { tx, companyId } = input;

  const rows = await tx
    .select({
      voucherId: vouchers.id,
      companyId: vouchers.companyId,
      voucherType: vouchers.voucherType,
      voucherTotal: vouchers.totalAmount,
      voucherDeletedAt: vouchers.deletedAt,
      ledgerBaseDebit: sql<string>`coalesce(sum(coalesce(${voucherEntries.baseDebitAmount}, ${voucherEntries.debitAmount}, 0)), 0)`,
      ledgerBaseCredit: sql<string>`coalesce(sum(coalesce(${voucherEntries.baseCreditAmount}, ${voucherEntries.creditAmount}, 0)), 0)`,
      daybookCount: sql<number>`count(distinct ${factoryDaybookEntries.id})`,
      daybookBaseAmount: sql<string | null>`case
        when count(distinct ${factoryDaybookEntries.id}) = 0 then null
        else max(${factoryDaybookEntries.amountUsd})
      end`,
      keepsFactoryDaybook: sql<boolean>`exists (
        select 1 from ${factorySettings} where ${factorySettings.companyId} = ${companyId}
      )`,
    })
    .from(vouchers)
    .leftJoin(voucherEntries, eq(voucherEntries.voucherId, vouchers.id))
    .leftJoin(
      factoryDaybookEntries,
      and(
        eq(factoryDaybookEntries.companyId, vouchers.companyId),
        eq(factoryDaybookEntries.referenceTable, "vouchers"),
        eq(factoryDaybookEntries.referenceId, vouchers.id)
      )
    )
    // Every voucher is loaded, cancelled ones included. What differs is which
    // comparisons apply, and that is stated per row below rather than by
    // excluding rows here — an excluded row is one nobody checks again, and a
    // cancelled voucher that kept its Daybook mirror is exactly the kind of
    // leftover that filtering on deletedAt would hide forever.
    .where(eq(vouchers.companyId, companyId))
    .groupBy(vouchers.id, vouchers.companyId, vouchers.voucherType, vouchers.totalAmount, vouchers.deletedAt);

  return rows.map((row: Record<string, unknown>) => {
    const voucherId = asInteger(row.voucherId, "voucherId");
    const rowCompanyId = asInteger(row.companyId, "companyId");
    if (rowCompanyId !== companyId) {
      throw new ConvergenceReconciliationError(
        "CONVERGENCE_COMPANY_MISMATCH",
        `Accounting database row ${voucherId} crossed the requested company boundary`
      );
    }

    const voucherTotal = asDecimalString(row.voucherTotal, "voucherTotal");
    return {
      voucherId,
      companyId: rowCompanyId,
      voucherBaseDebit: voucherTotal,
      voucherBaseCredit: voucherTotal,
      ledgerBaseDebit: asDecimalString(row.ledgerBaseDebit, "ledgerBaseDebit"),
      ledgerBaseCredit: asDecimalString(row.ledgerBaseCredit, "ledgerBaseCredit"),
      ...readDaybookMirror(row, voucherId),
      ledgerExpectation: classifyVoucherLedgerExpectation(row.voucherType),
      voucherCancelled: row.voucherDeletedAt != null,
    };
  });
}

/**
 * Creates the production reconciliation adapter while keeping inventory source
 * documents explicit. Different stock domains have different authoritative source
 * tables; callers must provide the company-scoped stock loader rather than falling
 * back to a broad/unscoped inventory query.
 */
export function createDatabaseConvergenceAdapter(
  loadStockSnapshots: AuthoritativeStockSnapshotLoader
): ConvergenceReconciliationAdapter<DrizzleTransaction> {
  return {
    loadAccountingSnapshots: ({ tx, companyId }) => loadDatabaseAccountingConvergenceSnapshots({ tx, companyId }),
    loadStockSnapshots,
  };
}
