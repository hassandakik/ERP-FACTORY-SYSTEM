import { useMemo } from "react";
import { ChevronDown, ChevronRight, ChevronsLeftRight, ChevronsRightLeft } from "lucide-react";
import type { StockSummaryProfitabilityReport } from "@shared/stockSummaryProfitability";
import { ErpListTable } from "@/erp-core";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableTotals } from "@/components/ui/table-totals";
import { stockSummaryProfitabilityCatalog } from "@/i18n/catalog/stock-summary-profitability";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cn } from "@/lib/utils";
import { isNegative, SECTION_LABELS, shownSections, type SectionKey, type ShownSection } from "./stockSummaryColumns";
import type { OpenedAmount } from "./stockSummaryDetail";
import type { ReportTableRow, ReportView } from "./stockSummaryRows";

const toggled = <T,>(set: ReadonlySet<T>, value: T): Set<T> => {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
};

interface AmountsProps {
  row: ReportTableRow;
  sections: ShownSection[];
  currency: string;
  onOpen: (opened: OpenedAmount) => void;
}

/** Every amount opens what it was added up from. */
function AmountButton({
  row,
  section,
  onOpen,
  children,
}: Pick<AmountsProps, "onOpen"> & OpenedAmount & { children: string }) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const purpose = t("stock-summary-profitability.openAmount", { section: t(SECTION_LABELS[section]), name: row.name });
  return (
    <button
      type="button"
      className="rounded-sm underline-offset-2 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      title={purpose}
      aria-label={`${children}. ${purpose}`}
      onClick={() => onOpen({ row, section })}
    >
      {children}
    </button>
  );
}

/** Losses in red everywhere; profit in green in its own section. */
function amountTone(section: ShownSection, amount: string | null) {
  if (isNegative(amount)) return "text-destructive";
  return section.key === "profit" && amount && "text-success-soft-foreground";
}

function Amounts({ row, sections, currency, onOpen }: AmountsProps) {
  return sections.flatMap((section) =>
    section.columns.map((column, index) => (
      <TableCell
        key={column.id}
        className={cn(
          "text-end tabular-nums whitespace-nowrap",
          index === 0 && "border-s",
          column.main && section.open && "font-medium",
          amountTone(section, column.amount(row.totals))
        )}
        data-testid={`cell-${row.key}-${column.id}`}
      >
        <AmountButton row={row} section={section.key} onOpen={onOpen}>
          {column.text(row.totals, currency)}
        </AmountButton>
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
          className="inline-flex min-h-8 items-center gap-1 rounded-sm hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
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

interface RowProps extends AmountsProps {
  open: boolean;
  onToggle: () => void;
}

function ParentRow({ row, open, onToggle, ...amounts }: RowProps) {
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
      <Amounts row={row} {...amounts} />
    </TableRow>
  );
}

function ChildRow({ row, ...amounts }: AmountsProps) {
  return (
    <TableRow data-testid={`row-${row.key}`}>
      <TableCell>
        <span className="block ps-6">{row.name}</span>
        {row.detail && <span className="block ps-6 text-xs text-muted-foreground">{row.detail}</span>}
      </TableCell>
      <Amounts row={row} {...amounts} />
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
  openRows: ReadonlySet<string>;
  onOpenRows: (rows: Set<string>) => void;
  onOpenAmount: (opened: OpenedAmount) => void;
}

export function StockSummaryTable({
  report,
  rows,
  view,
  companyId,
  sections: open,
  onSections,
  openRows,
  onOpenRows,
  onOpenAmount,
}: StockSummaryTableProps) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const sections = useMemo(() => shownSections(open, report.totals), [open, report.totals]);
  const detailed = sections.some((section) => section.open);
  const amounts = { sections, currency: report.currency, onOpen: onOpenAmount };
  const total = { key: "", name: t("stock-summary-profitability.total") };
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
            onToggle={() => onOpenRows(toggled(openRows, row.key))}
            {...amounts}
          />,
          ...(openRows.has(row.key) ? row.children : []).map((child) => (
            <ChildRow key={child.key} row={child} {...amounts} />
          )),
        ])}
      </TableBody>
      <TableTotals
        className="sticky bottom-0 z-20"
        labelSpan={1}
        totals={sections.flatMap(({ key, columns }) =>
          columns.map((column) => (
            <span
              key={column.id}
              className={cn(isNegative(column.amount(report.totals)) && "text-destructive")}
              data-testid={`total-${column.id}`}
            >
              <AmountButton row={total} section={key} onOpen={onOpenAmount}>
                {column.text(report.totals, report.currency)}
              </AmountButton>
            </span>
          ))
        )}
      />
    </ErpListTable>
  );
}
