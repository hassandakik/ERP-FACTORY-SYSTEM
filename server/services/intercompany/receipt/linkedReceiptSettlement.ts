import { inventoryValueMovements } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { sumMoney } from "../../../lib/money";
import { postErpVoucherTx } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { systemAccountIdsTx } from "../../accounting/perpetualInventory/linkedJournal";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { cents } from "../payment-core/tradeRevisionMath";
import { rejectEdit } from "../tradeSync";
import { defined } from "@shared/defined";

type SettlementLine = {
  stockItemId: number;
  quantity: string;
  grossValue: string;
  valueDelta: string;
  cogsVariance: string;
};

export type LinkedReceiptSettlementInput = {
  companyId: number;
  receiptId: number;
  tradeId: number;
  inventoryAccountId: number;
  locationId: number;
  postingDate: string;
  containerNumber: string;
  accountingBasis: "git" | "historical-periodic";
  actorUserId: string;
  reason: string;
  rows: SettlementLine[];
};

/**
 * A linked receipt's immutable item rows and canonical stock movements retain
 * the full landed receipt cost. Like ordinary offloads, covering existing
 * shortages or flushing residual value is a separate COGS settlement.
 * Record actual net inventory value and quantity for dated stock replay;
 * periodic accounting already recognizes this through closing stock.
 */
export async function postLinkedReceiptSettlementTx(tx: DbTransaction, input: LinkedReceiptSettlementInput) {
  await assertTransactionCompanyScope(tx, input.companyId);
  const gross = cents(sumMoney(input.rows.map((row) => row.grossValue)));
  const net = cents(sumMoney(input.rows.map((row) => row.valueDelta)));
  const variance = cents(sumMoney(input.rows.map((row) => row.cogsVariance)));
  if (!net.plus(variance).eq(gross)) {
    rejectEdit("Stock settlement does not reconcile", "IC_RECEIPT_STOCK_VARIANCE");
  }
  let voucherId: number | null = null;
  if (input.accountingBasis === "git" && !variance.isZero()) {
    const cogsAccountId = (await systemAccountIdsTx(tx, input.companyId, ["COGS"])).get("COGS");
    if (!cogsAccountId || cogsAccountId === input.inventoryAccountId) {
      rejectEdit("A distinct COGS system account is required for stock settlement", "IC_RECEIPT_STOCK_VARIANCE");
    }
    const amount = variance.abs().toFixed(2);
    const narration = "Approved linked offload shortage settlement: " + input.containerNumber;
    const posted = await postErpVoucherTx(tx, {
      companyId: input.companyId,
      voucherType: "Journal",
      voucherDate: input.postingDate,
      sourceModule: "INTERCOMPANY_CONTAINER",
      description: narration,
      source: { type: "ic-linked-receipt-stock-settlement", id: input.tradeId },
      actor: { userId: input.actorUserId, reason: input.reason },
      lines: [
        {
          ledgerAccountId: defined(cogsAccountId, "COGS system account"),
          ...(variance.gt(0) ? { debit: amount } : { credit: amount }),
          narration,
        },
        {
          ledgerAccountId: input.inventoryAccountId,
          ...(variance.gt(0) ? { credit: amount } : { debit: amount }),
          narration,
        },
      ],
    });
    if (posted.replayed)
      rejectEdit("Stock settlement journal already exists without matching receipt", "IC_RECEIPT_REPLAY");
    voucherId = posted.voucher.id;
  }
  // Linked receipts have no legacy container_offload_items rows. Store their
  // real quantity/value changes for the existing as-of inventory replay.
  for (const row of input.rows) {
    await tx.insert(inventoryValueMovements).values({
      companyId: input.companyId,
      sourceNumber: "IC-RECEIPT-SETTLEMENT-" + input.receiptId,
      sourceType: "intercompany-receipt-settlement",
      sourceId: String(input.receiptId),
      movementDate: input.postingDate,
      stockItemId: row.stockItemId,
      locationId: input.locationId,
      quantityDelta: row.quantity,
      valueDelta: row.valueDelta,
    });
  }
  return {
    grossReceiptValue: gross.toFixed(2),
    netInventoryValue: net.toFixed(2),
    cogsVariance: variance.toFixed(2),
    voucherId,
    accountingBasis: input.accountingBasis,
    approvedBy: input.actorUserId,
    rows: input.rows,
  };
}
