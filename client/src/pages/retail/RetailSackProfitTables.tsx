import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { ReactNode } from "react";
import type {
  SackProfitGroup,
  SackProfitItem,
  SackProfitMetrics,
  SackProfitRow,
} from "@shared/retailSackProfitability";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { RetailReportMetric } from "./RetailReportPresentation";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailText, retailCatalog } from "@/i18n/catalog/retail";

export function reportNumber(value: string | number) {
  const [whole, fraction] = String(value).split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction ? "." + fraction : "");
}
const pct = (value: string | null) => (value === null ? "—" : reportNumber(value) + "%");
const profitColour = (value: string) =>
  Number(value) > 0
    ? "text-success-soft-foreground"
    : Number(value) < 0
      ? "text-destructive-soft-foreground"
      : undefined;

export function ProfitSummary({ totals }: { totals: SackProfitMetrics }) {
  const { t } = useModuleTranslation(retailCatalog);
  const dollars = useDisplayUsdFormatter();
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 min-[360px]:grid-cols-2 md:grid-cols-3 2xl:grid-cols-6">
      {[
        [t("retail.originalCost"), dollars(totals.originalCost)],
        [t("retail.netSales"), dollars(totals.salesRevenue)],
        [t("retail.costOfGoodsSold"), dollars(totals.costOfGoodsSold)],
        [t("retail.realizedGrossProfit"), dollars(totals.grossProfit)],
        [t("retail.grossMargin"), pct(totals.grossMarginPct)],
        [t("retail.sellThrough"), pct(totals.sellThroughPct)],
      ].map(([title, value]) => (
        <RetailReportMetric
          key={title}
          label={title}
          value={value}
          valueClassName={title === t("retail.realizedGrossProfit") ? profitColour(totals.grossProfit) : undefined}
        />
      ))}
    </div>
  );
}
const measures = (): [string, keyof SackProfitMetrics][] => [
  [retailText("retail.originalCost"), "originalCost"],
  [retailText("retail.netSales"), "salesRevenue"],
  [retailText("retail.cogs"), "costOfGoodsSold"],
  [retailText("retail.retailDashboard.grossProfit"), "grossProfit"],
  [retailText("retail.margin"), "grossMarginPct"],
  [retailText("retail.sellThrough"), "sellThroughPct"],
  [retailText("retail.imported"), "originalQuantity"],
  [retailText("retail.retailSackProfitResults.sold"), "soldQuantity"],
  [retailText("retail.remaining"), "remainingQuantity"],
  [retailText("retail.remainingCost"), "remainingCost"],
  [retailText("retail.inTransit"), "inTransitQuantity"],
  [retailText("retail.lost"), "lostQuantity"],
  [retailText("retail.lossCost"), "lossCost"],
];

const moneyMeasures = new Set<keyof SackProfitMetrics>([
  "originalCost",
  "salesRevenue",
  "costOfGoodsSold",
  "grossProfit",
  "remainingCost",
  "lossCost",
]);
function measureText(
  metrics: SackProfitMetrics,
  key: keyof SackProfitMetrics,
  formatAmount: (amount: string | number) => string
) {
  if (moneyMeasures.has(key)) return formatAmount(metrics[key] as string | number);
  return key === "sellThroughPct" || key === "grossMarginPct"
    ? pct(metrics[key])
    : reportNumber(metrics[key] as string | number);
}

type DataRow = { key: string; label: ReactNode; metrics: SackProfitMetrics };
function ProfitTable({
  title,
  column,
  rows,
  totals,
}: {
  title: string;
  column: string;
  rows: DataRow[];
  totals: SackProfitMetrics;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const columns: DataTableColumn<DataRow>[] = [
    {
      id: "label",
      header: column,
      rowHeader: true,
      className: "min-w-48",
      phone: "title",
      cell: (row) => row.label,
      footer: t("retail.filteredTotal"),
      footerClassName: "whitespace-nowrap font-semibold",
    },
    ...measures().map(([label, key]): DataTableColumn<DataRow> => ({
      id: key,
      header: label,
      numeric: true,
      className: (row) => (key === "grossProfit" ? profitColour(row.metrics.grossProfit) : undefined),
      cell: (row) => measureText(row.metrics, key, formatDisplayUsd),
      footer: measureText(totals, key, formatDisplayUsd),
      footerClassName: cn("font-semibold", key === "grossProfit" && profitColour(totals.grossProfit)),
    })),
  ];
  return (
    <DataTable
      aria-label={title}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.key}
      maxHeight="var(--workspace-table-max-height)"
      mobileLayout="cards"
      stickyFirstColumn
    />
  );
}

