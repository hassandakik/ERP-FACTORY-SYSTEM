import { useState } from "react";
import { useLocation } from "wouter";
import type {
  StockReportDetail,
  StockReportDetailLine,
  StockReportReference,
  StockSummaryProfitabilityReport,
} from "@shared/stockSummaryProfitability";
import { PaginationBar } from "@/components/PaginationBar";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { stockSummaryProfitabilityCatalog } from "@/i18n/catalog/stock-summary-profitability";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { ensureCompanyForNavigation } from "@/lib/ensureCompanyForNavigation";
import { voidAsync } from "@/lib/voidAsync";
import type { ExportCell, ExportColumn, ExportFile, ExportRow, ExportTable } from "./exportFileParts";
import { isNegative, moneyText, quantityText } from "./stockSummaryColumns";
import {
  breakdownTable,
  categoryText,
  detailExport,
  detailSection,
  lineColumns,
  openedTitle,
  severalCompanies,
  VIEW_LABELS,
  type DetailView,
  type OpenedAmount,
} from "./stockSummaryDetail";
import { reportScope } from "./stockSummaryExport";
import { StockSummaryExportMenu } from "./StockSummaryExportMenu";
import { allLines, useStockSummaryDetail } from "./useStockSummaryDetail";

/** Where a document opens in its own company, or null when it has no page of its own. */
export function referencePath({ kind, id }: StockReportReference, companyType: string): string | null {
  const area = companyType === "factory" || companyType === "properties" ? `/${companyType}` : "";
  if (kind === "voucher") return `${area}/voucher-detail/${id}`;
  if (kind === "factory-order") return `/factory/sales/invoices/${id}`;
  return kind === "container" && companyType !== "factory" ? `${area}/containers/${id}` : null;
}

/** A document of another company opens after the switch to that company has succeeded. */
function useOpenReference(companies: StockSummaryProfitabilityReport["companies"]) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const { selectedCompany, companies: assigned, selectCompany } = useCompany();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const typeOf = (companyId: number) =>
    companies.find((company) => company.companyId === companyId)?.companyType ?? "erp";
  return {
    pathOf: (line: StockReportDetailLine, reference: StockReportReference) =>
      referencePath(reference, typeOf(line.companyId)),
    open: async (companyId: number, path: string) => {
      if (await ensureCompanyForNavigation(companyId, selectedCompany, assigned, selectCompany)) setLocation(path);
      else toast({ title: t("stock-summary-profitability.companyNotOpened"), variant: "destructive" });
    },
  };
}

type References = ReturnType<typeof useOpenReference>;

function ReferenceLinks({ line, references }: { line: StockReportDetailLine; references: References }) {
  if (!line.references.length) return <>—</>;
  return (
    <span className="flex flex-wrap gap-x-2">
      {line.references.map((reference) => {
        const path = references.pathOf(line, reference);
        return path ? (
          <button
            key={`${reference.kind}:${reference.id}`}
            type="button"
            className="rounded-sm text-start whitespace-nowrap text-primary underline-offset-2 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            onClick={voidAsync(() => references.open(line.companyId, path))}
          >
            {reference.label}
          </button>
        ) : (
          <span key={`${reference.kind}:${reference.id}`}>{reference.label}</span>
        );
      })}
    </span>
  );
}

const lossClass = (column: ExportColumn, cell: ExportCell) =>
  column.kind === "money" && isNegative(cell.amount ?? null) ? "text-destructive" : undefined;

function Lines({
  detail,
  opened,
  references,
}: {
  detail: StockReportDetail;
  opened: OpenedAmount;
  references: References;
}) {
  const columns = lineColumns(detailSection(opened.section), detail.currency, severalCompanies(detail));
  return (
    <DataTable
      data-testid="table-stock-movements"
      rows={detail.lines}
      rowKey={(line: StockReportDetailLine) => line.key}
      columns={columns.map(({ id, heading, cell }) => ({
        id,
        header: heading.label,
        numeric: heading.kind !== "text",
        className: (line: StockReportDetailLine) => lossClass(heading, cell(line)),
        cell: (line: StockReportDetailLine) =>
          id === "document" ? <ReferenceLinks line={line} references={references} /> : cell(line).text,
      }))}
    />
  );
}

