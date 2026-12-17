import type {
  SackProfitReport,
  SackProfitRow,
  SackProfitMetrics,
  SackProfitItem,
} from "@shared/retailSackProfitability";
import { type ProfitPiece, moneyCents } from "./sackProfitabilityPieces";
import type { ProfitFilters } from "./sackProfitabilityFilters";
import {
  accountingEvidence,
  assertPhysicalEvidence,
  pendingSource,
  type Snapshot,
  type Source,
  type Item,
  type ReceiptIndex,
} from "./sackProfitabilityEvidence";
import { MoneyDecimal } from "../../../lib/money";
import { counts, type Measures, add, measures, type Group, group, groups } from "./sackProfitabilityMeasures";
import { defined } from "@shared/defined";
const normalize = (s: string) => s.trim().toLowerCase();
type ItemGroup = {
  info: Omit<SackProfitItem, keyof SackProfitMetrics>;
  m: Measures;
};
type ItemGroups = Map<number, Map<string, ItemGroup>>;
function searchMatches(values: (string | null | undefined)[], search?: string) {
  if (!search) return true;
  const word = normalize(search);
  return values.some((value) => value && normalize(value).includes(word));
}
function inRange<T extends string | number>(value: T, minimum?: T, maximum?: T) {
  return (minimum === undefined || value >= minimum) && (maximum === undefined || value <= maximum);
}
function matchesItem(p: ProfitPiece, si: Item, h: Source, f: ProfitFilters) {
  if (f.locationId && p.locationId !== f.locationId) return false;
  if (f.category && normalize(si.category) !== normalize(f.category)) return false;
  if (!inRange(si.sellingPrice, f.minPrice, f.maxPrice)) return false;
  if ((f.offloadFrom || f.offloadTo) && (!p.offloadDate || !inRange(p.offloadDate, f.offloadFrom, f.offloadTo)))
    return false;
  return searchMatches([si.name, si.sku, p.barcode, h.articleCode, h.sackReference, h.sackCode], f.search);
}
function stockMeasures(h: Source, p: ProfitPiece) {
  const isSold = p.status === "sold",
    isLost = p.status === "discarded";
  const live = h.status !== "reversed" && !isSold && !isLost;
  return {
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
  };
}

function addItem(itemGroups: ItemGroups, names: Snapshot["names"], si: Item, h: Source, p: ProfitPiece) {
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
      locationName: names.get(p.locationId) ?? "Location #" + p.locationId,
      sellingPrice: new MoneyDecimal(si.sellingPrice).toFixed(2),
    },
    m: counts(),
  };
  add(g.m, stockMeasures(h, p));
  byItem.set(itemKey, g);
}

function groupItems(data: ReceiptIndex, names: Snapshot["names"], f: ProfitFilters) {
  const { index, itemsByRow, lookup } = data;
  const itemGroups: ItemGroups = new Map();
  for (const [key, pieces] of index) {
    const si = defined(itemsByRow.get(key), `source item ${key}`),
      h = defined(lookup.get(pieces[0].sackId), `sack source ${pieces[0].sackId}`);
    for (const p of pieces) {
      assertPhysicalEvidence(p);
      if (matchesItem(p, si, h, f)) addItem(itemGroups, names, si, h, p);
    }
  }
  return itemGroups;
}

function requiresItemEvidence(f: ProfitFilters) {
  return Boolean(
    f.category ||
    f.offloadFrom ||
    f.offloadTo ||
    f.minPrice !== undefined ||
    f.maxPrice !== undefined ||
    (f.minQuantity ?? 0) > 0
  );
}
function pendingMeasures(h: Source, f: ProfitFilters) {
  if (requiresItemEvidence(f)) return;
  if (f.locationId && h.locationId !== f.locationId) return;
  if (!searchMatches([h.sackReference, h.sackCode, h.articleCode], f.search)) return;
  const m = counts();
  m.cost = moneyCents(h.baseTotal);
  m.stock = h.status === "reversed" ? 0n : m.cost;
  return m;
}

function submittedMeasures(
  byItem: Map<string, ItemGroup> | undefined,
  f: ProfitFilters,
  drilldown: SackProfitItem[] | undefined
) {
  const m = counts();
  let any = false;
  for (const { info, m: item } of byItem?.values() ?? []) {
    if (!inRange(item.remaining, f.minQuantity, f.maxQuantity)) continue;
    any = true;
    add(m, item);
    if (drilldown) drilldown.push({ ...info, ...measures(item) });
  }
  return any ? m : undefined;
}
function receiptRow(h: Source, m: Measures): SackProfitRow {
  const baleType = h.baleType?.trim() || null;
  return {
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
  };
}

function reportPage<T>(values: T[], offset: number, limit: number, exportAll: boolean) {
  const end = offset + limit;
  return {
    rows: exportAll ? values : values.slice(offset, end),
    nextOffset: !exportAll && end < values.length ? end : null,
  };
}
export function projectSackProfitability(snapshot: Snapshot, f: ProfitFilters, exportAll: boolean): SackProfitReport {
  const data = accountingEvidence(snapshot);
  const itemGroups = groupItems(data, snapshot.names, f);
  const rows: SackProfitRow[] = [],
    items: SackProfitItem[] = [],
    total = counts();
  const bySupplier = new Map<string, Group>(),
    byType = new Map<string, Group>();
  const wantItems = exportAll || f.sackId !== undefined || f.sackIds?.length === 1;
  const drilldown = wantItems ? items : undefined;
  for (const h of data.headers) {
    const m = pendingSource(h) ? pendingMeasures(h, f) : submittedMeasures(itemGroups.get(h.sackId), f, drilldown);
    if (!m) continue;
    const row = receiptRow(h, m);
    rows.push(row);
    const { baleType } = row;
    group(bySupplier, String(h.supplierId), h.supplierName, m);
    group(byType, baleType ? normalize(baleType) : "", baleType ?? "Unspecified", m);
    add(total, m);
  }
  const sacks = reportPage(rows, f.offset, f.limit, exportAll);
  const itemPage = reportPage(items, f.itemOffset, f.itemLimit, exportAll);
  const groupedTypes = groups(byType).map((g) => ({
    ...g,
    key: g.key ? g.label : "",
  }));
  return {
    asOf: new Date().toISOString(),
    currency: "USD",
    summary: measures(total),
    rows: sacks.rows,
    total: rows.length,
    nextOffset: sacks.nextOffset,
    items: itemPage.rows,
    itemTotal: items.length,
    nextItemOffset: itemPage.nextOffset,
    suppliers: groups(bySupplier),
    baleTypes: groupedTypes,
  };
}
