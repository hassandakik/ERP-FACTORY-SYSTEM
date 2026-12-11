import { and, eq, inArray, sql } from "drizzle-orm";
import { retailStockOperations } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { lockSackReceiptNamespaceTx } from "./retail-sack-custody/retailSackReceiptReferenceGuard";
import { readOffloadSource } from "./retail-sack-custody/retailSackOffloadSource";
import { readSubmittedSack } from "./retail-sack-custody/retailSackBatchModel";
import { verifySackCustodyTx } from "./retail-sack-custody/retailSackCustody";
import { savedSackSaleAllocationSchema } from "./retail-sack-custody/retailSackPosEvidence";
import { assertPriorSackOffloadsTx } from "./retail-sack-custody/assertPriorSackOffloadsTx";
import { assertSubmittedSackAssetTx } from "./retail-sack-custody/assertSubmittedSackAssetTx";
import { ensureRetailAccountingSettingsTx } from "./retail-accounting-settings/retailAccountingSettingsService";
import {
  planSackPosSale,
  applySackPosRangeChanges,
  bookedSackPieceCost,
  type AvailableRange,
  type SaleRange,
} from "./retail-sack-custody/retailSackPosAllocation.mjs";

export async function lockSackPosCompanyTx(tx: DbTransaction, companyId: number) {
  await assertTransactionCompanyScope(tx, companyId);
  await lockSackReceiptNamespaceTx(tx, companyId);
}
type Source = { id: number; metadata: Record<string, unknown>; sack: ReturnType<typeof readOffloadSource> };
export async function loadSackPosSourcesTx(
  tx: DbTransaction,
  companyId: number,
  filter: { variantId: number; locationId: number } | { sackIds: number[] }
): Promise<Source[]> {
  if ("sackIds" in filter && !filter.sackIds.length) return [];
  const conditions = [
    eq(retailStockOperations.companyId, companyId),
    eq(retailStockOperations.operationType, "pending_sack"),
    sql`${retailStockOperations.metadata}->>'status'='submitted'`,
  ];
  if ("sackIds" in filter) conditions.push(inArray(retailStockOperations.id, filter.sackIds));
  else
    conditions.push(sql`((${retailStockOperations.metadata}->'batches') @> ${JSON.stringify([{ ...filter, status: "receiving" }])}::jsonb OR
    (${retailStockOperations.metadata}->'batches') @> ${JSON.stringify([{ ...filter, status: "available" }])}::jsonb)`);
  const rows = await tx
    .select({ id: retailStockOperations.id, metadata: retailStockOperations.metadata })
    .from(retailStockOperations)
    .where(and(...conditions))
    .orderBy(retailStockOperations.id)
    .limit(501)
    .for("update");
  if (rows.length > 500) throw Error("Too many tracked sacks for one POS transaction");
  if ("sackIds" in filter && rows.length !== new Set(filter.sackIds).size) throw Error("Original sold sack is missing");
  return rows.map((row) => ({ ...row, sack: readOffloadSource(row.id, row.metadata) }));
}
export function findOriginalAllocation(sources: Source[], range: { sackId: number; rowNumber: number }) {
  const source = sources.find((s) => s.id === range.sackId);
  const line = source?.sack.allocation.lines.find((l) => l.rowNumber === range.rowNumber);
  if (!line) throw Error("Original sold allocation is missing");
  return line;
}
type StockLocation = { companyId: number; locationId: number };
function verifySelectedLocation(source: Source, selected: SaleRange[], locationId: number, accountId: number) {
  for (const piece of selected) {
    const intervals = source.sack.batches.filter(
      (r) =>
        r.rowNumber === piece.rowNumber &&
        r.offset < piece.offset + piece.quantity &&
        r.offset + r.quantity > piece.offset
    );
    if (
      !intervals.length ||
      intervals.some(
        (r) =>
          r.variantId !== piece.variantId ||
          r.locationId !== locationId ||
          (r.inventoryAccountId ?? source.sack.offloadState?.destinationAccountId) !== accountId
      )
    )
      throw Error("Sack location or inventory account changed; reconcile before moving stock");
  }
}
export async function bookedTrackedCostTx(
  tx: DbTransaction,
  { companyId, locationId, verifyLocation = true }: StockLocation & { verifyLocation?: boolean },
  sources: Source[],
  ranges: SaleRange[]
) {
  let total = new MoneyDecimal(0);
  if (!ranges.length) return total;
  const settings = await ensureRetailAccountingSettingsTx(tx, companyId, locationId);
  for (const id of new Set(ranges.map((r) => r.sackId))) {
    const source = sources.find((s) => s.id === id);
    if (!source || !source.sack.offloadState) throw Error("Original offload evidence is missing");
    await verifySackCustodyTx(tx, companyId, source.sack);
    await assertSubmittedSackAssetTx(tx, companyId, id, source.metadata, source.sack.offloadState.sourceAccountId);
    const events = await assertPriorSackOffloadsTx(tx, companyId, id, source.sack);
    const selected = ranges.filter((r) => r.sackId === id);
    if (verifyLocation) verifySelectedLocation(source, selected, locationId, settings.inventoryAssetLedgerAccountId);
    if (selected.some((r) => r.sackReference !== source.sack.sackReference))
      throw Error("Original sack reference changed");
    total = total.plus(bookedSackPieceCost(events, selected, (r) => findOriginalAllocation(sources, r)));
  }
  return total;
}
export async function persistSackPosRangesTx(
  tx: DbTransaction,
  companyId: number,
  sources: Source[],
  ranges: SaleRange[],
  { saleItemId, disposition }: { saleItemId: number; disposition: "sale" | "restock" | "discard" }
) {
  for (const source of sources) {
    const selected = ranges.filter((r) => r.sackId === source.id);
    if (!selected.length) continue;
    const batches = applySackPosRangeChanges(source.sack.batches, selected, saleItemId, disposition);
    const metadata = { ...source.metadata, batches, version: source.sack.version + 1 };
    readSubmittedSack(source.id, metadata);
    await tx
      .update(retailStockOperations)
      .set({ metadata })
      .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, source.id)));
  }
}
/** Legacy-only rows use the existing sale implementation; tracked rows never
 * sell receiving stock, even if the caller has a negative-stock permission. */
