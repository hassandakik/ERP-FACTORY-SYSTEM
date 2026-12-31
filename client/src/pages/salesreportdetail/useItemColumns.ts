import { usePartnerName } from "@/hooks/usePartnerName";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

/** The columns the viewer can show or hide, with the company's partner name in their labels. */
export function useItemColumns() {
  const { t } = useModuleTranslation(salesReportCatalog);
  const partner = usePartnerName();
  return [
    { id: "qty" as const, label: t("sales-report.qty") },
    { id: "costPrice" as const, label: t("sales-report.costPrice") },
    { id: "pricePerBale" as const, label: t("sales-report.priceBale") },
    { id: "costProfitBale" as const, label: t("sales-report.costProfitBale") },
    { id: "hassanPrice" as const, label: t("sales-report.hassanSPrice", partner) },
    { id: "hassanProfitBale" as const, label: t("sales-report.hassanSProfitBale", partner) },
    { id: "hassanProfitTotal" as const, label: t("sales-report.hassanSProfit", partner) },
    { id: "costProfitTotal" as const, label: t("sales-report.costProfit") },
  ];
}
