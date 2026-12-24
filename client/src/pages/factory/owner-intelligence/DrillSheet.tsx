import { useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import type { IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type { IntelligenceReport, ReportKpi, ReportRow, ReportTable } from "@shared/factoryIntelligence/report";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableSort } from "@/components/ui/data-table";
import { ErrorState } from "@/components/ui/page-state";
import { SearchField } from "@/components/ui/search-field";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useDebounce } from "@/hooks/use-debounce";
import { useFormatters } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { DetailExport } from "./DetailExport";
import { SourceBadge } from "./ReportKpis";
import { type ColumnChoice, ReportTableView, type RowTarget, tableColumns } from "./ReportTableView";
import { useCellFormat } from "./useCellFormat";
import { errorText, type QueryParams, useDetails } from "./useReport";

export type Drill =
  | { kind: "kpi"; kpi: ReportKpi }
  | { kind: "table"; title: string; note: string | null; tableId: string }
  | { kind: "records"; title: string; filters: Record<string, string>; from?: ReportKpi };

/** What a click on a table row opens. */
export function drillFrom(table: ReportTable, row: ReportRow, target: RowTarget, from?: ReportKpi): Drill {
  const title = String(row.label ?? row.key ?? table.title);
  if ("tableId" in target)
    return { kind: "table", title, note: typeof row.basis === "string" ? row.basis : null, tableId: target.tableId };
  return { kind: "records", title, filters: target.filters, from };
}

const PAGE_SIZE = 50;
type Base = { feature: IntelligenceFeatureKey; params: QueryParams; choice: ColumnChoice };

function Pager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { formatCount } = useFormatters();
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span role="status" className="text-muted-foreground">
        {t("factory.ownerIntelligence.countRecordsPagePageOfPages", { count: formatCount(total), page, pages })}
      </span>
      <span className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t("factory.ownerIntelligence.previous")}
        </Button>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          {t("factory.ownerIntelligence.next")}
          <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </Button>
      </span>
    </div>
  );
}

function Records({
  feature,
  params,
  choice,
  filters,
  title,
}: Base & { filters: Record<string, string>; title: string }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const format = useCellFormat();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const settled = useDebounce(search.trim());
  const [sort, setSort] = useState<DataTableSort | null>(null);
  const request: QueryParams = {
    ...params,
    ...filters,
    ...(settled ? { search: settled } : {}),
    ...(sort ? { sort: sort.columnId, direction: sort.direction } : {}),
  };
  const query = useDetails(feature, { ...request, page: String(page), pageSize: String(PAGE_SIZE) }, true);
  const listId = filters.check ? "records-check" : "records";
  const all = query.data?.columns ?? [];
  const visible = choice.visible(listId, all);
  const total = query.data?.total ?? 0;
  const columns = tableColumns(visible, format).map(({ excelFilter: _filter, ...column }) => ({
    ...column,
    // The server sorts, so the order covers every page.
    sortable: !filters.check,
  }));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {!filters.check && (
          <SearchField
            value={search}
            onValueChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder={t("factory.ownerIntelligence.searchBarcodeItemBatchOrWorker")}
            wrapperClassName="min-w-56 flex-1"
          />
        )}
        {choice.options(listId, all)}
        <DetailExport feature={feature} params={request} title={title} total={total} columns={visible} />
      </div>
      {query.isError ? (
        <ErrorState
          description={errorText(query.error)}
          onAction={() => void query.refetch()}
          actionLabel={t("factory.ownerIntelligence.tryAgain")}
        />
      ) : (
        <DataTable
          columns={columns}
          rows={query.data?.rows ?? []}
          rowKey={(row, index) => `${String(row.reference ?? "")}:${index}`}
          loading={query.isPending}
          sort={sort}
          onSortChange={(next) => {
            setSort(next);
            setPage(1);
          }}
          emptyMessage={t("factory.ownerIntelligence.noRecordsMatch")}
          aria-label={title}
          data-testid="intelligence-records"
        />
      )}
      <Pager page={page} total={total} onPage={setPage} />
    </div>
  );
}

