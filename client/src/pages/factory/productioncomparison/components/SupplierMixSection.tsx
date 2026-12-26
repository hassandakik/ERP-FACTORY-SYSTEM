import type { SupplierDayRow } from "@/pages/factory/productioncomparison/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronDown, Layers3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtKg } from "../utils";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { MultiSelectFilter } from "./MultiSelectFilter";
import { DiffCell } from "./DiffCell";
import { SupplierDailyTrend } from "./SupplierDailyTrend";
import type { ProductionComparisonModel } from "../useProductionComparisonModel";
import { useProductionSupplierColumnRules } from "../productionComparisonColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";

const DATE_TO_KG_USED_COLUMNS: DataTableColumn<SupplierDayRow & { period: string }>[] = [
  {
    id: "date",
    header: <FactoryProductionMessage k="factory-production.date" />,
    headerClassName: "w-[110px]",
    className: "tabular-nums text-sm",
    cell: (r) => r.date,
  },
  {
    id: "period",
    header: <FactoryProductionMessage k="factory-production.period" />,
    headerClassName: "w-[80px]",
    cell: (r) => (
      <Badge variant="outline" className="text-xs font-normal">
        {r.period}
      </Badge>
    ),
  },
  {
    id: "supplier",
    header: <FactoryProductionMessage k="factory-production.supplier" />,
    className: "font-medium text-sm",
    cell: (r) => r.supplierName,
  },
  {
    id: "kgUsed",
    header: <FactoryProductionMessage k="factory-production.kgUsed" />,
    numeric: true,
    className: "text-sm",
    cell: (r) => (
      <>
        <FactoryProductionMessage k="factory-production.kg10" params={{ fmtKg: fmtKg(r.totalKg) }} />
      </>
    ),
  },
];

