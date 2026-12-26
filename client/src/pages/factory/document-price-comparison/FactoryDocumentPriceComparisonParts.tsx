import { FileText, CircleCheck, Tag, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { RowsExportColumn } from "@/components/export/RowsExportMenu";
import type { ComparisonKind, ComparisonRow, summarizeComparison } from "./factoryDocumentPriceComparison";
import { categoryKey, categoryLabel, rangeValue } from "./factoryComparisonFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

type ComparisonSummary = ReturnType<typeof summarizeComparison>;
type CategoryNames = ReadonlyMap<string, string>;

export const fmt = (v: number | null) =>
  v === null ? "—" : v.toLocaleString("en-US", { style: "currency", currency: "USD" });
const tone = (v: number | null) =>
  v === null || v === 0 ? "" : v > 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground";

/** Export and table columns: the document's own price and value headings, then the comparison. */
export function comparisonReportColumns(kind: ComparisonKind, categoryNames: CategoryNames) {
  const columns: RowsExportColumn<ComparisonRow>[] = [
    { header: factoryContainersText("factory-containers.article"), value: (r) => r.articleCode },
    { header: factoryContainersText("factory-containers.item"), value: (r) => r.name },
    { header: factoryContainersText("factory-containers.qty"), value: (r) => r.quantity, type: "count" },
    {
      header:
        kind === "proforma"
          ? factoryContainersText("factory-containers.proformaPrice")
          : factoryContainersText("factory-containers.invoicePrice"),
      value: (r) => r.documentUnit,
      type: "unit-price",
    },
    {
      header: factoryContainersText("factory-containers.sellingPrice2"),
      value: (r) => r.currentUnit,
      type: "unit-price",
    },
    {
      header:
        kind === "proforma"
          ? factoryContainersText("factory-containers.proformaValue")
          : factoryContainersText("factory-containers.invoiceValue"),
      value: (r) => r.documentAmount,
      type: "money",
    },
    { header: factoryContainersText("factory-containers.sellingValue2"), value: (r) => r.currentAmount, type: "money" },
    {
      header: factoryContainersText("factory-containers.gainShortfall"),
      value: (r) => r.difference,
      type: "money",
      numberFormatOptions: { colorBySign: true },
    },
    {
      header: factoryContainersText("factory-containers.differenceBale"),
      value: (r) => rangeValue(r, "unitDifference"),
      type: "unit-price",
      numberFormatOptions: { colorBySign: true },
    },
    {
      header: factoryContainersText("factory-containers.category"),
      value: (r) => categoryLabel(categoryKey(r), categoryNames),
    },
    { header: factoryContainersText("factory-containers.status"), value: (r) => r.status },
  ];
  return columns;
}

export function ComparisonSummaryCards({ documentName, shown }: { documentName: string; shown: ComparisonSummary }) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const has = shown.rows.length > 0;
  const trend = shown.difference > 0 ? TrendingUp : shown.difference < 0 ? TrendingDown : Minus;
  const items = [
    {
      label: t("factory-containers.value2", { documentName: String(documentName) }),
      value: has ? shown.documentTotal : null,
      icon: FileText,
    },
    {
      label: t("factory-containers.matchedValue", { documentName: String(documentName) }),
      value: has ? shown.matchedDocument : null,
      icon: CircleCheck,
    },
    { label: t("factory-containers.sellingValueMatched"), value: has ? shown.currentTotal : null, icon: Tag },
    { label: t("factory-containers.gainShortfallMatched"), value: has ? shown.difference : null, icon: trend },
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
      <TableCell className="text-end">{row.quantity ?? "—"}</TableCell>
      <TableCell className="text-end">{fmt(row.documentUnit)}</TableCell>
      <TableCell className="text-end">{fmt(row.currentUnit)}</TableCell>
      <TableCell className="text-end">{fmt(row.documentAmount)}</TableCell>
      <TableCell className="text-end">{fmt(row.currentAmount)}</TableCell>
      <TableCell className={"text-end font-semibold " + tone(row.difference)}>{fmt(row.difference)}</TableCell>
      <TableCell className={"text-end " + tone(row.difference)}>{fmt(rangeValue(row, "unitDifference"))}</TableCell>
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
        <TableCell className="text-end">{shown.complete ? shown.quantity : "—"}</TableCell>
        <TableCell />
        <TableCell />
        <TableCell className="text-end">{fmt(shown.matchedDocument)}</TableCell>
        <TableCell className="text-end">{fmt(shown.currentTotal)}</TableCell>
        <TableCell className={"text-end " + tone(shown.difference)}>{fmt(shown.difference)}</TableCell>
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
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const { rows, columns } = props;
  return (
    <section className="min-w-0 space-y-2" aria-label={t("factory-containers.priceComparisonDetails")}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="text-base font-semibold">{t("factory-containers.itemComparison")}</h2>
        <span className="text-xs text-muted-foreground">
          {tNode("factory-containers.items", { count: rows.length })}
        </span>
      </div>
      <Table
        maxHeight="var(--workspace-table-max-height)"
        mobileLayout="scroll"
        minimumWidth="1190px"
        density="comfortable"
        wrapperClassName="touch-auto rounded-xl bg-card shadow-sm"
        className={TABLE_CLASS}
        scrollLabel={t("factory-containers.priceComparisonItems")}
        scrollDescription={factoryContainersText("factory-containers.scrollVerticallyAndHorizontallyColumn")}
      >
        <colgroup>
          {[9, 18, 4, 8, 8, 9, 9, 9, 8, 8, 10].map((width, i) => (
            <col key={i} style={{ width: width + "%" }} />
          ))}
        </colgroup>
        <TableHeader className="shadow-[0_1px_0_hsl(var(--border))]">
          <TableRow className="bg-muted hover:bg-muted">
            {columns.map((c, i) => (
              <TableHead key={c.header} className={i >= 2 && i <= 8 ? "text-end" : undefined}>
                {c.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={columns.length} className="text-center text-muted-foreground">
                {t("factory-containers.noLinesMatchThese")}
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
