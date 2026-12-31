import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { StockReportCheck } from "@shared/stockSummaryProfitability";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { isPerpetualInventoryActive } from "../../accounting/perpetualInventory/cutover";
import { ledgerBalancesByCode } from "../../accounting/perpetualInventory/linkedJournal";
import { compareAmounts, information, notApplicable } from "./reportChecks";
import type { LedgerScope } from "../../accounting/integrity/salesLedgerEvidence";

/**
 * The stock account of the ledger against the closing stock. It can only agree
 * once the company keeps perpetual inventory. Until then purchases are booked
 * as an expense and the ledger holds no stock to compare with, which is not
 * the same as a comparison that succeeded.
 */
export async function inventoryLedgerCheck(
  tx: DbTransaction,
  scope: LedgerScope,
  closing: Decimal
): Promise<StockReportCheck> {
  const perpetual =
    scope.wholeCompany &&
    scope.companyType !== "supplier_partner" &&
    (await isPerpetualInventoryActive(tx, scope.companyId, scope.endDate));
  if (!perpetual) return notApplicable("inventory-ledger");
  const balances = await ledgerBalancesByCode(tx, scope.companyId, ["INVENTORY"], scope.endDate);
  const ledger = balances.get("INVENTORY") ?? closing.times(0);
  return compareAmounts("inventory-ledger", closing, ledger, closing.equals(ledger) ? 0 : 1);
}

/**
 * Documents entered on a later day than the one they are dated. They are
 * counted on their own date, so a report printed before they were entered
 * showed other figures. One day is allowed: the server's day is not the company's.
 */
export async function lateEntriesCheck(
  tx: DbTransaction,
  scope: LedgerScope,
  voucherIds: readonly number[]
): Promise<StockReportCheck> {
  if (!voucherIds.length) return information("late-entries", 0);
  const [row] = resultRows<{ late: number }>(
    await tx.execute(sql`
      SELECT COUNT(*)::int AS late FROM vouchers v
       WHERE v.company_id = ${scope.companyId}
         AND v.id IN (SELECT value::int FROM jsonb_array_elements_text(${JSON.stringify(voucherIds)}::jsonb))
         AND v.created_at::date > COALESCE(v.effective_date, v.voucher_date) + 1
    `)
  );
  return information("late-entries", row?.late ?? 0);
}
