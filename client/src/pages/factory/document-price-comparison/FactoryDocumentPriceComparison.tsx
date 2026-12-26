import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ArrowRightLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { summarizeComparison, type ComparisonKind } from "./factoryDocumentPriceComparison";
import { FactoryComparisonFilters } from "./FactoryComparisonFilterBar";
import { comparisonFilterMetadata, defaultComparisonFilters, filterComparisonRows } from "./factoryComparisonFilters";
import { useComparisonQueries, type ComparisonAccess } from "./factoryDocumentPriceComparisonQueries";
import {
  ComparisonSummaryCards,
  ComparisonTable,
  comparisonReportColumns,
  fmt,
} from "./FactoryDocumentPriceComparisonParts";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

const restrictedFields = [
  "hide_proforma_price",
  "hide_export_selling_price",
  "inventory_sell_price",
  "inventory_sell_value",
  "hide_all_costs",
];
function useComparisonAccess(kind: ComparisonKind): ComparisonAccess {
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const companyId = selectedCompany?.id;
  const access = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, companyId, "price-comparison"),
    enabled: Boolean(companyId),
    staleTime: 0,
    refetchOnMount: "always",
  });
  const tab = kind === "proforma" ? "hide_invoicing_proformas_tab" : "hide_invoicing_invoices_tab";
  const allowed =
    !!companyId &&
    access.isSuccess &&
    !access.isFetching &&
    access.data?.companyId === companyId &&
    access.data.hasFactoryAccess === true &&
    access.data.fullAccess === true &&
    !access.data.hideAllCosts &&
    ![...restrictedFields, tab].some((field) => access.data?.hiddenCostFields.includes(field));
  return { companyId, allowed, pending: !!companyId && (access.isPending || access.isFetching) };
}
function comparisonUrl(kind: ComparisonKind, id?: number) {
  return (
    "/factory/invoicing?tab=" +
    (kind === "proforma" ? "proformas" : "invoices") +
    (id ? "&compareKind=" + kind + "&compareId=" + id : "")
  );
}
export function FactoryDocumentCompareButton({ kind, id }: { kind: ComparisonKind; id: number }) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const { allowed } = useComparisonAccess(kind);
  if (!allowed || !Number.isSafeInteger(id) || id <= 0) return null;
  return (
    <Button
      variant="outline"
      size="sm"
      data-testid={`button-compare-${kind}-${id}`}
      title={t("factory-containers.openPriceComparisonIn")}
      onClick={(event) => {
        event.stopPropagation();
        window.open(comparisonUrl(kind, id), "_blank", "noopener,noreferrer");
      }}
    >
      <ArrowRightLeft className="me-1 h-4 w-4" /> {t("factory-containers.compare")}
    </Button>
  );
}

type ComparisonQueries = ReturnType<typeof useComparisonQueries>;

/** The filtered rows, their totals, and the export/table columns and footer. */
function useComparisonView(
  kind: ComparisonKind,
  queries: ComparisonQueries,
  filters: ReturnType<typeof defaultComparisonFilters>
) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const { data, categoryNames } = queries;
  const visibleRows = useMemo(
    () => filterComparisonRows(data?.rows ?? [], filters, categoryNames),
    [data, filters, categoryNames]
  );
  const shown = useMemo(() => summarizeComparison(visibleRows), [visibleRows]);
  const filtered = !!data && shown.rows.length !== data.rows.length;
  const totalLabel = comparisonTotalLabel(filtered, shown.complete);
  const columns = comparisonReportColumns(kind, categoryNames);
  const footer = data
    ? [
        "",
        totalLabel,
        shown.complete ? shown.quantity : null,
        null,
        null,
        shown.matchedDocument,
        shown.currentTotal,
      ].concat([
        shown.difference,
        null,
        null,
        shown.complete
          ? factoryContainersText("factory-containers.complete")
          : factoryContainersText("factory-containers.partial"),
      ])
    : undefined;
  const metadata = data
    ? [
        { label: t("factory-containers.comparedAtUtc"), value: data.comparedAt },
        {
          label: t("factory-containers.basis"),
          value: factoryContainersText("factory-containers.merchandiseOnlyGainShortfallCurrent"),
        },
        {
          label: t("factory-containers.coverage"),
          value: shown.complete
            ? factoryContainersText("factory-containers.complete")
            : factoryContainersText("factory-containers.partialUnresolvedLines", { unmatched: shown.unmatched }),
        },
        {
          label: t("factory-containers.lines"),
          value: factoryContainersText("factory-containers.of2", { rows: shown.rows.length, rows2: data.rows.length }),
        },
        ...comparisonFilterMetadata(filters, categoryNames),
      ]
    : [];
  return { visibleRows, shown, filtered, totalLabel, columns, footer, metadata };
}

