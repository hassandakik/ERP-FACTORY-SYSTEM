import { projectUsdMoneyColumns, type UsdReportProjection } from "@/lib/usdReportProjection";
import type { RowsExportColumn } from "@/components/export/RowsExportMenu";
import type { ProductionValuationMode, ReportData } from "../types";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

type ExportProduct = ReportData["production"]["byProduct"][number];
type ExportBatch = ReportData["rawMaterial"]["batches"][number];

/** Export: the product rows of "Production by Category" and the Mix Batches table, as shown. */
export function productionOverviewExport(
  data: ReportData | undefined,
  costsHidden: boolean,
  valuationMode: ProductionValuationMode,
  projection?: UsdReportProjection
) {
  const products: ExportProduct[] = [
    ...(data?.production.byProduct ?? []),
    ...(data?.wipersGarbage.products ?? []).map((product) => ({ ...product, categoryName: "Wipers & Garbage" })),
  ];
  const productColumns: RowsExportColumn<ExportProduct>[] = [
    { header: factoryProductionText("factory-production.category"), value: (p) => p.categoryName },
    { header: factoryProductionText("factory-production.articleCode"), value: (p) => p.articleCode },
    { header: factoryProductionText("factory-production.product"), value: (p) => p.productName },
    { header: factoryProductionText("factory-production.qty"), value: (p) => p.qty, type: "number" },
    { header: factoryProductionText("factory-production.weightKg2"), value: (p) => p.totalWeightKg, type: "number" },
    ...(costsHidden
      ? []
      : [
          {
            header:
              valuationMode === "selling"
                ? factoryProductionText("factory-production.sellingBale")
                : factoryProductionText("factory-production.costBale"),
            value: (p: ExportProduct) => p.pricePerBale,
            type: "unit-price" as const,
            numberFormatOptions: { currencyCode: "USD" },
          },
          {
            header: factoryProductionText("factory-production.value"),
            value: (p: ExportProduct) => p.totalValue,
            type: "money" as const,
            numberFormatOptions: { currencyCode: "USD" },
          },
        ]),
  ];
  const batchColumns: RowsExportColumn<ExportBatch>[] = [
    { header: factoryProductionText("factory-production.batchCode"), value: (b) => b.batchCode },
    { header: factoryProductionText("factory-production.name"), value: (b) => b.name || "—" },
    {
      header: factoryProductionText("factory-production.date"),
      value: (b) => b.batchDate || b.createdAt?.slice(0, 10) || "—",
    },
    {
      header: factoryProductionText("factory-production.weightKg2"),
      value: (b) => parseFloat(b.totalWeightKg),
      type: "number",
    },
    ...(costsHidden
      ? []
      : [
          {
            header: factoryProductionText("factory-production.costKg"),
            value: (b: ExportBatch) => Number(b.costPerKg || 0).toFixed(4),
            type: "unit-price" as const,
            numberFormatOptions: { currencyCode: "USD", minimumFractionDigits: 4, maximumFractionDigits: 4 },
          },
          {
            header: factoryProductionText("factory-production.totalCost"),
            value: (b: ExportBatch) => parseFloat(b.totalCost),
            type: "money" as const,
            numberFormatOptions: { currencyCode: "USD" },
          },
        ]),
  ];
  return {
    products,
    productColumns: projection ? projectUsdMoneyColumns(productColumns, projection) : productColumns,
    batches: data?.rawMaterial.batches ?? [],
    batchColumns: projection ? projectUsdMoneyColumns(batchColumns, projection) : batchColumns,
  };
}
