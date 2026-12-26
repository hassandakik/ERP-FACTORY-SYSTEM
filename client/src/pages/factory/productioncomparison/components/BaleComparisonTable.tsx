import type { ProductionComparisonModel } from "../useProductionComparisonModel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { fmtKg, fmtNum } from "../utils";
import { DiffCell } from "./DiffCell";
import { WorkerSummaryHover } from "./WorkerSummaryHover";
import { useProductionArticleColumnRules } from "../productionComparisonColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";

export function BaleComparisonTable({ m }: { m: ProductionComparisonModel }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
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
          <div
            className={cn(
              "overflow-hidden",
              !m.comparisonCards.cards && "rounded-2xl border border-border/70 bg-card shadow-sm"
            )}
          >
            <div className="overflow-x-auto">
              <table
                className="w-full border-collapse text-sm"
                {...m.comparisonCards.tableProps}
                data-testid="table-production-comparison"
              >
                <thead>
                  {/* Group row */}
                  <tr className="border-b border-border bg-blue-500/[0.055] dark:bg-[hsl(var(--factory-hue)_48%_16%)]">
                    <th
                      rowSpan={2}
                      className="px-4 py-3 text-start text-xs font-bold uppercase tracking-wider text-muted-foreground min-w-[200px] border-e border-border/50 align-bottom"
                    >
                      {t("factory-production.product")}
                    </th>
                    <th
                      rowSpan={2}
                      className="px-3 py-3 text-end text-xs font-bold uppercase tracking-wider text-muted-foreground border-e border-border/50 align-bottom min-w-[180px]"
                    >
                      {t("factory-production.productArabic")}
                    </th>
                    <th
                      rowSpan={2}
                      className="px-3 py-3 text-start text-xs font-bold uppercase tracking-wider text-muted-foreground border-e border-border/50 align-bottom"
                    >
                      {t("factory-production.category")}
                    </th>
                    <th
                      rowSpan={2}
                      className="px-3 py-3 text-start text-xs font-bold uppercase tracking-wider text-muted-foreground border-e border-border/50 align-bottom"
                    >
                      {t("factory-production.grade")}
                    </th>
                    <th
                      rowSpan={2}
                      className="px-3 py-3 text-start text-xs font-bold uppercase tracking-wider text-muted-foreground border-e border-border/50 align-bottom min-w-[100px]"
                    >
                      {t("factory-production.workers2")}
                    </th>
                    <th
                      colSpan={3}
                      className="px-4 py-2 text-center text-xs font-bold uppercase tracking-widest text-blue-600 dark:text-blue-400 border-b border-border/50 border-e border-border/50"
                    >
                      {t("factory-production.quantityBales")}
                    </th>
                    <th
                      colSpan={3}
                      className="px-4 py-2 text-center text-xs font-bold uppercase tracking-widest text-violet-600 dark:text-violet-400 border-b border-border/50"
                    >
                      {t("factory-production.weightKg2")}
                    </th>
                  </tr>
                  {/* Sub-header row */}
                  <tr className="border-b border-border bg-violet-500/[0.035] dark:bg-[hsl(var(--factory-hue)_47%_15%)]">
                    <th className="px-4 py-2 text-end text-xs font-semibold text-foreground whitespace-nowrap">
                      {m.labelA}
                    </th>
                    <th className="px-4 py-2 text-end text-xs font-medium text-muted-foreground whitespace-nowrap">
                      {m.labelB}
                    </th>
                    <th className="px-4 py-2 text-end text-xs font-semibold text-foreground border-e border-border/50">
                      {t("factory-production.diff")}
                    </th>
                    <th className="px-4 py-2 text-end text-xs font-semibold text-foreground whitespace-nowrap">
                      {m.labelA}
                    </th>
                    <th className="px-4 py-2 text-end text-xs font-medium text-muted-foreground whitespace-nowrap">
                      {m.labelB}
                    </th>
                    <th className="px-4 py-2 text-end text-xs font-semibold text-foreground">
                      {t("factory-production.diff")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rules.filteredRows.map((row, idx) => {
                    const qDiff = row.aQty - row.bQty;
                    const kDiff = row.aKg - row.bKg;
                    const workerSummary = m.workerSummaryByArticle.get(row.articleCode) ?? [];
                    const arabicName = m.arabicNameByArticle.get(row.articleCode.trim().toUpperCase()) ?? "";
                    return (
                      <tr
                        key={row.articleCode}
                        className={cn(
                          "border-b border-border/30 hover:bg-accent/40 transition-colors",
                          idx % 2 === 1 && "bg-muted/10"
                        )}
                      >
                        <td className="px-4 py-2.5 border-e border-border/30">
                          <span className="font-medium text-sm leading-snug">{row.productName || row.articleCode}</span>
                        </td>
                        <td className="px-3 py-2.5 text-sm text-end border-e border-border/30 min-w-[180px]" dir="rtl">
                          <span className={arabicName ? "font-medium" : "text-muted-foreground"}>
                            {arabicName || "—"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-sm text-muted-foreground border-e border-border/30">
                          {row.categoryName || "—"}
                        </td>
                        <td className="px-3 py-2.5 border-e border-border/30">
                          {row.grade !== "—" ? (
                            <Badge variant="secondary" className="text-xs font-semibold px-2">
                              {row.grade}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 border-e border-border/30">
                          <WorkerSummaryHover workers={workerSummary} labelA={m.labelA} labelB={m.labelB} />
                        </td>
                        <td className="px-4 py-2.5 text-end tabular-nums font-semibold text-foreground">
                          {fmtNum(row.aQty)}
                        </td>
                        <td className="px-4 py-2.5 text-end tabular-nums text-muted-foreground">{fmtNum(row.bQty)}</td>
                        <td className="px-4 py-2.5 text-end border-e border-border/30">
                          <DiffCell value={qDiff} fmt={(n) => (n > 0 ? "+" : "") + fmtNum(n)} />
                        </td>
                        <td className="px-4 py-2.5 text-end tabular-nums font-semibold text-foreground">
                          {fmtKg(row.aKg)}
                        </td>
                        <td className="px-4 py-2.5 text-end tabular-nums text-muted-foreground">{fmtKg(row.bKg)}</td>
                        <td className="px-4 py-2.5 text-end">
                          <DiffCell value={kDiff} fmt={(n) => (n > 0 ? "+" : "") + fmtKg(n)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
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
