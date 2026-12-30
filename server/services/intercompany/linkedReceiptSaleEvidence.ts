import { and, eq, gt, asc, isNull, sql } from "drizzle-orm";
import { inventory, salesItems, vouchers, intercompanyDestinationReceipts, intercompanyDestinationReceiptItems } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { isPerpetualInventoryActive } from "../accounting/perpetualInventory/cutover";
import { toMoney } from "../../lib/money";
import { canonicalStockMovements as journal } from "../inventory/canonicalStockMovementTables";
import { readLinkedPartialReturn } from "./linkedReceiptPartialReturnEvidence";
import { replayPartialReturnHistory, verifyOriginalHistory } from "./partialReturnHistoricalReplay";
import type { LinkedReceiptStockImage } from "./verifyLinkedReceiptStock";

type Movement = typeof journal.$inferSelect;
type Balance = typeof inventory.$inferSelect;
type Step = Parameters<typeof replayPartialReturnHistory>[0]["steps"][number];

function saleVoucherId(row: Movement) {
  const id = Number(row.sourceId);
  if (row.sourceType !== "pos-sale" || row.movementKind !== "issue" || row.reversalOfMovementId != null ||
      !Number.isSafeInteger(id) || id < 1 || String(id) !== row.sourceId || !toMoney(row.quantityDelta).lt(0))
    throw new Error("Unverified stock activity after receipt");
  return id;
}

async function readSale(tx: DbTransaction, row: Movement): Promise<Step> {
  const id = saleVoucherId(row);
  const lines = await tx.select({ line: salesItems })
    .from(salesItems)
    .innerJoin(vouchers, eq(vouchers.id, salesItems.voucherId))
    .where(and(eq(vouchers.id, id), eq(vouchers.companyId, row.companyId), isNull(vouchers.deletedAt),
      isNull(vouchers.reversalOfVoucherId), eq(vouchers.optional, false), eq(salesItems.stockItemId, row.stockItemId)))
    .limit(2).for("update");
  const sale = lines[0]?.line;
  if (!sale || lines.length !== 1 || sale.valueMoved == null ||
      !toMoney(sale.quantity).eq(toMoney(row.quantityDelta).negated()) ||
      !toMoney(sale.valueMoved).eq(sale.totalCost))
    throw new Error("A sale needs exact posted stock and cost evidence");
  return {
    id: row.id, type: "sale", quantity: sale.quantity, value: sale.valueMoved,
    sale: { id: sale.id, cost: sale.totalCost, revenue: sale.totalSales },
  };
}

// Prove the signed receipt plus every subsequent sale produces the locked row.
// No sale, cash leg or customer balance is rewritten during an offload reversal.
export async function verifyLaterSalesTx(tx: DbTransaction, image: LinkedReceiptStockImage, current: Balance, partial: Awaited<ReturnType<typeof readLinkedPartialReturn>> = null) {
  const rows = await tx.select().from(journal)
    .where(and(eq(journal.companyId, image.companyId), eq(journal.locationId, image.locationId),
      eq(journal.stockItemId, image.stockItemId), gt(journal.id, image.movementId)))
    .orderBy(asc(journal.id)).for("update");
  if (!rows.length) return null;
  const returned = partial?.rows.find((r) => r.stockItemId === image.stockItemId);
  const sales = rows.filter((row) => row.id !== returned?.movementId);
  const ids = new Set(sales.map(saleVoucherId));
  if (ids.size !== sales.length) throw new Error("Duplicate sale movement after receipt");
  const receipt = { quantity: image.receivedQuantity, value: image.receivedValue };
  const steps: Step[] = [{ id: image.movementId, type: "receipt", ...receipt }];
  for (const row of rows) steps.push(returned && row.id === returned.movementId
    ? { type: "return", id: row.id, quantity: returned.quantity, value: returned.inventoryRelief }
    : await readSale(tx, row));
  verifyOriginalHistory({
    opening: { quantity: image.before.quantity, value: image.before.totalValue, rate: image.before.costMemory },
    current: { quantity: current.quantity, value: current.totalValue, rate: current.averageRate },
    steps,
  });
  return {
    movementIds: rows.map((row) => row.id),
    quantity: toMoney(current.quantity).minus(receipt.quantity).plus(returned?.quantity ?? 0).toFixed(3),
    totalValue: toMoney(current.totalValue).minus(receipt.value).plus(returned?.inventoryRelief ?? 0).toFixed(2),
  };
}


type LockedRows = {
  receipt: typeof intercompanyDestinationReceipts.$inferSelect;
  items: (typeof intercompanyDestinationReceiptItems.$inferSelect)[];
  images: Map<number, LinkedReceiptStockImage>;
  live: Balance[];
  reviewSales: boolean;
  assertReceiptStockImage: typeof import("./verifyLinkedReceiptStock").assertReceiptStockImage;
};

export async function verifyLockedReceiptRows(tx: DbTransaction, input: LockedRows) {
  const { receipt, items, images, live, reviewSales, assertReceiptStockImage } = input;
  const partial = reviewSales ? await readLinkedPartialReturn(tx, receipt.tradeId) : null;
  const balances = new Map(live.map((row) => [row.stockItemId, row]));
  const sales = new Map<number, NonNullable<Awaited<ReturnType<typeof verifyLaterSalesTx>>>>();
  for (const item of items) {
    const proof = images.get(item.stockItemId),
      current = balances.get(item.stockItemId);
    if (!proof || !current) throw new Error("Receipt stock is no longer available");
    const [movement] = await tx
      .select()
      .from(journal)
      .where(eq(journal.id, proof.movementId))
      .for("update");
    if (!movement) throw new Error("Original canonical receipt stock movement is missing");
    const later = reviewSales ? await verifyLaterSalesTx(tx, proof, current, partial) : null;
    if (later) {
      assertReceiptStockImage(receipt, item, proof, movement, {
        ...current, quantity: proof.after.quantity, totalValue: proof.after.totalValue, averageRate: proof.after.costMemory,
      });
      sales.set(item.stockItemId, later);
      continue;
    }
    assertReceiptStockImage(receipt, item, proof, movement, current);
    await assertUntouched(tx, receipt, proof, current.id);
  }
  if (sales.size && await isPerpetualInventoryActive(tx, receipt.destinationCompanyId, receipt.postingDate))
    throw new Error("Later sale journals require perpetual inventory reconciliation");
  return sales;
}

async function assertUntouched(tx: DbTransaction, receipt: LockedRows["receipt"], proof: LinkedReceiptStockImage, inventoryId: number) {
  const result = await tx.execute<{ changed: boolean }>(sql`
    SELECT EXISTS (
      SELECT 1 FROM canonical_stock_movements m
      WHERE m.company_id=${receipt.destinationCompanyId} AND m.location_id=${receipt.locationId}
        AND m.stock_item_id=${proof.stockItemId} AND m.id>${proof.movementId}
      UNION ALL
      SELECT 1 FROM inventory i JOIN intercompany_destination_receipts r ON r.id=${receipt.id}
      WHERE i.id=${inventoryId} AND i.last_updated>r.created_at
    ) AS changed`);
  if (result.rows[0]?.changed !== false)
    throw new Error("Stock has subsequent use or a legacy inventory change; review before correcting the receipt");
}