export function SackComparison({
  rows,
  totals,
  onOpen,
  selected,
  onSelect,
}: {
  rows: SackProfitRow[];
  totals: SackProfitMetrics;
  selected: number[];
  onSelect: (id: number) => void;
  onOpen: (id: number) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <ProfitTable
      title={t("retail.retailSackProfitTables.profitBySack")}
      column={t("retail.sack")}
      totals={totals}
      rows={rows.map((row) => ({
        key: String(row.sackId),
        metrics: row,
        label: (
          <div className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={selected.includes(row.sackId)}
              onChange={() => onSelect(row.sackId)}
              aria-label={retailText("retail.selectSackreferenceForComparison", { sackReference: row.sackReference })}
              className="mt-1.5"
            />
            <div>
              <button
                type="button"
                className="text-start font-semibold text-primary underline underline-offset-2"
                onClick={() => onOpen(row.sackId)}
              >
                {row.sackReference}
              </button>
              <div className="text-xs font-normal text-muted-foreground">
                {row.supplierName} · {row.baleType || t("retail.unspecified")} · {row.importDate} · {row.status}
              </div>
            </div>
          </div>
        ),
      }))}
    />
  );
}

export function GroupComparison({
  group,
  rows,
  totals,
  onOpen,
}: {
  group: string;
  rows: SackProfitGroup[];
  totals: SackProfitMetrics;
  onOpen: (key: string) => void;
}) {
  return (
    <ProfitTable
      title={retailText("retail.profitByValue", { value: group.toLowerCase() })}
      column={group}
      totals={totals}
      rows={rows.map((row) => ({
        key: row.key,
        metrics: row,
        label: (
          <button
            type="button"
            className="text-start text-primary underline underline-offset-2"
            onClick={() => onOpen(row.key)}
          >
            {row.label}
          </button>
        ),
      }))}
    />
  );
}

export function ItemProfit({ items, totals }: { items: SackProfitItem[]; totals: SackProfitMetrics }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <ProfitTable
      title={t("retail.retailSackProfitTables.profitByItemAndLocation")}
      column={t("retail.itemLocation")}
      totals={totals}
      rows={items.map((item) => ({
        key: [item.sackId, item.rowNumber, item.locationId].join("-"),
        metrics: item,
        label: (
          <div>
            <span>{item.name}</span>
            <span className="block text-xs font-normal text-muted-foreground">
              {[
                item.locationName,
                item.sku,
                item.barcode,
                item.category,
                retailText("retail.intakePriceValue", { value: formatDisplayUsd(item.sellingPrice, 2) }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        ),
      }))}
    />
  );
}

export function ReportPagination({
  offset,
  next,
  count,
  total,
  onPage,
}: {
  offset: number;
  next: number | null;
  count: number;
  total: number;
  onPage: (offset: number) => void;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  return (
    <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
      <span className="text-muted-foreground">
        {tNode("retail.retailSackProfitTables.of", {
          value: offset + 1,
          value2: offset + count,
          reportNumber: reportNumber(total),
        })}
      </span>
      <Button size="sm" variant="outline" disabled={!offset} onClick={() => onPage(Math.max(0, offset - 40))}>
        {t("retail.retailSackProfitTables.previous")}
      </Button>
      <Button size="sm" variant="outline" disabled={next === null} onClick={() => next !== null && onPage(next)}>
        {t("retail.retailSackProfitTables.next")}
      </Button>
    </div>
  );
}