export async function prepareSackPosSaleTx(
  tx: DbTransaction,
  { companyId, variantId, locationId }: StockLocation & { variantId: number },
  stock: { quantity: string; averageCost: string; exactValue?: string },
  quantity: number
) {
  const sources = await loadSackPosSourcesTx(tx, companyId, { variantId, locationId });
  if (!sources.length) return null;
  const ranges: AvailableRange[] = sources.flatMap((source) =>
    source.sack.batches
      .filter(
        (r) =>
          r.variantId === variantId &&
          r.locationId === locationId &&
          (r.status === "receiving" || r.status === "available")
      )
      .map((r) => ({
        ...r,
        status: r.status as "receiving" | "available",
        sackReference: source.sack.sackReference,
        allocation: findOriginalAllocation(sources, r),
      }))
  );
  const plan = planSackPosSale(stock, ranges, variantId, locationId, quantity);
  const legacyBooked = new MoneyDecimal(plan.legacyCost).toDecimalPlaces(2);
  const booked = (await bookedTrackedCostTx(tx, { companyId, locationId }, sources, plan.ranges)).plus(legacyBooked);
  const allocation = savedSackSaleAllocationSchema.parse({
    format: 1,
    quantity,
    ranges: plan.ranges,
    legacyQuantity: plan.legacyQuantity,
    legacyCost: plan.legacyCost,
    exactCost: plan.exactCost,
    bookedCost: booked.toFixed(2),
    legacyBookedCost: legacyBooked.toFixed(2),
  });
  return { plan, allocation, sources };
}
