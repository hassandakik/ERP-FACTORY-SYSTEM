// Extracted from ./reportsLegacy.ts
import { exportFileName } from "@/lib/exportFile";
import type { GroupRow } from "./types";
import { buildWorkerMatrix } from "./utils";

export interface StockEntryHistoryReportsInput {
  filteredGroups: GroupRow[];
  fetchGroupsWithBales: () => Promise<GroupRow[]>;
  fromDate: string;
  toDate: string;
}

export function createStockEntryHistoryExcelExport(
  filteredGroups: StockEntryHistoryReportsInput["filteredGroups"],
  fetchGroupsWithBales: StockEntryHistoryReportsInput["fetchGroupsWithBales"],
  fromDate: StockEntryHistoryReportsInput["fromDate"],
  toDate: StockEntryHistoryReportsInput["toDate"]
) {
  async function exportExcel() {
    const XLSX = await import("@/lib/excelHelper");
    const wb = XLSX.utils.book_new();

    const summaryRows = filteredGroups.map((g) => ({
      "Stock Entry Date": g.stockEntryDate,
      Location: g.locationName,
      Worker: g.workerName || "Unassigned",
      Product: g.productName || "—",
      "Article Code": g.articleCode || "—",
      "Bale Count": g.baleCount,
      "Total Weight (kg)": parseFloat(g.totalWeight || "0"),
      "Avg Weight (kg)": parseFloat(g.avgWeight || "0"),
      "First Bale Time": g.firstFinalizedAt ? new Date(g.firstFinalizedAt).toLocaleString() : "—",
      "Last Bale Time": g.lastFinalizedAt ? new Date(g.lastFinalizedAt).toLocaleString() : "—",
    }));
    const ws1 = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, ws1, "Summary");

    // In lite mode, we need to fetch full bale data for the detail and matrix sheets.
    const groupsWithBales = await fetchGroupsWithBales();

    const detailRows = groupsWithBales.flatMap((g) =>
      g.bales.map((b) => ({
        "Stock Entry Date": b.stockEntryDate,
        Location: b.locationName,
        Worker: b.workerName || "Unassigned",
        Product: b.productName || "—",
        "Article Code": b.articleCode || "—",
        "Reference Number": b.referenceNumber,
        "Weight (kg)": parseFloat(b.weightKg || "0"),
        Status: b.status,
        "Finalized At": b.finalizedAt ? new Date(b.finalizedAt).toLocaleString() : "—",
      }))
    );
    const ws2 = XLSX.utils.json_to_sheet(detailRows);
    XLSX.utils.book_append_sheet(wb, ws2, "Bale Details");

    const matrix = buildWorkerMatrix(groupsWithBales);
    const ws3 = XLSX.utils.aoa_to_sheet([]);

    XLSX.utils.sheet_add_aoa(ws3, [["Stock Entry History — Worker Matrix"]], { origin: "A1" });
    XLSX.utils.sheet_add_aoa(ws3, [[`Period: ${fromDate}  →  ${toDate}`]], { origin: "A2" });

    const matrixHeader = ["Bale / Product", ...matrix.workers, "Total"];
    XLSX.utils.sheet_add_aoa(ws3, [matrixHeader], { origin: "A4" });

    const matrixData = matrix.rows.map((row) => [
      row.productLabel,
      ...matrix.workers.map((w) => row.counts[w] || 0),
      row.total,
    ]);
    if (matrixData.length > 0) {
      XLSX.utils.sheet_add_aoa(ws3, matrixData, { origin: "A5" });
    }

    const totalsRow = ["TOTAL", ...matrix.workers.map((w) => matrix.workerTotals[w] || 0), matrix.grandTotal];
    XLSX.utils.sheet_add_aoa(ws3, [totalsRow], { origin: { r: 4 + matrix.rows.length, c: 0 } });

    const colWidths = [{ wch: 36 }, ...matrix.workers.map(() => ({ wch: 14 })), { wch: 10 }];
    ws3["!cols"] = colWidths;
    ws3["!freeze"] = { xSplit: 0, ySplit: 4 };

    XLSX.utils.book_append_sheet(wb, ws3, "Worker Matrix");

    await XLSX.writeFile(wb, exportFileName("stock entry history", "xlsx", { from: fromDate, to: toDate }));
  }
  return { exportExcel };
}
