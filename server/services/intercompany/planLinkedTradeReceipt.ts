import { activeLinkedReceipt } from "./activeLinkedReceipt";
// Extracted from ./receipt.ts
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  containerOffloads,
  intercompanyDestinationReceipts,
  inventory,
  ledgerAccounts,
  locations,
  stockItems,
} from "@shared/schema";
import { MoneyDecimal, sumMoney, toMoney } from "../../lib/money";
import { INTERCOMPANY_PAYMENT_LOCK_NAMESPACE } from "./payment-core/paymentAllocationCore";
import { assertPhase5MirroredLines } from "./linkedLineGuard";
import { allocateByWeights, cents, exactPositiveQuantity, requireCostEqual } from "./payment-core/tradeRevisionMath";
import { assertHistoricalReceiptAccountingTx } from "./historical-receipt/historicalReceiptAccounting";
import { loadTradeTx, rejectEdit, requireUnreceived } from "./tradeSync";
import type { DbTransaction } from "../../db";
import type { loadReceivableLinkedTrade } from "./loadReceivableLinkedTrade";
import { type ReceiveIntercompanyTradeInput } from "./loadReceivableLinkedTrade";

export type Phase5ReceivedStockLine = { stockItemId: number; quantity: string; value: string };

/** One verified receiving company's PO lines: allocate the FULL landed amount without inventing cents. */
export function exactDestinationReceiptPlan(
  lines: ReadonlyArray<{
    stockItemId: number;
    quantity: string;
    lineTotal: string;
  }>,
  expectedGoods: string,
  landedCost: string,
  purchaseDiscount = "0",
  verifiedSalesTransfer = false
): Phase5ReceivedStockLine[] {
  if (!lines.length || (!verifiedSalesTransfer && lines.length > 3000)) throw new Error("Verified destination purchase lines are missing");
  const group = new Map<number, { qty: ReturnType<typeof exactPositiveQuantity>; goods: ReturnType<typeof cents> }>();
  let totalGoods = new MoneyDecimal(0);
  for (const line of lines) {
    if (
      !Number.isSafeInteger(line.stockItemId) ||
      line.stockItemId < 1 ||
      !/^\d+(?:\.\d{1,2})?$/.test(line.lineTotal)
    ) {
      throw new Error("A destination PO line lacks verified stock identity or exact USD value");
    }
    const qty = exactPositiveQuantity(line.quantity);
    const goods = cents(line.lineTotal);
    if (goods.lt(0)) throw new Error("Destination PO contains negative goods value");
    const prior = group.get(line.stockItemId);
    group.set(line.stockItemId, {
      qty: (prior?.qty ?? new MoneyDecimal(0)).plus(qty),
      goods: (prior?.goods ?? new MoneyDecimal(0)).plus(goods),
    });
    totalGoods = totalGoods.plus(goods);
  }
  requireCostEqual("Destination PO goods", totalGoods, cents(expectedGoods));
  const cost = cents(landedCost);
  if (!cost.gt(0) || totalGoods.lte(0)) throw new Error("Confirmed landed cost and goods must be positive");
  const discount = cents(purchaseDiscount);
  const netGoods = totalGoods.minus(discount);
  const chargePool = cost.minus(netGoods);
  if (discount.lt(0) || netGoods.lt(0) || chargePool.lt(0)) {
    throw new Error("Confirmed receipt charges and purchase discount do not reconcile");
  }
  const sorted = [...group.entries()].sort((a, b) => a[0] - b[0]);
  // A supplier discount reduces merchandise by value; freight and local
  // handling charges belong to the physical quantity, regardless of price.
  const goods = sorted.map(([, row]) => row.goods);
  const discountedGoods = discount.isZero() ? goods : allocateByWeights(netGoods, goods);
  const charges = allocateByWeights(
    chargePool,
    sorted.map(([, row]) => row.qty)
  );
  const amounts = discountedGoods.map((goodsValue, i) => goodsValue.plus(charges[i]));
  requireCostEqual("Receipt cost allocation", sumMoney(amounts), cost);
  return sorted.map(([stockItemId, totals], i) => ({
    stockItemId,
    quantity: totals.qty.toFixed(3),
    value: amounts[i].toFixed(2),
  }));
}

