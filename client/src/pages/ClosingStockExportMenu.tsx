import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { stockSummaryCatalog } from "@/i18n/catalog/stock-summary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import type { StockGroupSummary } from "./ClosingStockGroupRows";

export interface ClosingStockData {
  stockGroups: StockGroupSummary[];
  grandTotal: {
    quantity: number;
    rate: number;
    value: number;
  };
}

const positiveOrBlank = (value: number) => (value > 0 ? value : null);

export function ClosingStockExportMenu({
  data,
  period,
}: {
  data: ClosingStockData | undefined;
  period: { from: string; to: string };
}) {
  const { t } = useModuleTranslation(stockSummaryCatalog);
  const total = data?.grandTotal;
  return (
    <RowsExportMenu
      size="default"
      title={t("stock.closing.closingStockSummary")}
      rows={data?.stockGroups ?? []}
      columns={[
        { header: t("stock-summary.particulars"), value: (group) => group.name },
        { header: t("stock-summary.quantityBl"), value: (group) => group.closing.quantity || null, type: "number" },
        { header: t("stock-summary.rate"), value: (group) => positiveOrBlank(group.closing.rate), type: "number" },
        { header: t("stock-summary.value"), value: (group) => positiveOrBlank(group.closing.value), type: "number" },
      ]}
      footer={total ? ["Grand Total", total.quantity, total.rate, total.value] : undefined}
      resource="erp.inventory"
      period={period}
    />
  );
}