function Breakdown({ table }: { table: ExportTable }) {
  const { columns, rows, total = [] } = table;
  return (
    <DataTable
      data-testid="table-stock-breakdown"
      rows={rows}
      rowKey={(row, index) => `${row.cells[0].text}:${index}`}
      stickyFooter
      columns={columns.map((column, index) => ({
        id: column.label,
        header: column.label,
        numeric: column.kind !== "text",
        className: (row: ExportRow) => lossClass(column, row.cells[index]),
        cell: (row: ExportRow) => row.cells[index].text,
        footer: total[index]?.text,
      }))}
    />
  );
}

/** What the inwards, outwards or adjustments consist of, before the single movements. */
function Categories({ detail, opened }: { detail: StockReportDetail; opened: OpenedAmount }) {
  const section = detailSection(opened.section);
  const chosen = detail.categories.filter((category) => category.section === section);
  if (!chosen.length) return null;
  return (
    <ul className="flex flex-wrap gap-2 text-sm" data-testid="stock-movement-types">
      {chosen.map((category) => (
        <li key={category.category} className="rounded-md border px-2 py-1">
          <span className="text-muted-foreground">{categoryText(category.category)}</span>{" "}
          <span className="font-medium tabular-nums">{moneyText(category.value, detail.currency)}</span>{" "}
          <span className="text-xs text-muted-foreground tabular-nums">{quantityText(category.quantities)}</span>
        </li>
      ))}
    </ul>
  );
}

const VIEWS = Object.keys(VIEW_LABELS) as DetailView[];

export interface StockSummaryDetailDialogProps {
  report: StockSummaryProfitabilityReport;
  /** The filters of the report on the screen. */
  query: string;
  filters: ExportFile["filters"];
  companyId: number | undefined;
  opened: OpenedAmount;
  onClose: () => void;
}

export function StockSummaryDetailDialog({
  report,
  query,
  filters,
  companyId,
  opened,
  onClose,
}: StockSummaryDetailDialogProps) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const [view, setView] = useState<DetailView>("lines");
  const m = useStockSummaryDetail(query, opened, view, companyId);
  const references = useOpenReference(report.companies);
  const { detail } = m;
  const title = openedTitle(opened);
  const build = async () => {
    const complete = view === "lines" || !detail ? await allLines(query, opened, companyId) : detail;
    return detailExport(complete, view, opened, report, filters);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90vh] w-[95vw] max-w-6xl flex-col gap-3" data-testid="dialog-stock-detail">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            <bdi>{reportScope(report)}</bdi>
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ToggleGroup aria-label={title}>
            {VIEWS.map((option) => (
              <ToggleGroupItem key={option} pressed={view === option} onClick={() => setView(option)}>
                {t(VIEW_LABELS[option])}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <StockSummaryExportMenu build={build} disabled={!detail} data-testid="button-export-stock-detail" />
        </div>
        <DialogBody className="space-y-3">
          {m.isError && (
            <ErrorState
              title={t("stock-summary-profitability.loadFailed")}
              actionLabel={t("stock-summary-profitability.tryAgain")}
              onAction={voidAsync(m.retry)}
            />
          )}
          {!detail && !m.isError && <LoadingState />}
          {detail && view !== "lines" && <Breakdown table={breakdownTable(detail, view, opened)} />}
          {detail && view === "lines" && (
            <>
              <Categories detail={detail} opened={opened} />
              {detail.lines.length ? (
                <Lines detail={detail} opened={opened} references={references} />
              ) : (
                <EmptyState title={t("stock-summary-profitability.noMovements")} />
              )}
              <PaginationBar {...m.pagination} noun={t("stock-summary-profitability.movements").toLocaleLowerCase()} />
            </>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
