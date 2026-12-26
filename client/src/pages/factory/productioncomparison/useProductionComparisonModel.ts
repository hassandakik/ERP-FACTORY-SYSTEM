import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { searchAny } from "@shared/searchNormalization";
import { useMemo } from "react";
import type { MergedRow, SupplierDayRow } from "./types";
import { mergeProductionPeriods, escapeSupplierCsvCell } from "./utils";
import { useProductionComparisonFilters } from "./useProductionComparisonFilters";
import { useProductionComparisonWorkerSummary } from "./useProductionComparisonWorkerSummary";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

export function useProductionComparisonModel() {
  const productionComparisonFilters = useProductionComparisonFilters();
  const {
    preset,
    setPreset,
    customA,
    setCustomA,
    customB,
    setCustomB,
    filterCategories,
    setFilterCategories,
    filterGrades,
    setFilterGrades,
    filterProduct,
    setFilterProduct,
    filterWorkers,
    setFilterWorkers,
    filterSuppliers,
    setFilterSuppliers,
    isPhoneLayout,
    phoneTableView,
    setPhoneTableView,
    comparisonCards,
    workerOptions,
    arabicNameByArticle,
    rangeA,
    rangeB,
    labelA,
    labelB,
    qA,
    qB,
  } = productionComparisonFilters;

  const productionComparisonWorkerSummary = useProductionComparisonWorkerSummary({ qA, qB });
  const { isLoading, fetchError, costsHidden, categories, grades, workerSummaryByArticle } =
    productionComparisonWorkerSummary;

  const mergedAll = useMemo<MergedRow[]>(
    () => mergeProductionPeriods(qA.data?.production.byProduct ?? [], qB.data?.production.byProduct ?? []),
    [qA.data, qB.data]
  );

  const filtered = useMemo(
    () =>
      mergedAll
        .filter((r) => filterCategories.length === 0 || filterCategories.includes(r.categoryName))
        .filter((r) => filterGrades.length === 0 || filterGrades.includes(r.grade))
        .filter((r) => {
          if (!filterProduct) return true;
          const arabicName = arabicNameByArticle.get(r.articleCode.trim().toUpperCase()) ?? "";
          return searchAny(filterProduct, r.articleCode, r.productName, arabicName);
        })
        .sort((a, b) => (a.productName || a.articleCode).localeCompare(b.productName || b.articleCode)),
    [mergedAll, filterCategories, filterGrades, filterProduct, arabicNameByArticle]
  );

  const totalABales = filtered.reduce((s, r) => s + r.aQty, 0);
  const totalBBales = filtered.reduce((s, r) => s + r.bQty, 0);
  const totalAKg = filtered.reduce((s, r) => s + r.aKg, 0);
  const totalBKg = filtered.reduce((s, r) => s + r.bKg, 0);
  const baleDiff = totalABales - totalBBales;
  const kgDiff = totalAKg - totalBKg;

  // ── Batch KPI (follows the same category/grade/product/worker filters as production) ──
  const linkedBatchMapA = useMemo(
    () => new Map((qA.data?.production.linkedBatches ?? []).map((batch) => [batch.id, batch.totalWeightKg] as const)),
    [qA.data]
  );
  const linkedBatchMapB = useMemo(
    () => new Map((qB.data?.production.linkedBatches ?? []).map((batch) => [batch.id, batch.totalWeightKg] as const)),
    [qB.data]
  );

  const filteredBatchIdsA = useMemo(() => {
    const ids = new Set<number>();
    for (const row of filtered) {
      for (const id of row.aMixBatchIds) {
        if (linkedBatchMapA.has(id)) ids.add(id);
      }
    }
    return ids;
  }, [filtered, linkedBatchMapA]);

  const filteredBatchIdsB = useMemo(() => {
    const ids = new Set<number>();
    for (const row of filtered) {
      for (const id of row.bMixBatchIds) {
        if (linkedBatchMapB.has(id)) ids.add(id);
      }
    }
    return ids;
  }, [filtered, linkedBatchMapB]);

  const totalABatches = filteredBatchIdsA.size;
  const totalBBatches = filteredBatchIdsB.size;
  const totalABatchAmount = [...filteredBatchIdsA].reduce((sum, id) => sum + (linkedBatchMapA.get(id) ?? 0), 0);
  const totalBBatchAmount = [...filteredBatchIdsB].reduce((sum, id) => sum + (linkedBatchMapB.get(id) ?? 0), 0);

  // ── Profit ──
  const profitA = costsHidden ? null : (qA.data?.summary?.statusValue ?? null);
  const profitB = costsHidden ? null : (qB.data?.summary?.statusValue ?? null);
  const profitDiff = profitA != null && profitB != null ? profitA - profitB : null;

  // ── Supplier mix breakdown ──
  const allSuppliers = useMemo(() => {
    const s = new Set<string>();
    for (const r of [...(qA.data?.supplierMixBreakdown ?? []), ...(qB.data?.supplierMixBreakdown ?? [])]) {
      if (r.supplierName) s.add(r.supplierName);
    }
    return [...s].sort();
  }, [qA.data, qB.data]);

  const supplierBreakdownA = useMemo(() => {
    const rows = (qA.data?.supplierMixBreakdown ?? []).filter(
      (r) => filterSuppliers.length === 0 || filterSuppliers.includes(r.supplierName)
    );
    return rows;
  }, [qA.data, filterSuppliers]);

  const supplierBreakdownB = useMemo(() => {
    const rows = (qB.data?.supplierMixBreakdown ?? []).filter(
      (r) => filterSuppliers.length === 0 || filterSuppliers.includes(r.supplierName)
    );
    return rows;
  }, [qB.data, filterSuppliers]);

  // Merged supplier summary: per-supplier totals for A and B
  const supplierSummary = useMemo(() => {
    const map = new Map<string, { supplier: string; aKg: number; aCost: number; bKg: number; bCost: number }>();
    const add = (rows: SupplierDayRow[], period: "a" | "b") => {
      for (const r of rows) {
        const ex = map.get(r.supplierName);
        if (ex) {
          if (period === "a") {
            ex.aKg += r.totalKg;
            ex.aCost += r.totalCost ?? 0;
          } else {
            ex.bKg += r.totalKg;
            ex.bCost += r.totalCost ?? 0;
          }
        } else {
          map.set(
            r.supplierName,
            period === "a"
              ? { supplier: r.supplierName, aKg: r.totalKg, aCost: r.totalCost ?? 0, bKg: 0, bCost: 0 }
              : { supplier: r.supplierName, aKg: 0, aCost: 0, bKg: r.totalKg, bCost: r.totalCost ?? 0 }
          );
        }
      }
    };
    add(supplierBreakdownA, "a");
    add(supplierBreakdownB, "b");
    return [...map.values()].sort((a, b) => a.supplier.localeCompare(b.supplier));
  }, [supplierBreakdownA, supplierBreakdownB]);

  // Per-day breakdown (combined A+B rows, labelled by period)
  const dailyBreakdown = useMemo(() => {
    const rows: Array<SupplierDayRow & { period: string }> = [
      ...supplierBreakdownA.map((r) => ({ ...r, period: labelA })),
      ...supplierBreakdownB.map((r) => ({ ...r, period: labelB })),
    ];
    return rows.sort((a, b) =>
      a.date !== b.date
        ? a.date.localeCompare(b.date)
        : a.period !== b.period
          ? a.period.localeCompare(b.period)
          : a.supplierName.localeCompare(b.supplierName)
    );
  }, [supplierBreakdownA, supplierBreakdownB, labelA, labelB]);

  const totalSupAKg = supplierBreakdownA.reduce((s, r) => s + r.totalKg, 0);
  const totalSupACost = supplierBreakdownA.reduce((s, r) => s + (r.totalCost ?? 0), 0);
  const totalSupBKg = supplierBreakdownB.reduce((s, r) => s + r.totalKg, 0);
  const totalSupBCost = supplierBreakdownB.reduce((s, r) => s + (r.totalCost ?? 0), 0);
  const totalSupKgDiff = totalSupAKg - totalSupBKg;
  const totalSupCostDiff = totalSupACost - totalSupBCost;

  const hasSupplierFilter = filterSuppliers.length > 0;

  /** CSV respects the selected supplier filter and cost-field permissions. */
  function exportSupplierCsv() {
    const header = supplierCsvHeader(labelA, labelB, costsHidden);
    const rows = supplierSummary.map((row) => {
      const values = [
        row.supplier,
        String(row.aKg),
        String(row.bKg),
        String(row.aKg - row.bKg),
        row.bKg > 0 ? String(((row.aKg - row.bKg) / row.bKg) * 100) : "",
      ];
      if (!costsHidden) {
        values.push(
          String(row.aCost),
          row.aKg > 0 ? String(row.aCost / row.aKg) : "",
          String(row.bCost),
          row.bKg > 0 ? String(row.bCost / row.bKg) : "",
          String(row.aCost - row.bCost)
        );
      }
      return values;
    });
    const csv = [header, ...rows].map((row) => row.map(escapeSupplierCsvCell).join(",")).join("\r\n");
    downloadBlob(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
      exportFileName("production supplier comparison", "csv")
    );
  }

  return {
    preset,
    setPreset,
    customA,
    setCustomA,
    customB,
    setCustomB,
    filterCategories,
    setFilterCategories,
    filterGrades,
    setFilterGrades,
    filterProduct,
    setFilterProduct,
    filterWorkers,
    setFilterWorkers,
    filterSuppliers,
    setFilterSuppliers,
    isPhoneLayout,
    phoneTableView,
    setPhoneTableView,
    comparisonCards,
    workerOptions,
    arabicNameByArticle,
    rangeA,
    rangeB,
    labelA,
    labelB,
    isLoading,
    fetchError,
    costsHidden,
    categories,
    grades,
    workerSummaryByArticle,
    mergedAll,
    filtered,
    totalABales,
    totalBBales,
    totalAKg,
    totalBKg,
    baleDiff,
    kgDiff,
    totalABatches,
    totalBBatches,
    totalABatchAmount,
    totalBBatchAmount,
    profitA,
    profitB,
    profitDiff,
    allSuppliers,
    supplierBreakdownA,
    supplierBreakdownB,
    supplierSummary,
    dailyBreakdown,
    totalSupAKg,
    totalSupACost,
    totalSupBKg,
    totalSupBCost,
    totalSupKgDiff,
    totalSupCostDiff,
    hasSupplierFilter,
    exportSupplierCsv,
  };
}

export type ProductionComparisonModel = ReturnType<typeof useProductionComparisonModel>;

function supplierCsvHeader(labelA: string, labelB: string, costsHidden: boolean) {
  const header = [
    factoryProductionText("factory-production.supplier"),
    factoryProductionText("factory-production.kg22", { labelA }),
    factoryProductionText("factory-production.kg23", { labelB }),
    factoryProductionText("factory-production.kgDifference2"),
    factoryProductionText("factory-production.kgChange"),
  ];
  if (!costsHidden)
    header.push(
      factoryProductionText("factory-production.costUsd", { labelA }),
      factoryProductionText("factory-production.rateKg3", { labelA }),
      factoryProductionText("factory-production.costUsd2", { labelB }),
      factoryProductionText("factory-production.rateKg4", { labelB }),
      factoryProductionText("factory-production.costDifferenceUsd")
    );
  return header;
}
