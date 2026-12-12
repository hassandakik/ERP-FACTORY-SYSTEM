import { z } from "zod";
import type { readProfitSnapshot } from "./sackProfitabilitySnapshot";
import {
  indexProfitPieces,
  type PieceIndex,
  type ProfitPiece,
  rowKey,
  moneyCents,
  moneyMicros,
  eachOverlap,
} from "./sackProfitabilityPieces";
import { applyProfitSale } from "./sackProfitabilitySales";
import { requireEvidence } from "./sackProfitabilityFilters";
import { readSubmittedSack } from "../retail-sack-custody/retailSackBatchModel";
import { pendingSackLineSchema } from "../retail-sack-custody/retailPendingSackService";
import { rangeMicros, type OriginalCostLine } from "../retail-sack-custody/retailSackPosAllocation.mjs";
const header = z.object({
  status: z.enum(["submitted", "pending", "reversed"]),
  reversedFromStatus: z.enum(["pending", "submitted"]).optional(),
  sackCode: z.string().optional(),
  sackReference: z.string().min(1),
  supplierId: z.number().int().positive(),
  locationId: z.number().int().positive(),
  baseTotal: z.string(),
  baleType: z.string().nullish(),
  articleCode: z.string().nullish(),
});
export type Snapshot = Awaited<ReturnType<typeof readProfitSnapshot>>;
export type Source = z.infer<typeof header> & {
  sackId: number;
  importDate: string;
  supplierName: string;
};
export type Item = z.infer<typeof pendingSackLineSchema>;
export type ReceiptIndex = {
  index: PieceIndex;
  lines: Map<string, OriginalCostLine>;
  itemsByRow: Map<string, Item>;
  lookup: Map<number, Source>;
  headers: Source[];
};
function receiptIndex(): ReceiptIndex {
  return { index: new Map(), lines: new Map(), itemsByRow: new Map(), lookup: new Map(), headers: [] };
}
export function pendingSource(h: Pick<Source, "status" | "reversedFromStatus">) {
  return h.status === "pending" || h.reversedFromStatus === "pending";
}
function readReceipt(data: ReceiptIndex, record: Snapshot["sacks"][number], events: Snapshot["events"]) {
  const { index, lines, itemsByRow, lookup } = data;
  const h = header.parse(record.metadata);
  const source = {
    ...h,
    sackId: record.id,
    sackCode: h.sackCode ?? "SACK-ID-" + record.id,
    importDate: record.importDate,
    supplierName: record.supplierName ?? "Supplier #" + h.supplierId,
  };
  data.headers.push(source);
  lookup.set(source.sackId, source);
  if (pendingSource(h)) return;
  const sack = readSubmittedSack(
      record.id,
      h.status === "reversed" ? { ...record.metadata, status: "submitted" } : record.metadata
    ),
    contents = z.array(pendingSackLineSchema).parse(record.metadata.contents);
  requireEvidence(
    contents.length === sack.allocation.lines.length,
    "Submitted sack contents do not match allocated lines"
  );
  if (h.status === "reversed")
    requireEvidence(
      record.metadata.reversedStockQuantity === sack.quantity &&
        sack.batches.every((r) => r.status === "available" || r.status === "receiving"),
      "Reversed receipt is missing its original stock cancellation"
    );
  for (const item of contents) {
    const key = rowKey(record.id, item.rowNumber);
    requireEvidence(!itemsByRow.has(key), "Duplicate source item");
    itemsByRow.set(key, item);
  }
  for (const l of sack.allocation.lines) {
    const key = rowKey(record.id, l.rowNumber);
    requireEvidence(itemsByRow.get(key)?.quantity === l.quantity, "Original item quantity changed");
    lines.set(key, l);
  }
  indexProfitPieces(index, record.id, sack, events.get(record.id) ?? []);
}

function applyShortageRange(
  data: ReceiptIndex,
  loss: Snapshot["losses"][number],
  r: Snapshot["losses"][number]["ranges"][number]
) {
  const { lines, index } = data;
  let booked = 0n;
  const key = rowKey(r.sackId, r.rowNumber),
    l = lines.get(key);
  requireEvidence(
    r.sackId === loss.sackId && l && rangeMicros(l, r.offset, r.quantity) === moneyMicros(r.value),
    "Source stock shortage cost changed"
  );
  let qty = 0;
  eachOverlap(index.get(key) ?? [], r.offset, r.quantity, (p, a, n) => {
    requireEvidence(
      p.status === "discarded" &&
        p.locationId === loss.fromLocationId &&
        p.variantId === r.variantId &&
        p.sackReference === r.sackReference,
      "Shortage references different stock"
    );
    p.shortage += n;
    qty += n;
    booked += p.costFor(a, n);
  });
  requireEvidence(qty === r.quantity, "Stock shortage refers to missing pieces");
  return booked;
}

export function accountingEvidence(snapshot: Snapshot) {
  const data = receiptIndex();
  for (const record of snapshot.sacks) readReceipt(data, record, snapshot.events);
  for (const loss of snapshot.losses) {
    if (!data.lookup.has(loss.sackId)) continue;
    const booked = loss.ranges.reduce((sum, r) => sum + applyShortageRange(data, loss, r), 0n);
    requireEvidence(booked === moneyCents(loss.bookedCost), "Booked stock shortage differs from original stock");
  }
  for (const sale of snapshot.sales) applyProfitSale(data.index, data.lines, sale);
  return data;
}

export function assertPhysicalEvidence(p: ProfitPiece) {
  const isSold = p.status === "sold",
    isLost = p.status === "discarded";
  requireEvidence(
    p.netSold === (isSold ? p.quantity : 0) &&
      p.damaged + p.shortage === (isLost ? p.quantity : 0) &&
      [...p.soldIds.entries()].every(([id, q]) => q === (p.saleItemId === id ? p.quantity : 0)),
    "Physical stock does not reconcile to recorded sales and returns"
  );
}
