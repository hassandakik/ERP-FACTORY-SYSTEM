// Extracted from ./GroundScanModel.ts: the ground-verification Excel export (system stock vs scanned bales).
import { XL } from "@shared/reportColors";
import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";
import { styleFactoryOperationalWorkbook } from "@shared/universal-excel/factoryOperationalStyle";
import type { useGroundScanState } from "./useGroundScanState";
import { fetchGroundScanComparison } from "./fetchGroundScanComparison";
import { createGroundScanWorkbookStyles } from "./createGroundScanWorkbookStyles";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

export async function exportGroundScanWorkbook({
  selectedLocationId,
  stockLocations,
}: {
  selectedLocationId: ReturnType<typeof useGroundScanState>["selectedLocationId"];
  stockLocations: ReturnType<typeof useGroundScanState>["stockLocations"];
}) {
  const XLSX = await import("@/lib/excelHelper");
  const groundScanComparison = await fetchGroundScanComparison(selectedLocationId);
  const {
    systemBales,
    scannedBales,
    missingBales,
    extraBales,
    summaryArticles,
    totalSystemWt,
    totalMissingWt,
    totalWeight,
  } = groundScanComparison;

  const workbookStyles = await createGroundScanWorkbookStyles(
    {
      systemBales,
      scannedBales,
      missingBales,
      extraBales,
      summaryArticles,
      totalSystemWt,
      totalWeight,
      totalMissingWt,
    },
    selectedLocationId,
    stockLocations
  );
  const {
    dateStr,
    wb,
    BLUE,
    GREEN,
    LGREEN,
    RED,
    LRED,
    AMBER,
    LAMBER,
    GRAY,
    BLACK,
    solidFill,
    styleHeader,
    styleDataRow,
    styleTotals,
  } = workbookStyles;

  // ══ Sheet 2 — Missing Bales ════════════════════════════════════════════
  const ws2 = wb.addWorksheet("Missing Bales");
  ws2.columns = [
    { key: "a", width: 20 },
    { key: "b", width: 18 },
    { key: "c", width: 36 },
    { key: "d", width: 15 },
    { key: "e", width: 16 },
    { key: "f", width: 22 },
  ];
  const m_titleRow = ws2.addRow([factoryProductionText("factory-production.missingBales")]);
  m_titleRow.height = 28;
  m_titleRow.getCell(1).font = { bold: true, size: 15, name: "Calibri", color: { argb: RED } };
  m_titleRow.getCell(1).alignment = { vertical: "middle" };
  ws2.mergeCells("A1:F1");

  const m_sub = ws2.addRow([
    factoryProductionText("factory-production.availableStockReferencesNot", { dateStr: String(dateStr) }),
  ]);
  m_sub.height = 16;
  m_sub.getCell(1).font = { size: 9, name: "Calibri", color: { argb: GRAY } };
  ws2.mergeCells("A2:F2");
  ws2.addRow([]);

  const m_hdrRow = ws2.addRow([
    factoryProductionText("factory-production.referenceNumber"),
    factoryProductionText("factory-production.articleCode"),
    factoryProductionText("factory-production.productName"),
    factoryProductionText("factory-production.weightKg2"),
    factoryProductionText("factory-production.dateProduced"),
    factoryProductionText("factory-production.worker"),
  ]);
  styleHeader(m_hdrRow, RED);
  m_hdrRow.getCell(4).alignment = { horizontal: "right", vertical: "middle" };

  if (missingBales.length === 0) {
    const emptyRow = ws2.addRow([factoryProductionText("factory-production.noMissingBalesAll")]);
    emptyRow.getCell(1).font = { italic: true, color: { argb: GREEN }, name: "Calibri", size: 10 };
    emptyRow.getCell(1).fill = solidFill(LGREEN);
    ws2.mergeCells(`A${emptyRow.number}:F${emptyRow.number}`);
  } else {
    missingBales.forEach((b, idx) => {
      const dr = ws2.addRow([
        b.referenceNumber,
        b.articleCode || "—",
        b.productName || "—",
        +parseFloat(b.weightKg || "0").toFixed(3),
        b.stockEntryDate || "—",
        b.workerName || "—",
      ]);
      styleDataRow(dr, idx % 2 === 0, { argb: idx % 2 === 0 ? LRED : XL.dangerSoft });
      dr.getCell(1).font = { name: "Courier New", size: 10, color: { argb: BLACK } };
      dr.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
      dr.getCell(4).numFmt = "#,##0.000";
    });
  }

  ws2.addRow([]);
  const m_totRow = ws2.addRow([
    factoryProductionText("factory-production.totalMissingBales", { count: String(missingBales.length) }),
    "",
    "",
    +totalMissingWt.toFixed(3),
    "",
    "",
  ]);
  styleTotals(m_totRow);
  m_totRow.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
  m_totRow.getCell(4).numFmt = "#,##0.000";
  ws2.mergeCells(`A${m_totRow.number}:C${m_totRow.number}`);
  ws2.views = [{ state: "frozen", xSplit: 0, ySplit: 4 }];

  // ══ Sheet 3 — Extra Bales (if any) ════════════════════════════════════
  if (extraBales.length > 0) {
    const ws3 = wb.addWorksheet("Extra Bales");
    ws3.columns = [
      { key: "a", width: 20 },
      { key: "b", width: 18 },
      { key: "c", width: 36 },
      { key: "d", width: 15 },
      { key: "e", width: 18 },
      { key: "f", width: 16 },
      { key: "g", width: 22 },
    ];
    const e_titleRow = ws3.addRow([factoryProductionText("factory-production.extraBales")]);
    e_titleRow.height = 28;
    e_titleRow.getCell(1).font = { bold: true, size: 15, name: "Calibri", color: { argb: AMBER } };
    ws3.mergeCells("A1:G1");

    const e_sub = ws3.addRow([
      factoryProductionText("factory-production.historicalScansNotCurrently", { dateStr: String(dateStr) }),
    ]);
    e_sub.height = 16;
    e_sub.getCell(1).font = { size: 9, name: "Calibri", color: { argb: GRAY } };
    ws3.mergeCells("A2:G2");
    ws3.addRow([]);

    const e_hdrRow = ws3.addRow([
      factoryProductionText("factory-production.refCode"),
      factoryProductionText("factory-production.articleCode"),
      factoryProductionText("factory-production.productName"),
      factoryProductionText("factory-production.weightKg2"),
      factoryProductionText("factory-production.status"),
      factoryProductionText("factory-production.dateProduced"),
      factoryProductionText("factory-production.worker"),
    ]);
    styleHeader(e_hdrRow, BLUE);
    e_hdrRow.getCell(4).alignment = { horizontal: "right", vertical: "middle" };

    extraBales.forEach((b, idx) => {
      const dr = ws3.addRow([
        b.refCode,
        b.articleCode || "—",
        b.productName || "—",
        +b.weightKg.toFixed(3),
        b.status,
        b.dateBaleProduced || "—",
        b.workerName || "—",
      ]);
      styleDataRow(dr, idx % 2 === 0, { argb: idx % 2 === 0 ? LAMBER : XL.warningSoft });
      dr.getCell(1).font = { name: "Courier New", size: 10, color: { argb: BLACK } };
      dr.getCell(4).alignment = { horizontal: "right", vertical: "middle" };
      dr.getCell(4).numFmt = "#,##0.000";
    });
    ws3.views = [{ state: "frozen", xSplit: 0, ySplit: 4 }];
  }

  styleFactoryOperationalWorkbook(wb, reportLayouts(extraBales.length > 0), await optionalSpecializedExcelAppearance());
  await XLSX.writeFile(wb, `ground-verification-${dateStr}.xlsx`);
}

function reportLayouts(hasExtraBales: boolean) {
  const baleSheet = (name: string) => ({ name, titleRow: 1, headerRow: 4, preserveHeaderFill: true });
  const layouts = [{ name: "Summary", titleRow: 1, headerRow: 7 }, baleSheet("Missing Bales")];
  return hasExtraBales ? [...layouts, baleSheet("Extra Bales")] : layouts;
}
