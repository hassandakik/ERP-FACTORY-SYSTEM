import { ErrorText } from "@/components/error-help/ErrorText";
import { RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SupplierProfitFilters } from "./SupplierProfitFilters";
import { SupplierProfitSummary } from "./SupplierProfitSummary";
import { useSupplierProfitReconciliationState } from "./useSupplierProfitReconciliationState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierProfitReviewCatalog } from "@/i18n/catalog/supplier-profit-review";

export default function SupplierProfitReconciliation() {
  const { t } = useModuleTranslation(supplierProfitReviewCatalog);
  const state = useSupplierProfitReconciliationState();
  const {
    navigate,
    supplierId,
    optionsQuery,
    options,
    range,
    validRange,
    reportQuery,
    supplierBalanceQuery,
    report,
    totals,
    isAllTime,
    bridgeGap,
    salesReportUrl,
  } = state;

  return (
    <div className="flex h-full min-w-0 flex-col" data-testid="supplier-profit-reconciliation">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-background px-4 py-3">
        <PageHeader title={t("supplier-profit-review.supplierProfitReview")} />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void optionsQuery.refetch();
            void reportQuery.refetch();
            void supplierBalanceQuery.refetch();
          }}
        >
          <RefreshCw className="me-2 h-4 w-4" />
          {t("supplier-profit-review.refresh")}
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-5">
        <div className="mx-auto max-w-4xl space-y-4">
          <Card>
            <SupplierProfitFilters state={state} />
          </Card>

          {optionsQuery.isError && (
            <ErrorText className="text-sm text-destructive">{(optionsQuery.error as Error).message}</ErrorText>
          )}
          {reportQuery.isError && (
            <ErrorText className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">
              {(reportQuery.error as Error).message}
            </ErrorText>
          )}
          {!validRange && <p className="text-sm text-destructive">{t("supplier-profit-review.chooseAValidDate")}</p>}
          {reportQuery.isLoading && supplierId && (
            <p className="text-sm text-muted-foreground">{t("supplier-profit-review.calculatingSupplierAmounts")}</p>
          )}
          {!optionsQuery.isLoading && !options?.suppliers.length && (
            <p className="text-sm text-muted-foreground">{t("supplier-profit-review.noContainerLinkedSuppliers")}</p>
          )}
          {report && totals && validRange && (
            <Card>
              <SupplierProfitSummary
                report={report}
                totals={totals}
                isAllTime={isAllTime}
                range={range}
                bridgeGap={bridgeGap}
                supplierBalanceQuery={supplierBalanceQuery}
                navigate={navigate}
                salesReportUrl={salesReportUrl}
              />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