/** The loading, error or unavailable screen to show instead of the report, if any. */
function comparisonStatus(q: ComparisonQueries, allowed: boolean) {
  const retry = () => void q.refresh();
  if (q.loading)
    return (
      <LoadingState
        title={factoryContainersText("factory-containers.loadingComparison")}
        description={factoryContainersText("factory-containers.retrievingDocumentAndSelling")}
      />
    );
  if (allowed && q.settings.isError) {
    return (
      <ErrorState
        title={factoryContainersText("factory-containers.unableToLoadComparison")}
        description={q.settings.error.message}
        actionLabel={factoryContainersText("factory-containers.refreshPrices")}
        onAction={retry}
      />
    );
  }
  if (!q.priceVisible) {
    return (
      <ErrorState
        title={factoryContainersText("factory-containers.priceComparisonUnavailable")}
        description={factoryContainersText("factory-containers.priceComparisonIsUnavailable")}
      />
    );
  }
  if (q.report.isError) {
    return (
      <ErrorState
        title={factoryContainersText("factory-containers.unableToLoadComparison2")}
        description={q.report.error.message}
        actionLabel={factoryContainersText("factory-containers.refreshPrices")}
        onAction={retry}
      />
    );
  }
  return null;
}

function ComparisonBody(props: {
  documentName: string;
  queries: ComparisonQueries;
  view: ReturnType<typeof useComparisonView>;
  filters: ReturnType<typeof defaultComparisonFilters>;
  onFilters: (filters: ReturnType<typeof defaultComparisonFilters>) => void;
  allowed: boolean;
}) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const { queries: q, view, documentName } = props;
  const status = comparisonStatus(q, props.allowed);
  if (status) return status;
  if (!q.data) return <EmptyState title={t("factory-containers.noComparisonData")} />;
  const { shown } = view;
  return (
    <>
      <ComparisonSummaryCards documentName={documentName} shown={shown} />
      {shown.rows.length > 0 && !shown.complete && (
        <p className="rounded-md border border-warning-soft-border p-3 text-sm">
          {tNode("factory-containers.incompleteComparisonUnresolved", { unmatched: shown.unmatched })}
        </p>
      )}
      <FactoryComparisonFilters
        rows={q.data.rows}
        visibleCount={view.visibleRows.length}
        filters={props.filters}
        onChange={props.onFilters}
        names={q.categoryNames}
      />
      {view.filtered && (
        <p className="text-sm text-muted-foreground">
          {tNode("factory-containers.filteredTotalsBelowFull", {
            fmt: fmt(q.data.difference),
            unmatched: q.data.unmatched,
          })}
        </p>
      )}
      {q.categories.isError && (
        <p className="text-xs text-muted-foreground">{t("factory-containers.categoryNamesUnavailableCatego")}</p>
      )}
      <ComparisonTable
        rows={view.visibleRows}
        columns={view.columns}
        shown={shown}
        totalLabel={view.totalLabel}
        categoryNames={q.categoryNames}
      />
    </>
  );
}

function RefreshPricesButton({ queries, allowed }: { queries: ComparisonQueries; allowed: boolean }) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const refreshing = !!queries.data && queries.report.isFetching;
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => void queries.refresh()}
      disabled={!allowed || queries.settings.isFetching || queries.report.isFetching}
    >
      <RefreshCw className={`me-1 h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />{" "}
      {refreshing ? t("factory-containers.refreshing") : t("factory-containers.refreshPrices")}
    </Button>
  );
}

function ComparisonExport(props: {
  kind: ComparisonKind;
  queries: ComparisonQueries;
  view: ReturnType<typeof useComparisonView>;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const { data } = props.queries;
  const { view } = props;
  if (!data || !view.footer) return null;
  return (
    <RowsExportMenu
      title={t("factory-containers.priceComparison", { kind: String(props.kind), label: String(data.label) })}
      sheetName={t("factory-containers.priceComparison2")}
      rows={view.visibleRows}
      columns={view.columns}
      footer={view.footer}
      currencyCode="USD"
      resource="factory.customer_orders"
      filters={view.metadata}
      data-testid="button-export-price-comparison"
    />
  );
}

export default function FactoryDocumentPriceComparison({ kind, id }: { kind: ComparisonKind; id: number }) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const [, navigate] = useLocation();
  const access = useComparisonAccess(kind);
  const [filters, setFilters] = useState(defaultComparisonFilters);
  useEffect(() => setFilters(defaultComparisonFilters()), [access.companyId, kind, id]);
  const queries = useComparisonQueries(kind, id, access);
  const view = useComparisonView(kind, queries, filters);
  const { data } = queries;
  const refreshing = !!data && queries.report.isFetching;
  const documentName =
    kind === "proforma"
      ? factoryContainersText("factory-containers.proforma")
      : factoryContainersText("factory-containers.invoice");
  return (
    <div className="h-full min-w-0 overflow-auto p-3 sm:p-4 space-y-4">
      <PageHeader
        title={t("factory-containers.priceComparison3", { value: String(data ? " — " + data.label : "") })}
        subtitle={t("factory-containers.valueVersusCurrentFactory", { documentName: String(documentName) })}
        onBack={() => navigate(comparisonUrl(kind))}
        showCursorNavButtons={false}
      >
        <RefreshPricesButton queries={queries} allowed={access.allowed} />
        {!refreshing && <ComparisonExport kind={kind} queries={queries} view={view} />}
      </PageHeader>
      <ComparisonBody
        documentName={documentName}
        queries={queries}
        view={view}
        filters={filters}
        onFilters={setFilters}
        allowed={access.allowed}
      />
    </div>
  );
}

function comparisonTotalLabel(filtered: boolean, complete: boolean) {
  if (filtered)
    return complete
      ? factoryContainersText("factory-containers.filteredTotal")
      : factoryContainersText("factory-containers.filteredMatchedTotal");
  return complete
    ? factoryContainersText("factory-containers.total")
    : factoryContainersText("factory-containers.matchedTotal");
}
