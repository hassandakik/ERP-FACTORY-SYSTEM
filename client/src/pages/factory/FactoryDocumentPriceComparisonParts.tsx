import { FileText, CircleCheck, Tag, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { RowsExportColumn } from "@/components/export/RowsExportMenu";
import type { ComparisonKind, ComparisonRow, summarizeComparison } from "./factoryDocumentPriceComparison";
import { categoryKey, categoryLabel, rangeValue } from "./factoryComparisonFilters";

type ComparisonSummary = ReturnType<typeof summarizeComparison>;
type CategoryNames = ReadonlyMap<string, string>;

export const fmt = (v: number | null) =>
  v === null ? "—" : v.toLocaleString("en-US", { style: "currency", currency: "USD" });
const tone = (v: number | null) =>
  v === null || v === 0 ? "" : v > 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400";

/** Export and table columns: the document's own price and value headings, then the comparison. */
export function comparisonReportColumns(kind: ComparisonKind, categoryNames: CategoryNames) {
  const columns: RowsExportColumn<ComparisonRow>[] = [
    { header: "Article", value: (r) => r.articleCode },
    { header: "Item", value: (r) => r.name },
    { header: "Qty", value: (r) => r.quantity, type: "count" },
    {
      header: kind === "proforma" ? "Proforma Price" : "Invoice Price",
      value: (r) => r.documentUnit,
      type: "unit-price",
    },
    { header: "Selling Price", value: (r) => r.currentUnit, type: "unit-price" },
    { header: kind === "proforma" ? "Proforma Value" : "Invoice Value", value: (r) => r.documentAmount, type: "money" },
    { header: "Selling Value", value: (r) => r.currentAmount, type: "money" },
    {
      header: "Gain / shortfall",
      value: (r) => r.difference,
      type: "money",
      numberFormatOptions: { colorBySign: true },
    },
    {
      header: "Difference / bale",
      value: (r) => rangeValue(r, "unitDifference"),
      type: "unit-price",
      numberFormatOptions: { colorBySign: true },
    },
    { header: "Category", value: (r) => categoryLabel(categoryKey(r), categoryNames) },
    { header: "Status", value: (r) => r.status },
  ];
  return columns;
}

export function ComparisonSummaryCards({ documentName, shown }: { documentName: string; shown: ComparisonSummary }) {
  const has = shown.rows.length > 0;
  const trend = shown.difference > 0 ? TrendingUp : shown.difference < 0 ? TrendingDown : Minus;
  const items = [
    { label: documentName + " Value", value: has ? shown.documentTotal : null, icon: FileText },
    { label: "Matched " + documentName + " Value", value: has ? shown.matchedDocument : null, icon: CircleCheck },
    { label: "Selling Value (matched)", value: has ? shown.currentTotal : null, icon: Tag },
    { label: "Gain / shortfall (matched)", value: has ? shown.difference : null, icon: trend },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item, i) => (
        <div key={item.label} className="min-w-0 rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-medium text-muted-foreground">{item.label}</div>
            <span
              className={`shrink-0 rounded-lg bg-muted p-2 ${i === 3 ? tone(item.value) : "text-muted-foreground"}`}
            >
              <item.icon className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div
            className={`mt-2 break-words text-2xl font-bold tracking-tight tabular-nums ${i === 3 ? tone(item.value) : ""}`}
          >
            {fmt(item.value)}
          </div>
        </div>
      ))}
    </div>
  );
}

