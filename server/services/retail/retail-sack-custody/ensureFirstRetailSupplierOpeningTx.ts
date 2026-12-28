import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import type { RetailJournalActor } from "./retailLedgerPosting";
import {
  planRetailInventoryOpeningTx,
  retailInventoryOpeningTx,
  writeRetailInventoryOpeningPlanTx,
} from "../retailInventoryJournal";
import { rows } from "../planRetailInventoryOpeningTx";
import { lockCompany } from "../../../lib/companyLocks";

const manualOpeningRequired = "Apply the Retail inventory accounting opening before importing supplier purchases";

async function requireEmptyPurchaseHistory(tx: DbTransaction, companyId: number) {
  const [history] = await rows<{ has_history: boolean }>(
    tx,
    sql`SELECT
      EXISTS (SELECT 1 FROM retail_stock_movements WHERE company_id = ${companyId})
      OR EXISTS (SELECT 1 FROM retail_stock_operations WHERE company_id = ${companyId}
        AND operation_type NOT IN ('sack_source_reservation','sack_intake_draft','sack_contents_edit'))
      OR EXISTS (SELECT 1 FROM vouchers WHERE company_id = ${companyId})
      OR EXISTS (
        SELECT 1 FROM ledger_accounts
        WHERE company_id = ${companyId}
          AND (
            COALESCE(opening_balance, 0) <> 0
            OR COALESCE(opening_balance_base_amount, 0) <> 0
            OR COALESCE(opening_balance_native_amount, 0) <> 0
          )
      )
      AS has_history`
  );
  if (!history || history.has_history) throw new Error(manualOpeningRequired);
}

/**
 * A genuinely unused Retail company needs no equity adjustment. Initialize its
 * zero opening on the business date in the first purchase transaction, using
 * the same reviewed-plan writer and opening lock as the manual opening.
 * Any historical activity or nonzero accounting value still requires review
 * by an Owner; never turn an existing stock balance into an automatic opening.
 */
export async function ensureFirstRetailSupplierOpeningTx(
  tx: DbTransaction,
  companyId: number,
  invoiceDate: string,
  today: string,
  actor: RetailJournalActor
): Promise<string> {
  const existing = await retailInventoryOpeningTx(tx, companyId);
  if (existing) return String(existing.openingDate).slice(0, 10);

  // This stronger lock serializes the exceptional first receipt with manual
  // opening and other stock writes, without a SHARE-to-write lock upgrade.
  await tx.execute(sql`LOCK TABLE retail_variant_inventory IN SHARE ROW EXCLUSIVE MODE`);
  await lockCompany(tx, "retailInventoryOpening", companyId);
  const concurrent = await retailInventoryOpeningTx(tx, companyId);
  if (concurrent) return String(concurrent.openingDate).slice(0, 10);

  if (invoiceDate !== today) throw new Error(manualOpeningRequired);
  await requireEmptyPurchaseHistory(tx, companyId);

  const plan = await planRetailInventoryOpeningTx(tx, companyId, today);
  if (
    plan.blockers.length ||
    plan.stockRows !== 0 ||
    plan.negativeRows !== 0 ||
    plan.subLedgerValue !== "0.00" ||
    plan.ledgerBalance !== "0.00" ||
    plan.amount !== "0.00"
  ) {
    throw new Error(manualOpeningRequired);
  }

  await writeRetailInventoryOpeningPlanTx(tx, plan, actor);
  return plan.openingDate;
}
