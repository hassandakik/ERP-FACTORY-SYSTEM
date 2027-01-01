import { FileText, CircleCheck, Tag, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { RowsExportColumn } from "@/components/export/RowsExportMenu";
import type { ComparisonKind, ComparisonRow, summarizeComparison } from "./factoryDocumentPriceComparison";
import { categoryKey, categoryLabel, rangeValue } from "./factoryComparisonFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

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

/** Column widths in percent, in the order of `comparisonReportColumns`. */
const COLUMN_WIDTHS = [9, 18, 4, 8, 8, 9, 9, 9, 8, 8, 10];

type CellParts = Pick<DataTableColumn<ComparisonRow>, "id" | "className" | "cell" | "footer" | "footerClassName">;

function identityCells(shown: ComparisonSummary, totalLabel: string): CellParts[] {
  return [
    {
      id: "article",
      className: "font-medium text-muted-foreground",
      cell: (row) => row.articleCode,
      footer: totalLabel,
    },
    { id: "item", className: "font-semibold", cell: (row) => row.name },
    {
      id: "quantity",
      cell: (row) => row.quantity ?? "—",
      footer: shown.complete ? shown.quantity : "—",
    },
  ];
}

function amountCells(shown: ComparisonSummary): CellParts[] {
  return [
    { id: "documentUnit", cell: (row) => fmt(row.documentUnit) },
    { id: "currentUnit", cell: (row) => fmt(row.currentUnit) },
    { id: "documentAmount", cell: (row) => fmt(row.documentAmount), footer: fmt(shown.matchedDocument) },
    { id: "currentAmount", cell: (row) => fmt(row.currentAmount), footer: fmt(shown.currentTotal) },
    {
      id: "difference",
      className: "font-semibold",
      cell: (row) => <span className={tone(row.difference)}>{fmt(row.difference)}</span>,
      footer: fmt(shown.difference),
      footerClassName: tone(shown.difference),
    },
    {
      id: "unitDifference",
      cell: (row) => <span className={tone(row.difference)}>{fmt(rangeValue(row, "unitDifference"))}</span>,
    },
  ];
}

function statusCells(categoryNames: CategoryNames): CellParts[] {
  return [
    { id: "category", cell: (row) => categoryLabel(categoryKey(row), categoryNames) },
    {
      id: "status",
      cell: (row) => (
        <Badge
          variant="outline"
          className={`max-w-full whitespace-normal break-words leading-tight ${tone(row.difference)}`}
        >
          {row.status}
        </Badge>
      ),
    },
  ];
}

/** The table's columns, under the same headings as the export. */
function tableColumns(
  headings: RowsExportColumn<ComparisonRow>[],
  shown: ComparisonSummary,
  totalLabel: string,
  categoryNames: CategoryNames
): DataTableColumn<ComparisonRow>[] {
  return [...identityCells(shown, totalLabel), ...amountCells(shown), ...statusCells(categoryNames)].map(
    (parts, index) => ({
      ...parts,
      header: headings[index].header,
      width: `${COLUMN_WIDTHS[index]}%`,
      align: index >= 2 && index <= 8 ? "end" : "start",
      footerClassName: `py-3 font-bold ${parts.footerClassName ?? ""}`,
    })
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
      <DataTable
        columns={tableColumns(columns, props.shown, props.totalLabel, props.categoryNames)}
        rows={rows}
        rowKey={(_row, index) => index}
        emptyMessage={t("factory-containers.noLinesMatchThese")}
        maxHeight="var(--workspace-table-max-height)"
        mobileLayout="scroll"
        minimumWidth="1190px"
        density="comfortable"
        stickyFooter
        wrapperClassName="touch-auto rounded-xl bg-card shadow-sm"
        className={TABLE_CLASS}
        scrollLabel={t("factory-containers.priceComparisonItems")}
        scrollDescription={factoryContainersText("factory-containers.scrollVerticallyAndHorizontallyColumn")}
      />
    </section>
  );
}
