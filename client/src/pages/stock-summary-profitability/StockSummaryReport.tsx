import { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { ErrorText } from "@/components/error-help/ErrorText";
import { BLUE_HEAD_CLASS, QUIET_HEADER_CLASS, SURFACE_CLASS, TABLE_OPTIONS_CLASS } from "@/components/pageLook";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ErpPage } from "@/erp-core";
import { stockSummaryProfitabilityCatalog } from "@/i18n/catalog/stock-summary-profitability";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { voidAsync } from "@/lib/voidAsync";
import type { SectionKey } from "./stockSummaryColumns";
import { StockSummaryCards } from "./StockSummaryCards";
import { StockSummaryFilters } from "./StockSummaryFilters";
import type { OpenedAmount } from "./stockSummaryDetail";
import { StockSummaryDetailDialog } from "./StockSummaryDetailDialog";
import { reportExport, wholeReport } from "./stockSummaryExport";
import { StockSummaryExportMenu } from "./StockSummaryExportMenu";
import { refusalText, reportNotes } from "./stockSummaryNotes";
import { reportTableRows, type ReportView } from "./stockSummaryRows";
import { StockSummaryTable } from "./StockSummaryTable";
import { StatusBadge, StockSummaryVerification } from "./StockSummaryVerification";
import { useStockSummaryReport, type StockSummaryModel } from "./useStockSummaryReport";

function ReportNotes({ notes }: { notes: readonly string[] }) {
  if (!notes.length) return null;
  return (
    <Alert className="mx-4 mb-4 w-auto" data-testid="stock-summary-notes">
      <AlertDescription>
        <ul className="list-disc space-y-1 ps-4">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function ReportBody({ m }: { m: StockSummaryModel }) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const [view, setView] = useState<ReportView>("groups");
  const [sections, setSections] = useState<ReadonlySet<SectionKey>>(new Set());
  const [openRows, setOpenRows] = useState<ReadonlySet<string>>(new Set());
  const [opened, setOpened] = useState<OpenedAmount | null>(null);
  const report = m.report.data;
  const rows = useMemo(() => (report ? reportTableRows(report, view) : []), [report, view]);
  if (m.report.isError && !report) {
    return (
      <ErrorState
        className="m-4"
        title={t("stock-summary-profitability.loadFailed")}
        description={refusalText(m.report.error)}
        actionLabel={t("stock-summary-profitability.tryAgain")}
        onAction={voidAsync(() => m.report.refetch())}
      />
    );
  }
  if (!report) return <LoadingState className="m-4" />;
  return (
    <div
      className={cn(BLUE_HEAD_CLASS, TABLE_OPTIONS_CLASS, m.report.isPlaceholderData && "opacity-60")}
      aria-busy={m.report.isFetching}
    >
      <ReportNotes notes={reportNotes(report, view)} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t p-4">
        <ToggleGroup aria-label={t("stock-summary-profitability.title")}>
          <ToggleGroupItem pressed={view === "groups"} onClick={() => setView("groups")}>
            {t("stock-summary-profitability.byGroup")}
          </ToggleGroupItem>
          <ToggleGroupItem pressed={view === "locations"} onClick={() => setView("locations")}>
            {t("stock-summary-profitability.byLocation")}
          </ToggleGroupItem>
        </ToggleGroup>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {t("stock-summary-profitability.updatedAt", { date: formatDateTime(report.generatedAt) })}
          <StatusBadge status={report.status} />
          <StockSummaryExportMenu
            build={() => reportExport(report, { view, sections, openRows }, m.shownFilters)}
            buildWhole={() => reportExport(report, wholeReport(report, view), m.shownFilters)}
            disabled={m.report.isPlaceholderData || !rows.length}
            data-testid="button-export-stock-summary"
          />
        </span>
      </div>
      {rows.length ? (
        <StockSummaryTable
          key={view}
          report={report}
          rows={rows}
          view={view}
          companyId={m.selectedCompany?.id}
          sections={sections}
          onSections={setSections}
          openRows={openRows}
          onOpenRows={setOpenRows}
          onOpenAmount={setOpened}
        />
      ) : (
        <EmptyState className="m-4" title={t("stock-summary-profitability.nothingFound")} />
      )}
      {opened && (
        <StockSummaryDetailDialog
          report={report}
          query={m.query}
          filters={m.shownFilters}
          companyId={m.selectedCompany?.id}
          opened={opened}
          onClose={() => setOpened(null)}
        />
      )}
    </div>
  );
}

export default function StockSummaryReport() {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const m = useStockSummaryReport();
  if (m.selectedCompany && m.selectedCompany.companyType !== "erp") {
    return (
      <ErpPage title={t("stock-summary-profitability.title")}>
        <EmptyState title={t("stock-summary-profitability.erpOnly")} />
      </ErpPage>
    );
  }
  return (
    <ErpPage
      title={t("stock-summary-profitability.title")}
      subtitle={t("stock-summary-profitability.subtitle")}
      className={cn("space-y-4", QUIET_HEADER_CLASS)}
      headerActions={
        <Button
          variant="outline"
          size="sm"
          onClick={voidAsync(() => m.report.refetch())}
          disabled={m.report.isFetching}
          data-testid="button-stock-summary-refresh"
        >
          <RefreshCw className={`me-2 h-4 w-4 ${m.report.isFetching ? "animate-spin" : ""}`} />
          {t("stock-summary-profitability.refresh")}
        </Button>
      }
    >
      <StockSummaryCards report={m.report.data} loading={m.report.isLoading} />
      <section className={SURFACE_CLASS}>
        <div className="p-4">
          <StockSummaryFilters m={m} />
          {m.report.isError && m.report.data && (
            <ErrorText className="text-sm text-destructive">{t("stock-summary-profitability.loadFailed")}</ErrorText>
          )}
        </div>
        <ReportBody m={m} />
      </section>
      {m.report.data && <StockSummaryVerification companies={m.report.data.companies} />}
    </ErpPage>
  );
}