export async function planLinkedTradeReceipt(
  { trade, fingerprint }: Pick<Awaited<ReturnType<typeof loadReceivableLinkedTrade>>, "trade" | "fingerprint">,
  tx: DbTransaction,
  input: ReceiveIntercompanyTradeInput,
  historicalReceiptRehearsal = false
) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${INTERCOMPANY_PAYMENT_LOCK_NAMESPACE}, ${trade.sourceCompanyId})`);
  const [record] = await tx
    .select()
    .from(intercompanyDestinationReceipts)
    .where(and(eq(intercompanyDestinationReceipts.tradeId, input.tradeId), activeLinkedReceipt()));
  if (record) {
    if (record.requestKey !== input.requestKey || record.requestFingerprint !== fingerprint) {
      rejectEdit(
        "Container was already received; a second offload or modified replay is forbidden",
        "IC_RECEIPT_REPLAY"
      );
    }
    return {
      done: true as const,
      value: {
        receiptId: record.id,
        tradeId: input.tradeId,
        landedCost: record.landedCost,
        localChargeTotal: record.localChargeTotal,
        inventoryValue: cents(record.landedCost).plus(record.localChargeTotal).toFixed(2),
        replayed: true,
      },
    };
  }
  const [prior] = await tx
    .select({ id: intercompanyDestinationReceipts.id })
    .from(intercompanyDestinationReceipts)
    .where(eq(intercompanyDestinationReceipts.tradeId, input.tradeId))
    .limit(1);
  const [usedKey] = await tx
    .select({ id: intercompanyDestinationReceipts.id })
    .from(intercompanyDestinationReceipts)
    .where(eq(intercompanyDestinationReceipts.requestKey, input.requestKey))
    .limit(1);
  if (usedKey)
    rejectEdit("This receipt key already belongs to an earlier receipt; use a new request", "IC_RECEIPT_REPLAY");
  const sourceRevision = prior ? input.requestKey : undefined;
  const data = await loadTradeTx(tx, input.tradeId, true, historicalReceiptRehearsal);
  if (historicalReceiptRehearsal && data.originKind !== "historical-po")
    rejectEdit("Historical receipt rehearsal requires a historical conversion");
  if (data.trade.version !== input.expectedVersion) {
    rejectEdit("Linked purchase order changed; reload the confirmed landed cost", "IC_RECEIPT_STALE");
  }
  requireUnreceived(data);
  if (!data.policy.tradeEnabled) rejectEdit("Trading relationship was disabled before receipt", "IC_RECEIPT_DISABLED");
  const accountingBasis =
    data.originKind === "historical-po"
      ? await assertHistoricalReceiptAccountingTx(tx, data, input.postingDate)
      : ("git" as const);
  const [existingOffload] = await tx
    .select({ id: containerOffloads.id })
    .from(containerOffloads)
    .where(eq(containerOffloads.containerId, data.physical.id));
  if (existingOffload) rejectEdit("Existing legacy offload conflicts with a linked destination receipt");
  const [location] = await tx
    .select()
    .from(locations)
    .where(
      and(
        eq(locations.id, input.locationId),
        eq(locations.companyId, data.trade.destinationCompanyId),
        eq(locations.active, true),
        isNull(locations.deletedAt)
      )
    );
  if (!location)
    rejectEdit("Destination warehouse must be active and belong to the receiving company", "IC_RECEIPT_LOCATION");
  const [account] = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.id, input.inventoryAccountId),
        eq(ledgerAccounts.companyId, data.trade.destinationCompanyId),
        eq(ledgerAccounts.active, true),
        eq(ledgerAccounts.code, "INVENTORY"),
        isNull(ledgerAccounts.deletedAt)
      )
    );
  if (
    !account ||
    !["Asset", "Current Asset"].includes(account.accountType) ||
    input.inventoryAccountId === data.policy.destinationGitAccountId
  ) {
    rejectEdit(
      "Select an existing active ERP INVENTORY asset account distinct from Goods in Transit",
      "IC_RECEIPT_INVENTORY_ACCOUNT"
    );
  }
  assertPhase5MirroredLines(
    data.source.flatMap((group) => group.lines),
    data.destination.lines,
    data.links
  );
  // Only a server-posted sales transfer can use the expanded path. Ordinary
  // imports retain their original limit, even if the file names a transfer.
  let verifiedSalesTransfer = false;
  if (data.destination.lines.length > 3000) {
    const posting = await tx.execute(sql`
      SELECT 1 FROM accounting_posting_requests
      WHERE company_id = ${data.trade.destinationCompanyId}
        AND voucher_id = ${data.destination.po.voucherId}
        AND source_type = 'sales-transfer-transit'
        AND 'Sales transfer ' || source_id = ${data.imported.chargeEvidenceReference}
    `);
    verifiedSalesTransfer = posting.rows.length === 1;
  }
  const rows = exactDestinationReceiptPlan(
    data.destination.lines,
    data.destination.po.itemsTotal ?? "0",
    data.imported.confirmedLandedCost ?? "0",
    data.destination.po.discount ?? "0",
    verifiedSalesTransfer
  );
  // Lock destination inventory in ascending stock ID order in bounded batches.
  // Allocate the cost across the complete order before batching the checks.
  for (let offset = 0; offset < rows.length; offset += 3000) {
    const batch = rows.slice(offset, offset + 3000);
    await verifyReceivingStock(tx, batch, data.trade.destinationCompanyId);
    await checkReceiptInventory(tx, input, batch, data.trade.destinationCompanyId);
  }
  return { done: false as const, data, account, rows, accountingBasis, sourceRevision, verifiedSalesTransfer };
}

function hasUnapprovedVariance(
  input: ReceiveIntercompanyTradeInput,
  current: {
    id: number;
    companyId: number;
    locationId: number;
    stockItemId: number;
    quantity: string;
    averageRate: string;
    totalValue: string;
    lastUpdated: Date;
  }[]
) {
  return (
    input.allowStockVariance !== true &&
    current.some(
      (row) => toMoney(row.quantity).lt(0) || (toMoney(row.quantity).isZero() && !cents(row.totalValue).isZero())
    )
  );
}

async function verifyReceivingStock(tx: DbTransaction, rows: readonly { stockItemId: number }[], companyId: number) {
  const items = await tx
    .select()
    .from(stockItems)
    .where(
      inArray(
        stockItems.id,
        rows.map((row) => row.stockItemId)
      )
    );
  if (items.length !== rows.length || items.some((item) => item.companyId !== companyId)) {
    rejectEdit("Every destination stock item must be owned by the receiving ERP company", "IC_RECEIPT_STOCK_SCOPE");
  }
}
async function checkReceiptInventory(
  tx: DbTransaction,
  input: ReceiveIntercompanyTradeInput,
  rows: readonly { stockItemId: number }[],
  companyId: number
) {
  const current = await tx
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.locationId, input.locationId),
        inArray(
          inventory.stockItemId,
          rows.map((row) => row.stockItemId)
        )
      )
    )
    .orderBy(inventory.stockItemId)
    .for("update");
  if (current.some((row) => row.companyId !== companyId)) {
    rejectEdit("Destination inventory belongs to another company", "IC_RECEIPT_STOCK_SCOPE");
  }
  if (hasUnapprovedVariance(input, current)) {
    rejectEdit(
      "Destination stock has a shortage or residual cost requiring independent COGS review",
      "IC_RECEIPT_STOCK_VARIANCE"
    );
  }
}
