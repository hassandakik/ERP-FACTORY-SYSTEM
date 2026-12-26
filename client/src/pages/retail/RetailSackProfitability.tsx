import { ErrorText } from "@/components/error-help/ErrorText";
import { useLocation, useSearch } from "wouter";
import { ChartNoAxesCombined, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { useCompany } from "@/contexts/CompanyContext";
import { useCan } from "@/hooks/useCan";
import { SackReportExcelButton } from "./SackReportExcelButton";
import { useSackProfitabilityAccess } from "./RetailSackProfitabilityLink";
import { RetailSackProfitFilters } from "./RetailSackProfitFilters";
import { RetailSackProfitResults } from "./RetailSackProfitResults";
import {
  profitEndpoint,
  useRetailSackProfitReport,
  type ProfitReportScope,
  type ProfitReportView,
} from "./useRetailSackProfitReport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

const positiveId = (value: string) => /^[1-9]\d*$/.test(value) && Number(value) <= 2147483647;

function readSelection(params: URLSearchParams) {
  const detail = params.get("sackId");
  const ids = params.get("sackIds")?.split(",") ?? [];
  const invalid = (detail !== null && !positiveId(detail)) || ids.length > 200 || ids.some((id) => !positiveId(id));
  return { invalid, sackId: detail ? Number(detail) : undefined, compared: [...new Set(ids.map(Number))] };
}

function unavailableMessage(current: boolean, invalid: boolean, access: { allowed: boolean; pending: boolean }) {
  if (!current) return retailText("retail.openThisReportFrom");
  if (invalid) return retailText("retail.thisSackSelectionIs");
  if (access.allowed) return "";
  if (access.pending) return retailText("retail.checkingReportAccess");
  return retailText("retail.youNeedRetailAnalytics");
}

export default function RetailSackProfitability({ basePath }: { basePath: string }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { selectedCompany } = useCompany();
  const access = useSackProfitabilityAccess();
  const exportAccess = useCan("retail.stock_items", "export", {
    featureKey: "exp_excel",
    legacyAllowed: access.allowed,
  });
  const params = new URLSearchParams(useSearch());
  const [, navigate] = useLocation();
  const suppliedCompany = params.get("reportCompany");
  const current = !!selectedCompany && (!suppliedCompany || suppliedCompany === String(selectedCompany.id));
  const selection = readSelection(params);
  const message = unavailableMessage(current, selection.invalid, access);
  if (!selectedCompany || message) {
    return (
      <section className="space-y-3 p-6">
        <PageHeader
          title={t("retail.retailSackProfitability.sackProfitability")}
          icon={<ChartNoAxesCombined className="h-6 w-6" />}
        />
        <p role="status">{message}</p>
        <Button variant="outline" onClick={() => navigate(basePath)}>
          {t("retail.retailSackProfitability.back")}
        </Button>
      </section>
    );
  }
  return (
    <Report
      key={`${selectedCompany.id}:${selectedCompany.assignedLocationId ?? "all"}`}
      companyId={selectedCompany.id}
      assignedLocationId={selectedCompany.assignedLocationId}
      basePath={basePath}
      canExport={exportAccess.allowed}
      params={params}
      sackId={selection.sackId}
      compared={selection.compared}
      navigate={navigate}
    />
  );
}

function ReportHeader({ view }: { view: ProfitReportView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { detail, scope, applied, open, selection, report } = view;
  const { sackId, compared } = scope;
  const subtitle = detail
    ? [
        detail.supplierName,
        detail.baleType || t("retail.unspecifiedBaleType"),
        detail.articleCode,
        detail.importDate,
        detail.status,
      ]
        .filter(Boolean)
        .join(" · ")
    : t("retail.compareRealizedGrossProfit");
  function back() {
    if (sackId) open(applied, undefined, compared);
    else scope.navigate(scope.basePath);
  }
  function refresh() {
    selection.clearError();
    void report.refetch();
  }
  return (
    <PageHeader
      title={
        detail
          ? retailText("retail.sackreferenceProfitability", { sackReference: detail.sackReference })
          : t("retail.sackProfitability")
      }
      icon={<ChartNoAxesCombined className="h-6 w-6" />}
      subtitle={subtitle}
      onBack={back}
    >
      {sackId && (
        <Button variant="outline" onClick={back}>
          {compared.length ? t("retail.backToComparison") : t("retail.allSacks")}
        </Button>
      )}
      <Button variant="outline" disabled={report.isFetching} onClick={refresh}>
        <RefreshCw className="h-4 w-4" /> {t("retail.retailSackProfitability.refresh")}
      </Button>
      <SackReportExcelButton
        companyId={scope.companyId}
        path={profitEndpoint + "/export?" + view.queryKey}
        allowed={scope.canExport}
        disabled={!view.data?.total || report.isFetching}
        subject={sackId ? "sack " + sackId + " profitability" : "sack profitability"}
      />
    </PageHeader>
  );
}

function Report(scope: ProfitReportScope) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const view = useRetailSackProfitReport(scope);
  const { data, applied, open } = view;
  return (
    <main className="w-full min-w-0 space-y-4 p-3 pb-24 sm:p-5 md:p-6">
      <ReportHeader view={view} />
      <RetailSackProfitFilters
        key={view.queryKey}
        applied={applied}
        assignedLocationId={scope.assignedLocationId}
        suppliers={data?.suppliers ?? []}
        baleTypes={data?.baleTypes ?? []}
        locations={view.locations.data ?? []}
        onApply={(filters) => open(filters, scope.sackId, scope.compared)}
      />
      {!!scope.compared.length && !scope.sackId && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3 text-sm">
          <span>
            {tNode("retail.retailSackProfitability.comparingSelectedSacks", { count: scope.compared.length })}
          </span>
          <Button size="sm" variant="outline" onClick={() => open(applied)}>
            {t("retail.retailSackProfitability.showAllSacks")}
          </Button>
        </div>
      )}
      {view.selection.error && (
        <ErrorText role="alert" className="rounded-md border p-3 text-sm text-destructive">
          {view.selection.error}
        </ErrorText>
      )}
      <RetailSackProfitResults view={view} />
    </main>
  );
}