function DrillTable({
  table,
  feature,
  choice,
  onRow,
}: {
  table: ReportTable;
  feature: string;
  choice: ColumnChoice;
  onRow: (row: ReportRow, target: RowTarget) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-medium">{table.title}</h3>
        {choice.options(table.id, table.columns)}
      </div>
      {table.note && (
        <p className="text-sm text-muted-foreground">
          <bdi>{table.note}</bdi>
        </p>
      )}
      <ReportTableView
        table={table}
        scope={`${feature}:drill`}
        visible={choice.visible(table.id, table.columns)}
        onRow={onRow}
      />
    </div>
  );
}

type SheetProps = {
  report: IntelligenceReport;
  params: QueryParams;
  choice: ColumnChoice;
  onChange: (drill: Drill | null) => void;
};

function KpiDetails({ kpi, report, params, choice, onChange }: SheetProps & { kpi: ReportKpi }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { cell } = useCellFormat();
  const table = report.tables.find((entry) => entry.id === kpi.table);
  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-4">
        <p className="text-2xl font-semibold tabular-nums">{cell(kpi.value, kpi.kind)}</p>
        <p className="mt-1 text-sm">
          <bdi>{kpi.note}</bdi>
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <SourceBadge source={kpi.source} />
          {typeof kpi.previous === "number" && (
            <span>
              {t(
                kpi.source === "simulated"
                  ? "factory.ownerIntelligence.currentValue"
                  : "factory.ownerIntelligence.previousPeriodValue",
                { value: cell(kpi.previous, kpi.kind) }
              )}
            </span>
          )}
        </div>
        {kpi.href && (
          <Button asChild variant="outline" size="sm" className="mt-3">
            <Link href={kpi.href}>{t("factory.ownerIntelligence.openThePageBehindThisNumber")}</Link>
          </Button>
        )}
      </div>
      {table && (
        <DrillTable
          table={table}
          feature={report.feature}
          choice={choice}
          onRow={(row, target) => onChange(drillFrom(table, row, target, kpi))}
        />
      )}
      {!table && !kpi.href && report.feature !== "balance-control" && (
        <Records feature={report.feature} params={params} choice={choice} filters={{}} title={kpi.label} />
      )}
    </div>
  );
}

function BackTo({ kpi, onChange }: { kpi: ReportKpi } & Pick<SheetProps, "onChange">) {
  return (
    <Button variant="ghost" size="sm" className="self-start" onClick={() => onChange({ kind: "kpi", kpi })}>
      <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      {kpi.label}
    </Button>
  );
}

const titleOf = (drill: Drill) => (drill.kind === "kpi" ? drill.kpi.label : drill.title);

/** Opens from any number or row: how it is calculated, then the records it was added up from. */
export function DrillSheet({ drill, report, params, choice, onChange }: SheetProps & { drill: Drill | null }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { cell } = useCellFormat();
  const title = drill && titleOf(drill);
  const { from, to } = report.period;
  const table = drill?.kind === "table" ? report.tables.find((entry) => entry.id === drill.tableId) : undefined;
  return (
    <Sheet open={drill !== null} onOpenChange={(open) => !open && onChange(null)}>
      <SheetContent className="sm:max-w-4xl" data-testid="intelligence-drill">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {t("factory.ownerIntelligence.fromToTo", { from: cell(from, "date"), to: cell(to, "date") })}
          </SheetDescription>
        </SheetHeader>
        {drill?.kind === "records" && drill.from && <BackTo kpi={drill.from} onChange={onChange} />}
        {drill?.kind === "kpi" && (
          <KpiDetails kpi={drill.kpi} report={report} params={params} choice={choice} onChange={onChange} />
        )}
        {drill?.kind === "table" && drill.note && (
          <p className="text-sm">
            <bdi>{drill.note}</bdi>
          </p>
        )}
        {table && (
          <DrillTable
            table={table}
            feature={report.feature}
            choice={choice}
            onRow={(row, target) => onChange(drillFrom(table, row, target))}
          />
        )}
        {drill?.kind === "records" && (
          <Records
            key={JSON.stringify(drill.filters)}
            feature={report.feature}
            params={params}
            choice={choice}
            filters={drill.filters}
            title={drill.title}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