export function SupplierMixSection({ m }: { m: ProductionComparisonModel }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const fmtUsd = useDisplayUsdFormatter();
  const costPerKgUsd = (cost: number, kg: number) => (kg > 0 ? fmtUsd(cost / kg, 4) : "—");
  const { summary, daily } = useProductionSupplierColumnRules(m);
  const renderTableHead = () => (
    <TableRow className="bg-slate-100/80 hover:bg-slate-100/80 dark:bg-[hsl(var(--factory-hue)_44%_17%)] dark:hover:bg-[hsl(var(--factory-hue)_44%_17%)]">
      <TableHead className="w-9">#</TableHead>
      <TableHead className="min-w-[150px] font-semibold">{t("factory-production.supplier")}</TableHead>
      <TableHead className="min-w-[105px] text-end font-semibold text-blue-700 dark:text-sky-300">
        {tNode("factory-production.kg11", { labelA: m.labelA })}
      </TableHead>
      {!m.costsHidden && (
        <TableHead className="text-end font-semibold text-blue-700 dark:text-sky-300">
          {tNode("factory-production.cost2", { labelA: m.labelA })}
        </TableHead>
      )}
      {!m.costsHidden && (
        <TableHead className="text-end font-semibold text-blue-700 dark:text-sky-300">
          {tNode("factory-production.rateKg", { labelA: m.labelA })}
        </TableHead>
      )}
      <TableHead className="text-end font-semibold text-violet-700 dark:text-violet-300">
        {tNode("factory-production.kg12", { labelB: m.labelB })}
      </TableHead>
      {!m.costsHidden && (
        <TableHead className="text-end font-semibold text-violet-700 dark:text-violet-300">
          {tNode("factory-production.cost3", { labelB: m.labelB })}
        </TableHead>
      )}
      {!m.costsHidden && (
        <TableHead className="text-end font-semibold text-violet-700 dark:text-violet-300">
          {tNode("factory-production.rateKg2", { labelB: m.labelB })}
        </TableHead>
      )}
      <TableHead className="text-end font-semibold">{t("factory-production.kgDiff")}</TableHead>
      {!m.costsHidden && <TableHead className="text-end font-semibold">{t("factory-production.costDiff")}</TableHead>}
      <TableHead className="text-end font-semibold">{t("factory-production.change")}</TableHead>
      <TableHead className="text-end font-semibold">{t("factory-production.dailyTrend")}</TableHead>
    </TableRow>
  );
  return (
    <>
      {(m.supplierBreakdownA.length > 0 || m.supplierBreakdownB.length > 0) && (
        <div className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm dark:bg-[hsl(var(--factory-hue)_44%_11%)]">
          {/* Supplier comparison; all financial fields obey cost visibility. */}
          <div className="flex flex-col gap-3 border-b border-border/70 bg-blue-500/[0.05] px-4 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-300">
                <Layers3 className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 className="font-bold tracking-tight">{t("factory-production.rawMaterialBySupplier")}</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {tNode("factory-production.mixBatchUsageKg", { labelA: m.labelA, fmtKg: fmtKg(m.totalSupAKg) })}
                  {!m.costsHidden && <> / {fmtUsd(m.totalSupACost)}</>}{" "}
                  {tNode("factory-production.kg13", { labelB: m.labelB, fmtKg: fmtKg(m.totalSupBKg) })}
                  {!m.costsHidden && <> / {fmtUsd(m.totalSupBCost)}</>}
                </p>
              </div>
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <MultiSelectFilter
                options={m.allSuppliers}
                selected={m.filterSuppliers}
                onChange={m.setFilterSuppliers}
                placeholder={t("factory-production.suppliers")}
                allLabel={t("factory-production.allSuppliers2")}
                className="w-44 shrink-0"
              />
              <ExportButton
                kind="csv"
                variant="outline"
                size="sm"
                className="h-9 rounded-lg border-blue-500/30 bg-blue-600 text-white hover:bg-blue-700 hover:text-white dark:bg-blue-600 dark:hover:bg-blue-500"
                onClick={m.exportSupplierCsv}
                disabled={m.supplierSummary.length === 0}
                data-testid="button-export-supplier-comparison"
              />
            </div>
          </div>
          <div className="px-4 pt-3">{summary.controls}</div>
          <Table
            mobileLayout="cards"
            data-mobile-card-density="compact"
            className="text-xs"
            wrapperClassName="overflow-x-auto"
          >
            <TableHeader>{renderTableHead()}</TableHeader>
            <TableBody>
              {summary.filteredRows.map((row, index) => {
                const kd = row.aKg - row.bKg;
                const cd = row.aCost - row.bCost;
                const percent = row.bKg > 0 ? (kd / row.bKg) * 100 : null;
                const resolvePercentClassNameMuted = () =>
                  percent == null ? (
                    <span className="text-muted-foreground">{row.aKg > 0 ? t("factory-production.new") : "—"}</span>
                  ) : (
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
                return (
                  <TableRow
                    key={row.supplier}
                    className="border-border/40 transition-colors hover:bg-blue-500/[0.04] dark:hover:bg-blue-500/[0.08]"
                  >
                    <TableCell className="text-muted-foreground">{index + 1}</TableCell>
                    <TableCell className="font-semibold">{row.supplier}</TableCell>
                    <TableCell className="text-end font-semibold tabular-nums">
                      {tNode("factory-production.kg10", { fmtKg: fmtKg(row.aKg) })}
                    </TableCell>
                    {!m.costsHidden && (
                      <TableCell className="text-end tabular-nums text-muted-foreground">{fmtUsd(row.aCost)}</TableCell>
                    )}
                    {!m.costsHidden && (
                      <TableCell className="text-end tabular-nums text-muted-foreground">
                        {costPerKgUsd(row.aCost, row.aKg)}
                      </TableCell>
                    )}
                    <TableCell className="text-end tabular-nums">
                      {tNode("factory-production.kg10", { fmtKg: fmtKg(row.bKg) })}
                    </TableCell>
                    {!m.costsHidden && (
                      <TableCell className="text-end tabular-nums text-muted-foreground">{fmtUsd(row.bCost)}</TableCell>
                    )}
                    {!m.costsHidden && (
                      <TableCell className="text-end tabular-nums text-muted-foreground">
                        {costPerKgUsd(row.bCost, row.bKg)}
                      </TableCell>
                    )}
                    <TableCell className="text-end">
                      <DiffCell value={kd} fmt={(n) => (n > 0 ? "+" : "") + fmtKg(n) + " kg"} />
                    </TableCell>
                    {!m.costsHidden && (
                      <TableCell className="text-end">
                        <DiffCell value={cd} fmt={(n) => (n > 0 ? "+" : "") + fmtUsd(Math.abs(n))} />
                      </TableCell>
                    )}
                    <TableCell className="text-end">{resolvePercentClassNameMuted()}</TableCell>
                    <TableCell className="text-end">
                      <SupplierDailyTrend rows={m.supplierBreakdownA} supplier={row.supplier} increased={kd >= 0} />
                    </TableCell>
                  </TableRow>
                );
              })}
              {summary.filteredRows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={m.costsHidden ? 7 : 12}
                    className="py-8 text-center text-sm text-muted-foreground"
                  >
                    {summary.active
                      ? t("factory-production.noSuppliersMatchThe")
                      : m.hasSupplierFilter
                        ? t("factory-production.noDataForSelected")
                        : t("factory-production.noMixBatchData")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
            {m.supplierSummary.length > 0 && <SupplierMixTotals m={m} />}
          </Table>
          {/* Daily detail (collapsible-style: always shown when ≤30 rows, hidden behind toggle otherwise) */}
          {m.dailyBreakdown.length > 0 && (
            <details className="group">
              <summary className="flex cursor-pointer list-none select-none items-center gap-2 border-t border-border/70 bg-muted/20 px-4 py-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted/40">
                <ChevronDown className="h-3.5 w-3.5 group-open:rotate-180 transition-transform" />
                {tNode("factory-production.perDayBreakdownRows", { count: m.dailyBreakdown.length })}
              </summary>
              <div className="px-4 pt-3">{daily.controls}</div>
              {daily.noMatches && (
                <p className="p-4 text-center text-sm text-muted-foreground">
                  {t("factory-production.noDailyRowsMatch")}
                </p>
              )}
              <div className="overflow-x-auto">
                <DataTable
                  columns={[
                    ...DATE_TO_KG_USED_COLUMNS,
                    !m.costsHidden && {
                      id: "cost",
                      header: t("factory-production.cost"),
                      numeric: true,
                      className: "text-sm text-muted-foreground",
                      cell: (r) => fmtUsd(r.totalCost ?? 0),
                    },
                  ]}
                  rows={daily.filteredRows}
                  rowKey={(_r, i) => i}
                />
              </div>
            </details>
          )}
        </div>
      )}
    </>
  );
}

function SupplierMixTotals({ m }: { m: ProductionComparisonModel }) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  const fmtUsd = useDisplayUsdFormatter();
  const costPerKgUsd = (cost: number, kg: number) => (kg > 0 ? fmtUsd(cost / kg, 4) : "—");
  return (
    <TableFooter>
      <TableRow className="border-t-2 border-blue-500/30 bg-blue-600/10 font-bold hover:bg-blue-600/15 dark:bg-blue-600/20 dark:hover:bg-blue-600/25">
        <TableCell className="text-blue-700 dark:text-blue-100">∑</TableCell>
        <TableCell className="whitespace-nowrap font-bold text-blue-700 dark:text-blue-100">
          {tNode("factory-production.totalSuppliers", { count: m.supplierSummary.length })}
        </TableCell>
        <TableCell className="text-end font-bold tabular-nums">
          {tNode("factory-production.kg10", { fmtKg: fmtKg(m.totalSupAKg) })}
        </TableCell>
        {!m.costsHidden && <TableCell className="text-end font-bold tabular-nums">{fmtUsd(m.totalSupACost)}</TableCell>}
        {!m.costsHidden && (
          <TableCell className="text-end font-bold tabular-nums">
            {costPerKgUsd(m.totalSupACost, m.totalSupAKg)}
          </TableCell>
        )}
        <TableCell className="text-end font-bold tabular-nums">
          {tNode("factory-production.kg10", { fmtKg: fmtKg(m.totalSupBKg) })}
        </TableCell>
        {!m.costsHidden && <TableCell className="text-end font-bold tabular-nums">{fmtUsd(m.totalSupBCost)}</TableCell>}
        {!m.costsHidden && (
          <TableCell className="text-end font-bold tabular-nums">
            {costPerKgUsd(m.totalSupBCost, m.totalSupBKg)}
          </TableCell>
        )}
        <TableCell className="text-end font-bold">
          <DiffCell value={m.totalSupKgDiff} fmt={(n) => (n > 0 ? "+" : "") + fmtKg(n) + " kg"} />
        </TableCell>
        {!m.costsHidden && (
          <TableCell className="text-end font-bold">
            <DiffCell value={m.totalSupCostDiff} fmt={(n) => (n > 0 ? "+" : "") + fmtUsd(Math.abs(n))} />
          </TableCell>
        )}
        <TableCell className="text-end font-bold tabular-nums">
          {m.totalSupBKg > 0 ? ((m.totalSupKgDiff / m.totalSupBKg) * 100).toFixed(1) + "%" : "—"}
        </TableCell>
        <TableCell className="text-end">
          <SupplierDailyTrend rows={m.supplierBreakdownA} increased={m.totalSupKgDiff >= 0} />
        </TableCell>
      </TableRow>
    </TableFooter>
  );
}