function ComparisonRowCells({ row, categoryNames }: { row: ComparisonRow; categoryNames: CategoryNames }) {
  return (
    <TableRow>
      <TableCell className="font-medium text-muted-foreground">{row.articleCode}</TableCell>
      <TableCell className="font-semibold">{row.name}</TableCell>
      <TableCell className="text-right">{row.quantity ?? "—"}</TableCell>
      <TableCell className="text-right">{fmt(row.documentUnit)}</TableCell>
      <TableCell className="text-right">{fmt(row.currentUnit)}</TableCell>
      <TableCell className="text-right">{fmt(row.documentAmount)}</TableCell>
      <TableCell className="text-right">{fmt(row.currentAmount)}</TableCell>
      <TableCell className={"text-right font-semibold " + tone(row.difference)}>{fmt(row.difference)}</TableCell>
      <TableCell className={"text-right " + tone(row.difference)}>{fmt(rangeValue(row, "unitDifference"))}</TableCell>
      <TableCell>{categoryLabel(categoryKey(row), categoryNames)}</TableCell>
      <TableCell>
        <Badge
          variant="outline"
          className={`max-w-full whitespace-normal break-words leading-tight ${tone(row.difference)}`}
        >
          {row.status}
        </Badge>
      </TableCell>
    </TableRow>
  );
}

function ComparisonTotalsRow({ shown, totalLabel }: { shown: ComparisonSummary; totalLabel: string }) {
  return (
    <TableFooter className="sticky bottom-0 z-30 bg-muted shadow-[0_-1px_0_hsl(var(--border))]">
      <TableRow className="font-bold bg-muted hover:bg-muted [&>td]:py-3">
        <TableCell colSpan={2}>{totalLabel}</TableCell>
        <TableCell className="text-right">{shown.complete ? shown.quantity : "—"}</TableCell>
        <TableCell />
        <TableCell />
        <TableCell className="text-right">{fmt(shown.matchedDocument)}</TableCell>
        <TableCell className="text-right">{fmt(shown.currentTotal)}</TableCell>
        <TableCell className={"text-right " + tone(shown.difference)}>{fmt(shown.difference)}</TableCell>
        <TableCell />
        <TableCell />
        <TableCell />
      </TableRow>
    </TableFooter>
  );
}

const TABLE_CLASS =
  "table-fixed border-separate border-spacing-0 [&_th]:border-b [&_td]:border-b [&_th]:whitespace-normal [&_th]:leading-tight [&_th]:px-3 [&_td]:px-3 [&_td]:leading-snug";

export function ComparisonTable(props: {
  rows: ComparisonRow[];
  columns: RowsExportColumn<ComparisonRow>[];
  shown: ComparisonSummary;
  totalLabel: string;
  categoryNames: CategoryNames;
}) {
  const { rows, columns } = props;
  return (
    <section className="min-w-0 space-y-2" aria-label="Price comparison details">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="text-base font-semibold">Item comparison</h2>
        <span className="text-xs text-muted-foreground">{rows.length} items</span>
      </div>
      <Table
        maxHeight="clamp(14rem, 60dvh, 52rem)"
        mobileLayout="scroll"
        minimumWidth="1190px"
        density="comfortable"
        wrapperClassName="touch-auto rounded-xl bg-card shadow-sm"
        className={TABLE_CLASS}
        scrollLabel="Price comparison items"
        scrollDescription="Scroll vertically and horizontally; column headers and totals stay visible."
      >
        <colgroup>
          {[9, 18, 4, 8, 8, 9, 9, 9, 8, 8, 10].map((width, i) => (
            <col key={i} style={{ width: width + "%" }} />
          ))}
        </colgroup>
        <TableHeader className="shadow-[0_1px_0_hsl(var(--border))]">
          <TableRow className="bg-muted hover:bg-muted">
            {columns.map((c, i) => (
              <TableHead key={c.header} className={i >= 2 && i <= 8 ? "text-right" : undefined}>
                {c.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={columns.length} className="text-center text-muted-foreground">
                No lines match these filters.
              </TableCell>
            </TableRow>
          )}
          {rows.map((row, i) => (
            <ComparisonRowCells key={i} row={row} categoryNames={props.categoryNames} />
          ))}
        </TableBody>
        {rows.length > 0 && <ComparisonTotalsRow shown={props.shown} totalLabel={props.totalLabel} />}
      </Table>
    </section>
  );
}
