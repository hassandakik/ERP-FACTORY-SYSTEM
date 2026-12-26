import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardContent } from "@/components/ui/card";
import { dollars, SummaryRow, SummarySection } from "./SupplierProfitReconciliationParts";
import type { useSupplierProfitReconciliationState } from "./useSupplierProfitReconciliationState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierProfitReviewCatalog, supplierProfitReviewText } from "@/i18n/catalog/supplier-profit-review";

type ReviewState = ReturnType<typeof useSupplierProfitReconciliationState>;

/** What was sold and what is still in stock. */
function StockAndSalesAmounts({ activeTotals }: { activeTotals: NonNullable<ReviewState["totals"]> }) {
  const { t } = useModuleTranslation(supplierProfitReviewCatalog);
  return (
    <SummarySection title={t("supplier-profit-review.stockSales")}>
      <SummaryRow label={t("supplier-profit-review.soldBales")} value={dollars(activeTotals.salesRevenue)} />
      <SummaryRow label={t("supplier-profit-review.stockInHandIncluding")} value={dollars(activeTotals.currentStock)} />
      <SummaryRow
        label={t("supplier-profit-review.totalStockSales")}
        value={dollars(activeTotals.salesRevenue + activeTotals.currentStock)}
        emphasis
      />
    </SummarySection>
  );
}

/** Cost of the containers received and on the way. */
function ContainerAmounts({
  activeTotals,
  isAllTime,
}: {
  activeTotals: NonNullable<ReviewState["totals"]>;
  isAllTime: boolean;
}) {
  const { t } = useModuleTranslation(supplierProfitReviewCatalog);
  return (
    <SummarySection title={t("supplier-profit-review.containers")}>
      <SummaryRow
        label={t("supplier-profit-review.offloadingCostOf", { count: activeTotals.offloadedContainers })}
        value={dollars(activeTotals.offloadingCharges)}
      />
      <SummaryRow
        label={t("supplier-profit-review.offloadedBase", { count: activeTotals.offloadedContainers })}
        value={dollars(activeTotals.offloadedBase)}
      />
      <SummaryRow
        label={t("supplier-profit-review.otwBase", { count: activeTotals.otwContainers })}
        value={dollars(activeTotals.otwBase)}
      />
      {isAllTime && (
        <SummaryRow
          label={t("supplier-profit-review.totalCostOfAll")}
          value={dollars(activeTotals.offloadedBase + activeTotals.offloadingCharges + activeTotals.otwBase)}
          emphasis
        />
      )}
    </SummarySection>
  );
}

/** The calculated amounts of one supplier: containers, stock and sales, profit and balance. */
export function SupplierProfitSummary({
  report: activeReport,
  totals: activeTotals,
  isAllTime,
  range,
  bridgeGap,
  supplierBalanceQuery,
  navigate,
  salesReportUrl,
}: { report: NonNullable<ReviewState["report"]>; totals: NonNullable<ReviewState["totals"]> } & Pick<
  ReviewState,
  "isAllTime" | "range" | "bridgeGap" | "supplierBalanceQuery" | "navigate" | "salesReportUrl"
>) {
  const { t } = useModuleTranslation(supplierProfitReviewCatalog);
  return (
    <CardContent className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{activeReport.supplier.name}</h2>
          <p className="text-xs text-muted-foreground">{isFullHistory(isAllTime, range)}</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => navigate(salesReportUrl)}>
          <ExternalLink className="me-2 h-4 w-4" />
          {t("supplier-profit-review.openSalesReport")}
        </Button>
      </div>

      <ContainerAmounts activeTotals={activeTotals} isAllTime={isAllTime} />

      <StockAndSalesAmounts activeTotals={activeTotals} />

      <SummarySection title={t("supplier-profit-review.profitSupplierBalance")}>
        {isAllTime && (
          <SummaryRow
            label={t("supplier-profit-review.calculatedProfitFromContainers")}
            value={dollars(activeTotals.modeledProfit)}
          />
        )}
        <SummaryRow
          label={t("supplier-profit-review.totalProfitOnThe")}
          value={dollars(activeTotals.storedProfit)}
          emphasis
        />
        {isAllTime && (
          <SummaryRow
            label={t("supplier-profit-review.difference")}
            value={dollars(bridgeGap)}
            attention={Math.abs(bridgeGap) > 0.009}
          />
        )}
        <SummaryRow
          label={t("supplier-profit-review.amountOwedToSupplier")}
          value={renderBalanceStatus(supplierBalanceQuery)}
          emphasis
        />
      </SummarySection>

      <p className="text-xs leading-relaxed text-muted-foreground">
        {isAllTime
          ? t("supplier-profit-review.containerProfitIsAn")
          : t("supplier-profit-review.salesAndOffloadedReceipts")}
      </p>
    </CardContent>
  );
}

function isFullHistory(isAllTime: boolean, range: { from: string; to: string }) {
  return isAllTime
    ? supplierProfitReviewText("supplier-profit-review.allTime")
    : (range.from || supplierProfitReviewText("supplier-profit-review.beginning")) +
        " — " +
        (range.to || supplierProfitReviewText("supplier-profit-review.now"));
}

function renderBalanceStatus(supplierBalanceQuery: ReviewState["supplierBalanceQuery"]) {
  return supplierBalanceQuery.isLoading
    ? "…"
    : supplierBalanceQuery.data
      ? dollars(supplierBalanceQuery.data.balance)
      : supplierProfitReviewText("supplier-profit-review.unavailable");
}
