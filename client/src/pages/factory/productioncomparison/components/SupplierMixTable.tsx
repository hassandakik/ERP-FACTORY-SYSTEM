// Raw material used per supplier in both periods. Money columns appear only for people allowed to see costs.
import { formatQuantity } from "@/lib/format";
import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import type { ProductionComparisonModel } from "../useProductionComparisonModel";
import { DiffCell } from "./DiffCell";
import { SupplierDailyTrend } from "./SupplierDailyTrend";

type SupplierRow = ProductionComparisonModel["supplierSummary"][number];

const PERIOD_HEAD = "font-semibold text-brand-soft-foreground";
const signedKilos = (n: number) => (n > 0 ? "+" : "") + formatQuantity(n, 1) + " kg";

export function SupplierMixTable({
  m,
  rows,
  filtered,
}: {
  m: ProductionComparisonModel;
  rows: SupplierRow[];
  filtered: boolean;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <DataTable
      columns={useSupplierMixColumns(m)}
      rows={rows}
      rowKey={(row) => row.supplier}
      emptyMessage={
        filtered
          ? t("factory-production.noSuppliersMatchThe")
          : m.hasSupplierFilter
            ? t("factory-production.noDataForSelected")
            : t("factory-production.noMixBatchData")
      }
      footerWhenEmpty
      className="text-xs"
      cardsClassName="px-4 pb-4 [&_dl]:grid-cols-3"
    />
  );
}

/** The formats and the totals rule every column of the table shares. */
function useSupplierMixParts(m: ProductionComparisonModel) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  const fmtUsd = useDisplayUsdFormatter();
  const kilos = (value: number) => tNode("factory-production.kg10", { fmtKg: formatQuantity(value, 1) });
  const rate = (cost: number, kg: number) => (kg > 0 ? fmtUsd(cost / kg, 4) : "—");
  const signedUsd = (n: number) => (n > 0 ? "+" : "") + fmtUsd(Math.abs(n));
  // The totals cover every supplier, whatever is filtered; without suppliers there is no totals row.
  const totals = (value: React.ReactNode) => (m.supplierSummary.length > 0 ? value : undefined);
  const money = (id: string, header: React.ReactNode, read: (row: SupplierRow) => string, total: string) =>
    !m.costsHidden && {
      id,
      header,
      numeric: true,
      headerClassName: PERIOD_HEAD,
      className: "text-muted-foreground",
      cell: read,
      footer: totals(total),
      footerClassName: "font-bold",
    };
  return { fmtUsd, kilos, rate, signedUsd, totals, money };
}

function useSupplierMixColumns(m: ProductionComparisonModel): DataTableColumnInput<SupplierRow>[] {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const { fmtUsd, kilos, rate, totals, money } = useSupplierMixParts(m);
  const { labelA, labelB } = m;
  return [
    {
      id: "position",
      header: "#",
      phone: "hidden",
      headerClassName: "w-9",
      className: "text-muted-foreground",
      cell: (_, index) => index + 1,
      footer: totals("∑"),
      footerClassName: "text-brand-soft-foreground",
    },
    {
      id: "supplier",
      header: t("factory-production.supplier"),
      headerClassName: "min-w-[150px] font-semibold",
      className: "font-semibold",
      cell: (row) => row.supplier,
      footer: totals(tNode("factory-production.totalSuppliers", { count: m.supplierSummary.length })),
      footerClassName: "whitespace-nowrap font-bold text-brand-soft-foreground",
    },
    {
      id: "kg-a",
      header: tNode("factory-production.kg11", { labelA }),
      numeric: true,
      headerClassName: `min-w-[105px] ${PERIOD_HEAD}`,
      className: "font-semibold",
      cell: (row) => kilos(row.aKg),
      footer: totals(kilos(m.totalSupAKg)),
      footerClassName: "font-bold",
    },
    money("cost-a", tNode("factory-production.cost2", { labelA }), (row) => fmtUsd(row.aCost), fmtUsd(m.totalSupACost)),
    money(
      "rate-a",
      tNode("factory-production.rateKg", { labelA }),
      (row) => rate(row.aCost, row.aKg),
      rate(m.totalSupACost, m.totalSupAKg)
    ),
    {
      id: "kg-b",
      header: tNode("factory-production.kg12", { labelB }),
      numeric: true,
      headerClassName: PERIOD_HEAD,
      cell: (row) => kilos(row.bKg),
      footer: totals(kilos(m.totalSupBKg)),
      footerClassName: "font-bold",
    },
    money("cost-b", tNode("factory-production.cost3", { labelB }), (row) => fmtUsd(row.bCost), fmtUsd(m.totalSupBCost)),
    money(
      "rate-b",
      tNode("factory-production.rateKg2", { labelB }),
      (row) => rate(row.bCost, row.bKg),
      rate(m.totalSupBCost, m.totalSupBKg)
    ),
    ...useSupplierDifferenceColumns(m),
  ];
}

/** How the two periods differ, and each supplier's use day by day. */
function useSupplierDifferenceColumns(m: ProductionComparisonModel): DataTableColumnInput<SupplierRow>[] {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { signedUsd, totals } = useSupplierMixParts(m);
  return [
    {
      id: "kg-difference",
      header: t("factory-production.kgDiff"),
      align: "end",
      headerClassName: "font-semibold",
      cell: (row) => <DiffCell value={row.aKg - row.bKg} fmt={signedKilos} />,
      footer: totals(<DiffCell value={m.totalSupKgDiff} fmt={signedKilos} />),
      footerClassName: "font-bold",
    },
    !m.costsHidden && {
      id: "cost-difference",
      header: t("factory-production.costDiff"),
      align: "end",
      headerClassName: "font-semibold",
      cell: (row) => <DiffCell value={row.aCost - row.bCost} fmt={signedUsd} />,
      footer: totals(<DiffCell value={m.totalSupCostDiff} fmt={signedUsd} />),
      footerClassName: "font-bold",
    },
    {
      id: "change",
      header: t("factory-production.change"),
      align: "end",
      headerClassName: "font-semibold",
      cell: (row) => <SupplierChange row={row} />,
      footer: totals(m.totalSupBKg > 0 ? ((m.totalSupKgDiff / m.totalSupBKg) * 100).toFixed(1) + "%" : "—"),
      footerClassName: "font-bold tabular-nums",
    },
    {
      id: "trend",
      header: t("factory-production.dailyTrend"),
      align: "end",
      headerClassName: "font-semibold",
      cell: (row) => (
        <SupplierDailyTrend rows={m.supplierBreakdownA} supplier={row.supplier} increased={row.aKg - row.bKg >= 0} />
      ),
      footer: totals(<SupplierDailyTrend rows={m.supplierBreakdownA} increased={m.totalSupKgDiff >= 0} />),
    },
  ];
}

/** How much more or less of a supplier was used than in the other period. */
function SupplierChange({ row }: { row: SupplierRow }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  if (!(row.bKg > 0)) {
    return <span className="text-muted-foreground">{row.aKg > 0 ? t("factory-production.new") : "—"}</span>;
  }
  const percent = ((row.aKg - row.bKg) / row.bKg) * 100;
  return (
    <span
      className={cn(
        "font-semibold tabular-nums",
        percent > 0
          ? "text-success-soft-foreground"
          : percent < 0
            ? "text-destructive-soft-foreground"
            : "text-muted-foreground"
      )}
    >
      {percent > 0 ? "+" : ""}
      {percent.toFixed(1)}%
    </span>
  );
}
