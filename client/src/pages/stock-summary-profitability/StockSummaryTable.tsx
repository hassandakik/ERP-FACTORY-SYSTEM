import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ChevronsLeftRight, ChevronsRightLeft } from "lucide-react";
import type { StockSummaryProfitabilityReport } from "@shared/stockSummaryProfitability";
import { ErpListTable } from "@/erp-core";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableTotals } from "@/components/ui/table-totals";
import { stockSummaryProfitabilityCatalog } from "@/i18n/catalog/stock-summary-profitability";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cn } from "@/lib/utils";
import { isNegative, SECTION_LABELS, shownSections, type SectionKey, type ShownSection } from "./stockSummaryColumns";
import type { ReportTableRow, ReportView } from "./stockSummaryRows";

const toggled = <T,>(set: ReadonlySet<T>, value: T): Set<T> => {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
};

function Amounts({ row, sections, currency }: { row: ReportTableRow; sections: ShownSection[]; currency: string }) {
  return sections.flatMap((section) =>
    section.columns.map((column, index) => (
      <TableCell
        key={column.id}
        className={cn(
          "text-end tabular-nums whitespace-nowrap",
          index === 0 && "border-s",
          column.main && section.open && "font-medium",
          isNegative(column.amount(row.totals)) && "text-destructive"
        )}
        data-testid={`cell-${row.key}-${column.id}`}
      >
        {column.text(row.totals, currency)}
      </TableCell>
    ))
  );
}

function SectionHeads({ sections, onToggle }: { sections: ShownSection[]; onToggle: (key: SectionKey) => void }) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  return sections.map((section) => {
    const name = t(SECTION_LABELS[section.key]);
    const Icon = section.open ? ChevronsRightLeft : ChevronsLeftRight;
    return (
      <TableHead key={section.key} colSpan={section.columns.length} className="border-s text-end">
        <button
          type="button"
          className="inline-flex min-h-8 items-center gap-1 rounded-sm uppercase hover:text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={section.open}
          aria-label={t(
            section.open ? "stock-summary-profitability.hideDetail" : "stock-summary-profitability.showDetail",
            { section: name }
          )}
          onClick={() => onToggle(section.key)}
          data-testid={`button-section-${section.key}`}
        >
          {name}
          <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
        </button>
      </TableHead>
    );
  });
}

function DetailHeads({ sections }: { sections: ShownSection[] }) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  return (
    <TableRow>
      {sections.flatMap((section) =>
        section.columns.map((column, index) => (
          <TableHead key={column.id} className={cn("text-end normal-case", index === 0 && "border-s")}>
            {section.open ? t(column.label) : ""}
          </TableHead>
        ))
      )}
    </TableRow>
  );
}

interface RowProps {
  row: ReportTableRow;
  open: boolean;
  onToggle: () => void;
  sections: ShownSection[];
  currency: string;
}

function ParentRow({ row, open, onToggle, sections, currency }: RowProps) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <TableRow className="font-medium" data-testid={`row-${row.key}`}>
      <TableCell className="min-w-44">
        {row.children.length ? (
          <button
            type="button"
            className="flex min-h-8 w-full items-center gap-1 rounded-sm text-start hover:text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={open}
            aria-label={t(open ? "stock-summary-profitability.hideRows" : "stock-summary-profitability.showRows", {
              name: row.name,
            })}
            onClick={onToggle}
          >
            <Icon className="h-4 w-4 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />
            {row.name}
          </button>
        ) : (
          <span className="ps-5">{row.name}</span>
        )}
      </TableCell>
      <Amounts row={row} sections={sections} currency={currency} />
    </TableRow>
  );
}

function ChildRow({ row, sections, currency }: Pick<RowProps, "row" | "sections" | "currency">) {
  return (
    <TableRow data-testid={`row-${row.key}`}>
      <TableCell>
        <span className="block ps-6">{row.name}</span>
        {row.detail && <span className="block ps-6 text-xs text-muted-foreground">{row.detail}</span>}
      </TableCell>
      <Amounts row={row} sections={sections} currency={currency} />
    </TableRow>
  );
}

export interface StockSummaryTableProps {
  report: StockSummaryProfitabilityReport;
  rows: ReportTableRow[];
  view: ReportView;
  companyId: number | undefined;
  sections: ReadonlySet<SectionKey>;
  onSections: (sections: Set<SectionKey>) => void;
}

export function StockSummaryTable({
  report,
  rows,
  view,
  companyId,
  sections: open,
  onSections,
}: StockSummaryTableProps) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const [openRows, setOpenRows] = useState<ReadonlySet<string>>(new Set());
  const sections = useMemo(() => shownSections(open, report.totals), [open, report.totals]);
  const detailed = sections.some((section) => section.open);
  const columns = sections.flatMap((section) => section.columns);
  return (
    <ErpListTable
      pageKey="stock-summary-profitability"
      companyId={companyId}
      mobileLayout="cards"
      stickyFirstColumn
      maxHeight="75vh"
      scrollLabel={t("stock-summary-profitability.title")}
      data-testid="table-stock-summary"
    >
      <TableHeader>
        <TableRow>
          <TableHead rowSpan={detailed ? 2 : 1}>
            {t(
              view === "groups"
                ? "stock-summary-profitability.stockGroup"
                : "stock-summary-profitability.companyLocation"
            )}
          </TableHead>
          <SectionHeads sections={sections} onToggle={(key) => onSections(toggled(open, key))} />
        </TableRow>
        {detailed && <DetailHeads sections={sections} />}
      </TableHeader>
      <TableBody>
        {rows.map((row) => [
          <ParentRow
            key={row.key}
            row={row}
            open={openRows.has(row.key)}
            onToggle={() => setOpenRows(toggled(openRows, row.key))}
            sections={sections}
            currency={report.currency}
          />,
          ...(openRows.has(row.key) ? row.children : []).map((child) => (
            <ChildRow key={child.key} row={child} sections={sections} currency={report.currency} />
          )),
        ])}
      </TableBody>
      <TableTotals
        className="sticky bottom-0 z-20"
        labelSpan={1}
        totals={columns.map((column) => (
          <span
            key={column.id}
            className={cn(isNegative(column.amount(report.totals)) && "text-destructive")}
            data-testid={`total-${column.id}`}
          >
            {column.text(report.totals, report.currency)}
          </span>
        ))}
      />
    </ErpListTable>
  );
}
