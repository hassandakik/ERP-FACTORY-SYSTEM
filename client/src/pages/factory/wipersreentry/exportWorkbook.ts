import { exportOperationalWorkbook } from "@/lib/operationalExcelExport";
import type { CreatedBale } from "./types";
import { factoryRawText } from "@/i18n/catalog/factory-raw";

/** Export actual created bales, not a stock-import template. */
export async function exportCreatedBalesWorkbook(createdBales: CreatedBale[], entryDate: string): Promise<void> {
  const rows = createdBales.map((b) => ({
    Reference: b.referenceNumber,
    Product: b.productName || "",
    "Article Code": b.articleCode || "",
    "Weight (kg)": b.weightKg,
    "Entry Date": b.stockEntryDate || entryDate,
  }));
  await exportOperationalWorkbook({
    title: factoryRawText("factory-raw.factoryWipersReEntry"),
    fileName: "wipers-re-entry-" + entryDate + ".xlsx",
    filters: [{ label: factoryRawText("factory-raw.entryDate2"), value: entryDate }],
    sheets: [
      {
        name: "WipersReEntry",
        columns: [
          { key: "Reference", header: factoryRawText("factory-raw.reference"), width: 22 },
          { key: "Product", header: factoryRawText("factory-raw.product"), width: 34 },
          { key: "Article Code", header: factoryRawText("factory-raw.articleCode"), width: 20 },
          {
            key: "Weight (kg)",
            header: factoryRawText("factory-raw.weightKg"),
            type: "decimal",
            width: 17,
            numFmt: "#,##0.000",
          },
          { key: "Entry Date", header: factoryRawText("factory-raw.entryDate"), width: 17 },
        ],
        rows,
      },
    ],
  });
}
