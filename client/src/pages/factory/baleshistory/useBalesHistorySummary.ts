// Extracted from ./useBalesHistoryModel.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { useMemo } from "react";
import type { BaleRow } from "./useBalesHistoryModelTypes";
import type { useBalesHistoryDataModel } from "./useBalesHistoryDataModel";

import { toIsoLocalDate } from "@/lib/format/dates";
interface BaleGroup {
  key: string;
  productName: string;
  articleCode: string;
  sellingPrice: string | null;
  totalQty: number;
  totalWeightKg: number;
  rows: BaleRow[];
}

type SummaryInputs = Pick<
  ReturnType<typeof useBalesHistoryDataModel>,
  "balesData" | "batchFilter" | "columnRules" | "dateFilter" | "searchTerm" | "setExpandedGroups" | "statusFilter"
>;

function entryDate(bale: BaleRow["bale"]) {
  // Backdated stock entries carry their own date. Pressing batches can have only a creation timestamp.
  return bale.stockEntryDate || (bale.createdAt ? toIsoLocalDate(new Date(bale.createdAt)) : null);
}

function visibleRows({
  balesData,
  batchFilter,
  statusFilter,
  searchTerm,
  dateFilter,
}: Omit<SummaryInputs, "setExpandedGroups" | "columnRules">) {
  return (balesData ?? []).filter(({ bale, product, mixBatch }) => {
    if (bale.status === "REMOVED" || bale.status === "DELETED") return false;
    if (batchFilter !== "all" && String(bale.mixBatchId) !== batchFilter) return false;
    if (statusFilter !== "all" && bale.status !== statusFilter) return false;
    if (dateFilter && entryDate(bale) !== dateFilter) return false;
    return (
      !searchTerm ||
      searchAny(
        searchTerm,
        bale.baleCode,
        bale.referenceNumber,
        bale.barcodeValue,
        bale.category,
        bale.productName,
        bale.articleCode,
        product?.name,
        product?.articleCode,
        mixBatch?.name
      )
    );
  });
}

function groupRows(rows: BaleRow[]) {
  const groups = new Map<string, BaleGroup>();
  let totalBales = 0;
  let totalWeight = 0;
  for (const row of rows) {
    const { bale, product } = row;
    const productName = product?.name || bale.productName || bale.category || "-";
    const articleCode = product?.articleCode || bale.category || "-";
    const key = `${productName}|||${articleCode}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        productName,
        articleCode,
        sellingPrice: product?.sellingPrice ?? null,
        totalQty: 0,
        totalWeightKg: 0,
        rows: [],
      };
      groups.set(key, group);
    }
    const quantity = bale.quantity || 1;
    const weight = parseFloat(bale.weightKg || "0");
    group.rows.push(row);
    group.totalQty += quantity;
    group.totalWeightKg += weight;
    totalBales += quantity;
    totalWeight += weight;
  }
  return { groupedFiltered: Array.from(groups.values()), totalBales, totalWeight };
}

function classification({ bale, product }: BaleRow) {
  for (const value of [bale.category, bale.productName, product?.name]) {
    if (typeof value !== "string") continue;
    const name = value.toLowerCase();
    if (name.includes("garbage")) return "garbage";
    if (name.includes("wiper")) return "wipers";
  }
  return "regular";
}

function dailyStock(rows: BaleRow[] | null, date: string) {
  const totals = { regular: { qty: 0, kg: 0 }, garbage: { qty: 0, kg: 0 }, wipers: { qty: 0, kg: 0 } };
  for (const row of rows ?? []) {
    if (row.bale.status !== "IN_STOCK" || entryDate(row.bale) !== date) continue;
    const bucket = totals[classification(row)];
    bucket.qty += row.bale.quantity || 1;
    bucket.kg += parseFloat(row.bale.weightKg || "0");
  }
  return totals;
}

export function useBalesHistorySummary({
  balesData,
  batchFilter,
  columnRules,
  dateFilter,
  searchTerm,
  setExpandedGroups,
  statusFilter,
}: SummaryInputs) {
  // Searching spans all dates; the selected date still controls the daily stock cards.
  const search = searchTerm.trim();
  const listDate = search ? "" : dateFilter;
  const filtered = useMemo(
    () => visibleRows({ balesData, batchFilter, dateFilter: listDate, searchTerm: search, statusFilter }),
    [balesData, batchFilter, listDate, search, statusFilter]
  );
  const groups = useMemo(() => groupRows(filtered), [filtered]);
  // Column rules narrow the table only; the Bales/Total weight and daily cards keep the unfiltered page.
  const overviewData = columnRules.overviewItems;
  const overviewTotals = useMemo(() => {
    if (!overviewData) return groups;
    const rows = visibleRows({
      balesData: overviewData,
      batchFilter,
      dateFilter: listDate,
      searchTerm: search,
      statusFilter,
    });
    return groupRows(rows);
  }, [overviewData, groups, batchFilter, listDate, search, statusFilter]);
  const todayStr = toIsoLocalDate(new Date());
  const summaryDate = dateFilter || todayStr;
  const overviewRows = overviewData ?? balesData;
  const { regular, garbage, wipers } = useMemo(
    () => dailyStock(overviewRows, summaryDate),
    [overviewRows, summaryDate]
  );

  function toggleGroup(key: string) {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return {
    filtered,
    groupedFiltered: groups.groupedFiltered,
    totalBales: overviewTotals.totalBales,
    totalWeight: overviewTotals.totalWeight,
    garbageKg: garbage.kg,
    garbageQty: garbage.qty,
    regularKg: regular.kg,
    regularQty: regular.qty,
    summaryDate,
    todayStr,
    toggleGroup,
    wipersKg: wipers.kg,
    wipersQty: wipers.qty,
  };
}
