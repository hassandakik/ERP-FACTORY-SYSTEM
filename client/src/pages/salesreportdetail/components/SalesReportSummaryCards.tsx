import { usePartnerName } from "@/hooks/usePartnerName";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/format";
import { profitColor } from "../utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

interface SalesReportSummaryCardsProps {
  totalQty: number;
  totalSales: number;
  totalCost: number;
  costProfit: number;
  totalConfiguredCost: number;
  configuredProfit: number;
  formatAmount: (value: number) => string;
}

export function SalesReportSummaryCards(props: SalesReportSummaryCardsProps) {
  const { t } = useModuleTranslation(salesReportCatalog);
  const partner = usePartnerName();
  const { totalQty, totalSales, totalCost, costProfit, totalConfiguredCost, configuredProfit, formatAmount } = props;
  return (
    <>
      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{t("sales-report.totalQty")}</CardDescription>
            <CardTitle className="text-lg">{formatNumber(totalQty)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{t("sales-report.totalSales")}</CardDescription>
            <CardTitle className="text-lg">{formatAmount(totalSales)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{t("sales-report.costTotal")}</CardDescription>
            <CardTitle className="text-lg">{formatAmount(totalCost)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{t("sales-report.costProfit")}</CardDescription>
            <CardTitle className={`text-lg ${profitColor(costProfit)}`}>{formatAmount(Math.abs(costProfit))}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{t("sales-report.hassanSTotal", partner)}</CardDescription>
            <CardTitle className="text-lg">{formatAmount(totalConfiguredCost)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">{t("sales-report.hassanSProfit", partner)}</CardDescription>
            <CardTitle className={`text-lg ${profitColor(configuredProfit)}`}>
              {formatAmount(Math.abs(configuredProfit))}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>
    </>
  );
}
