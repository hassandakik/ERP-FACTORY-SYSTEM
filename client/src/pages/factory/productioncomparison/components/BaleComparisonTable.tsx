import { formatQuantity, formatNumber } from "@/lib/format";
import type { ProductionComparisonModel } from "../useProductionComparisonModel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DiffCell } from "./DiffCell";
import { WorkerSummaryHover } from "./WorkerSummaryHover";
import { useProductionArticleColumnRules } from "../productionComparisonColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";
import { sumRows } from "@/lib/sumRows";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { TableCell, TableRow, TableHead } from "@/components/ui/table";

export function BaleComparisonTable({ m }: { m: ProductionComparisonModel }) {
  const rules = useProductionArticleColumnRules(m);
  return (
    <>
      {rules.controls}
      {/* ── Bale comparison table ── */}
      {rules.filteredRows.length === 0 ? (
        <NoProductionDataFoundSection m={m} />
      ) : (
        <div className="space-y-2">
          {/* Phones read one card per product by default; the full matrix stays one tap away. */}
          {m.isPhoneLayout && <div className="flex justify-end">{renderComparisonViewButton(m)}</div>}
          <BaleComparisonMatrix m={m} rows={rules.filteredRows} />
        </div>
      )}
    </>
  );
}

type ComparisonRow = ProductionComparisonModel["mergedAll"][number];

const signedCount = (n: number) => (n > 0 ? "+" : "") + formatNumber(n);
const signedKilos = (n: number) => (n > 0 ? "+" : "") + formatQuantity(n, 1);

const PLAIN_CELL = "px-3 py-2.5 text-sm";

function BaleComparisonMatrix({ m, rows }: { m: ProductionComparisonModel; rows: ComparisonRow[] }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const arabicName = (row: ComparisonRow) => m.arabicNameByArticle.get(row.articleCode.trim().toUpperCase()) ?? "";
  const columns: DataTableColumn<ComparisonRow>[] = [
    {
      id: "product",
      header: t("factory-production.product"),
      headerClassName: "min-w-[200px]",
      className: "px-4 py-2.5",
      cell: (row) => <span className="font-medium text-sm leading-snug">{row.productName || row.articleCode}</span>,
    },
    {
      id: "arabicName",
      header: t("factory-production.productArabic"),
      align: "end",
      headerClassName: "min-w-[180px]",
      className: `${PLAIN_CELL} min-w-[180px]`,
      cellProps: () => ({ dir: "rtl" }),
      cell: (row) => (
        <span className={arabicName(row) ? "font-medium" : "text-muted-foreground"}>{arabicName(row) || "—"}</span>
      ),
    },
    {
      id: "category",
      header: t("factory-production.category"),
      className: `${PLAIN_CELL} text-muted-foreground`,
      cell: (row) => row.categoryName || "—",
    },
    {
      id: "grade",
      header: t("factory-production.grade"),
      className: "px-3 py-2.5",
      cell: (row) =>
        row.grade !== "—" ? (
          <Badge variant="secondary" className="text-xs font-semibold px-2">
            {row.grade}
          </Badge>
        ) : (
          <span className="text-muted-foreground text-xs">—</span>
        ),
    },
    {
      id: "workers",
      header: t("factory-production.workers2"),
      headerClassName: "min-w-[100px]",
      className: "px-3 py-2.5",
      cell: (row) => (
        <WorkerSummaryHover
          workers={m.workerSummaryByArticle.get(row.articleCode) ?? []}
          labelA={m.labelA}
          labelB={m.labelB}
        />
      ),
    },
    ...periodColumns({
      id: "qty",
      group: t("factory-production.quantityBales"),
      labels: [m.labelA, m.labelB, t("factory-production.diff")],
      read: (row) => [row.aQty, row.bQty],
      format: formatNumber,
      formatDiff: signedCount,
    }),
    ...periodColumns({
      id: "kg",
      group: t("factory-production.weightKg2"),
      labels: [m.labelA, m.labelB, t("factory-production.diff")],
      read: (row) => [row.aKg, row.bKg],
      format: (value) => formatQuantity(value, 1),
      formatDiff: signedKilos,
    }),
  ];
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => row.articleCode}
      rowProps={(_, index) => ({ className: cn("hover:bg-accent/40", index % 2 === 1 && "bg-muted/10") })}
      headerRows={
        <TableRow>
          <TableCell colSpan={5} />
          <TableHead colSpan={3} className="text-center text-brand-soft-foreground">
            {t("factory-production.quantityBales")}
          </TableHead>
          <TableHead colSpan={3} className="text-center text-brand-soft-foreground">
            {t("factory-production.weightKg2")}
          </TableHead>
        </TableRow>
      }
      mobileLayout={m.phoneTableView ? "scroll" : "cards"}
      wrapperClassName="rounded-2xl border-border/70 bg-card shadow-sm"
      data-testid="table-production-comparison"
    />
  );
}

/** One measure in both periods, and how far apart they are. */
function periodColumns({
  id,
  group,
  labels: [labelA, labelB, labelDiff],
  read,
  format,
  formatDiff,
}: {
  id: string;
  group: string;
  labels: [string, string, string];
  read: (row: ComparisonRow) => [number, number];
  format: (value: number) => string;
  formatDiff: (value: number) => string;
}): DataTableColumn<ComparisonRow>[] {
  const totalOf = (rows: readonly ComparisonRow[], period: 0 | 1) => sumRows(rows, (row) => read(row)[period]);
  return [
    {
      id: `${id}-a`,
      header: labelA,
      label: [group, labelA].join(" · "),
      numeric: true,
      className: "px-4 py-2.5 font-semibold text-foreground",
      cell: (row) => format(read(row)[0]),
      total: (rows) => format(totalOf(rows, 0)),
    },
    {
      id: `${id}-b`,
      header: labelB,
      label: [group, labelB].join(" · "),
      numeric: true,
      className: "px-4 py-2.5 text-muted-foreground",
      cell: (row) => format(read(row)[1]),
      total: (rows) => format(totalOf(rows, 1)),
    },
    {
      id: `${id}-diff`,
      header: labelDiff,
      label: [group, labelDiff].join(" · "),
      numeric: true,
      className: "px-4 py-2.5",
      cell: (row) => <DiffCell value={read(row)[0] - read(row)[1]} fmt={formatDiff} />,
      total: (rows) => <DiffCell value={totalOf(rows, 0) - totalOf(rows, 1)} fmt={formatDiff} />,
    },
  ];
}

function NoProductionDataFoundSection({ m }: { m: ProductionComparisonModel }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="rounded-xl border p-12 text-center text-sm text-muted-foreground">
      {m.mergedAll.length === 0
        ? t("factory-production.noProductionDataFound")
        : t("factory-production.noProductsMatchThe")}
    </div>
  );
}

function renderComparisonViewButton(m: ProductionComparisonModel) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={m.phoneTableView}
      onClick={() => m.setPhoneTableView((current) => !current)}
      data-testid="button-comparison-table-view"
    >
      {m.phoneTableView ? (
        <FactoryProductionMessage k="factory-production.cardView" />
      ) : (
        <FactoryProductionMessage k="factory-production.tableView" />
      )}
    </Button>
  );
}
