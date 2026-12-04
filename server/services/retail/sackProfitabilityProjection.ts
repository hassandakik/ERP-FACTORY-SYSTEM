import { z } from "zod";
import type {
  SackProfitReport,
  SackProfitRow,
  SackProfitMetrics,
  SackProfitItem,
} from "@shared/retailSackProfitability";
import { type readProfitSnapshot } from "./sackProfitabilitySnapshot";
import {
  indexProfitPieces,
  type PieceIndex,
  rowKey,
  moneyCents,
  moneyMicros,
  eachOverlap,
} from "./sackProfitabilityPieces";
import { applyProfitSale } from "./sackProfitabilitySales";
import {
  requireEvidence,
  type ProfitFilters,
} from "./sackProfitabilityFilters";
import { readSubmittedSack } from "./retailSackBatchModel";
import { pendingSackLineSchema } from "./retailPendingSackService";
import {
  rangeMicros,
  type OriginalCostLine,
} from "./retailSackPosAllocation.mjs";
import { MoneyDecimal } from "../../lib/money";
import {
  counts,
  type Measures,
  add,
  measures,
  type Group,
  group,
  groups,
} from "./sackProfitabilityMeasures";
const normalize = (s: string) => s.trim().toLowerCase();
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
type Snapshot = Awaited<ReturnType<typeof readProfitSnapshot>>;
type Source = z.infer<typeof header> & {
  sackId: number;
  importDate: string;
  supplierName: string;
};
export function projectSackProfitability(
  snapshot: Snapshot,
  f: ProfitFilters,
  exportAll: boolean,
): SackProfitReport {
  const index: PieceIndex = new Map(),
    lines = new Map<string, OriginalCostLine>();
  const headers: Source[] = [],
    itemsByRow = new Map<string, z.infer<typeof pendingSackLineSchema>>();
  for (const record of snapshot.sacks) {
    const h = header.parse(record.metadata);
    const source = {
      ...h,
      sackId: record.id,
      sackCode: h.sackCode ?? "SACK-ID-" + record.id,
      importDate: record.importDate,
      supplierName: record.supplierName ?? "Supplier #" + h.supplierId,
    };
    headers.push(source);
    if (h.status === "pending" || h.reversedFromStatus === "pending") continue;
    const sack = readSubmittedSack(
        record.id,
        h.status === "reversed"
          ? { ...record.metadata, status: "submitted" }
          : record.metadata,
      ),
      contents = z.array(pendingSackLineSchema).parse(record.metadata.contents);
    requireEvidence(
      contents.length === sack.allocation.lines.length,
      "Submitted sack contents do not match allocated lines",
    );
    if (h.status === "reversed")
      requireEvidence(
        record.metadata.reversedStockQuantity === sack.quantity &&
          sack.batches.every(
            (r) => r.status === "available" || r.status === "receiving",
          ),
        "Reversed receipt is missing its original stock cancellation",
      );
    for (const item of contents) {
      const key = rowKey(record.id, item.rowNumber);
      requireEvidence(!itemsByRow.has(key), "Duplicate source item");
      itemsByRow.set(key, item);
    }
    for (const l of sack.allocation.lines) {
      const key = rowKey(record.id, l.rowNumber);
      requireEvidence(
        itemsByRow.get(key)?.quantity === l.quantity,
        "Original item quantity changed",
      );
      lines.set(key, l);
    }
    indexProfitPieces(
      index,
      record.id,
      sack,
      snapshot.events.get(record.id) ?? [],
    );
  }
  const lookup = new Map(headers.map((h) => [h.sackId, h]));
  for (const loss of snapshot.losses) {
    if (!lookup.has(loss.sackId)) continue;
    let booked = 0n;
    for (const r of loss.ranges) {
      const key = rowKey(r.sackId, r.rowNumber),
        l = lines.get(key);
      requireEvidence(
        r.sackId === loss.sackId &&
          l &&
          rangeMicros(l, r.offset, r.quantity) === moneyMicros(r.value),
        "Source stock shortage cost changed",
      );
      let qty = 0;
      eachOverlap(index.get(key) ?? [], r.offset, r.quantity, (p, a, n) => {
        requireEvidence(
          p.status === "discarded" &&
            p.locationId === loss.fromLocationId &&
            p.variantId === r.variantId &&
            p.sackReference === r.sackReference,
          "Shortage references different stock",
        );
        p.shortage += n;
        qty += n;
        booked += p.costFor(a, n);
      });
      requireEvidence(
        qty === r.quantity,
        "Stock shortage refers to missing pieces",
      );
    }
    requireEvidence(
      booked === moneyCents(loss.bookedCost),
      "Booked stock shortage differs from original stock",
    );
  }
  for (const sale of snapshot.sales) applyProfitSale(index, lines, sale);
  const rows: SackProfitRow[] = [],
    items: SackProfitItem[] = [],
    total = counts();
  const bySupplier = new Map<string, Group>(),
    byType = new Map<string, Group>();
  type ItemGroup = {
    info: Omit<SackProfitItem, keyof SackProfitMetrics>;
    m: Measures;
  };
  const itemGroups = new Map<number, Map<string, ItemGroup>>();

  for (const [key, pieces] of index) {
    const si = itemsByRow.get(key)!,
      h = lookup.get(pieces[0].sackId)!;
    for (const p of pieces) {
      const isSold = p.status === "sold",
        isLost = p.status === "discarded";
      requireEvidence(
        p.netSold === (isSold ? p.quantity : 0) &&
          p.damaged + p.shortage === (isLost ? p.quantity : 0) &&
          [...p.soldIds.entries()].every(
            ([id, q]) => q === (p.saleItemId === id ? p.quantity : 0),
          ),
        "Physical stock does not reconcile to recorded sales and returns",
      );
      if (
        (f.locationId && p.locationId !== f.locationId) ||
        (f.category && normalize(si.category) !== normalize(f.category)) ||
        (f.minPrice !== undefined && si.sellingPrice < f.minPrice) ||
        (f.maxPrice !== undefined && si.sellingPrice > f.maxPrice) ||
        (f.offloadFrom && (!p.offloadDate || p.offloadDate < f.offloadFrom)) ||
        (f.offloadTo && (!p.offloadDate || p.offloadDate > f.offloadTo))
      )
        continue;
      if (
        f.search &&
        ![
          si.name,
          si.sku,
          p.barcode,
          h.articleCode,
          h.sackReference,
          h.sackCode,
        ].some((s) => s && normalize(s).includes(normalize(f.search!)))
      )
        continue;
      const byItem = itemGroups.get(h.sackId) ?? new Map<string, ItemGroup>();
      itemGroups.set(h.sackId, byItem);
      const itemKey = p.rowNumber + "/" + p.locationId;
      const g = byItem.get(itemKey) ?? {
        info: {
          sackId: p.sackId,
          rowNumber: p.rowNumber,
          name: si.name,
          category: si.category,
          sku: si.sku,
          barcode: p.barcode,
          locationId: p.locationId,
          locationName:
            snapshot.names.get(p.locationId) ?? "Location #" + p.locationId,
          sellingPrice: new MoneyDecimal(si.sellingPrice).toFixed(2),
        },
        m: counts(),
      };
      const live = h.status !== "reversed" && !isSold && !isLost;
      add(g.m, {
        quantity: p.quantity,
        sold: p.netSold,
        remaining: live ? p.quantity : 0,
        lost: isLost ? p.quantity : 0,
        transit: p.status === "in_transit" ? p.quantity : 0,
        cost: p.cost,
        revenue: p.revenue,
        cogs: (isSold ? p.cost : 0n) + p.damagedCost,
        stock: live ? p.cost : 0n,
        loss: isLost ? p.cost : 0n,
      });
      byItem.set(itemKey, g);
    }
  }
  const wantItems =
    exportAll || f.sackId !== undefined || f.sackIds?.length === 1;
  for (const h of headers) {
    const m = counts();
    if (h.status === "pending" || h.reversedFromStatus === "pending") {
      if (
        f.category ||
        f.offloadFrom ||
        f.offloadTo ||
        f.minPrice !== undefined ||
        f.maxPrice !== undefined ||
        (f.minQuantity && f.minQuantity > 0) ||
        (f.locationId && h.locationId !== f.locationId)
      )
        continue;
      if (
        f.search &&
        ![h.sackReference, h.sackCode, h.articleCode].some(
          (s) => s && normalize(s).includes(normalize(f.search!)),
        )
      )
        continue;
      m.cost = moneyCents(h.baseTotal);
      m.stock = h.status === "reversed" ? 0n : m.cost;
    } else {
      let any = false;
      for (const { info, m: item } of itemGroups.get(h.sackId)?.values() ??
        []) {
        if (
          (f.minQuantity !== undefined && item.remaining < f.minQuantity) ||
          (f.maxQuantity !== undefined && item.remaining > f.maxQuantity)
        )
          continue;
        any = true;
        add(m, item);
        if (wantItems) items.push({ ...info, ...measures(item) });
      }
      if (!any) continue;
    }
    const baleType = h.baleType?.trim() || null;
    rows.push({
      sackId: h.sackId,
      sackReference: h.sackReference,
      sackCode: h.sackCode ?? "SACK-ID-" + h.sackId,
      supplierId: h.supplierId,
      supplierName: h.supplierName,
      baleType,
      articleCode: h.articleCode?.trim() || null,
      importDate: h.importDate,
      status: h.status,
      ...measures(m),
    });
    group(bySupplier, String(h.supplierId), h.supplierName, m);
    group(
      byType,
      baleType ? normalize(baleType) : "",
      baleType ?? "Unspecified",
      m,
    );
    add(total, m);
  }
  const groupedTypes = groups(byType).map((g) => ({
    ...g,
    key: g.key ? g.label : "",
  }));
  return {
    asOf: new Date().toISOString(),
    currency: "USD",
    summary: measures(total),
    rows: exportAll ? rows : rows.slice(f.offset, f.offset + f.limit),
    total: rows.length,
    nextOffset:
      !exportAll && f.offset + f.limit < rows.length
        ? f.offset + f.limit
        : null,
    items: exportAll
      ? items
      : items.slice(f.itemOffset, f.itemOffset + f.itemLimit),
    itemTotal: items.length,
    nextItemOffset:
      !exportAll && f.itemOffset + f.itemLimit < items.length
        ? f.itemOffset + f.itemLimit
        : null,
    suppliers: groups(bySupplier),
    baleTypes: groupedTypes,
  };
}
