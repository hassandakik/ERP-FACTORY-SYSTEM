import type { RowsExportColumn } from "@/components/export/RowsExportMenu";

import { getBaleHistoryStatusLabel } from "./BaleHistoryStatusBadge";
import type { BaleItem } from "./types";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

/**
 * Columns of the bale detail tables (one month or all months), as shown:
 * selling columns follow the same permission keys the table uses.
 */
export function baleHistoryExportColumns(options: {
  hiddenCost: readonly string[];
  sellingPricePerBale: number;
  formatDateTime: (date: string) => string;
}): RowsExportColumn<BaleItem>[] {
  const { hiddenCost, sellingPricePerBale, formatDateTime } = options;
  const showTotals = !hiddenCost.includes("bale_history_total_cost");
  return [
    { header: factoryProductionText("factory-production.baleCode2"), value: (bale) => bale.baleCode },
    { header: factoryProductionText("factory-production.reference"), value: (bale) => bale.referenceNumber },
    {
      header: factoryProductionText("factory-production.weightKg"),
      value: (bale) => Number(bale.weightKg),
      type: "number",
    },
    ...(showTotals
      ? [
          {
            header: factoryProductionText("factory-production.sellPrice"),
            value: () => (sellingPricePerBale > 0 ? sellingPricePerBale : "—"),
          },
        ]
      : []),
    { header: factoryProductionText("factory-production.status"), value: (bale) => getBaleHistoryStatusLabel(bale) },
    { header: factoryProductionText("factory-production.dateTime"), value: (bale) => formatDateTime(bale.createdAt) },
  ];
}
