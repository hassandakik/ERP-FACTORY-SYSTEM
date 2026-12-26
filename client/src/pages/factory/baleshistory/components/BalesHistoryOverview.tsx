/**
 * BalesHistoryOverview — extracted presentational sub-component (inventory
 * overview card + date stats strip). Read-only: no business writes.
 *
 * Extracted from BalesHistory.tsx during the god-file split.
 */
import { Boxes, Download, PackageCheck, Shirt, Trash2, Weight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatLabelNum } from "@/lib/labelHtml";
import type { useBalesHistoryModel } from "../useBalesHistoryModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

type Model = ReturnType<typeof useBalesHistoryModel>;

export function BalesHistoryOverview({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const {
    setShowExportDialog,
    setDateFilter,
    totalWeight,
    totalBales,
    todayStr,
    summaryDate,
    regularQty,
    regularKg,
    garbageQty,
    garbageKg,
    wipersQty,
    wipersKg,
  } = model;

  return (
    <>
      {/* ── Inventory overview: counts still come directly from the existing model ── */}
      {/* The page title lives in BalesHistory's PageHeader (standalone) or the Bales hub header. */}
      <div className="bales-modern-summary-card">
        <div className="bales-modern-actions">
          <div className="bales-modern-kpi">
            <span className="bales-modern-kpi-icon">
              <Boxes className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <BalesSection totalBales={totalBales} />
              <div className="bales-modern-kpi-caption">{t("factory-stock.bales2")}</div>
            </div>
          </div>
          <div className="bales-modern-kpi">
            <span className="bales-modern-kpi-icon weight">
              <Weight className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <Badge
                variant="outline"
                data-testid="badge-total-weight"
                className="bales-modern-kpi-value border-0 bg-transparent px-0 py-0 text-foreground shadow-none"
              >
                {tNode("factory-stock.kg6", { totalWeight: formatLabelNum(totalWeight) })}
              </Badge>
              <div className="bales-modern-kpi-caption">{t("factory-stock.totalWeight")}</div>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="bales-modern-export"
            onClick={() => setShowExportDialog(true)}
            data-testid="button-export-stock-register"
          >
            <Download className="h-3.5 w-3.5 me-1.5" />
            {t("factory-stock.exportRegister")}
          </Button>
        </div>
      </div>

      {/* ── Date stats strip ── */}
      <div className="bales-modern-date-strip">
        <Input
          type="date"
          value={summaryDate}
          onChange={(e) => setDateFilter(e.target.value || todayStr)}
          className="h-8 w-36 text-xs"
          data-testid="input-summary-date"
          aria-label={t("factory-stock.baleSummaryDate")}
        />
        <div className="bales-modern-stat">
          <span className="bales-modern-stat-icon stock">
            <PackageCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="bales-modern-stat-label">{t("factory-stock.inStock")}</span>
          <span className="bales-modern-stat-value" data-testid="text-today-qty">
            {regularQty}
          </span>
          <span className="bales-modern-stat-unit" data-testid="text-today-kg">
            {tNode("factory-stock.kg7", { regularKg: formatLabelNum(regularKg) })}
          </span>
        </div>
        <div className="bales-modern-stat">
          <span className="bales-modern-stat-icon garbage">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="bales-modern-stat-label">{t("factory-stock.garbage")}</span>
          <span className="bales-modern-stat-value" data-testid="text-today-garbage-qty">
            {garbageQty}
          </span>
          <span className="bales-modern-stat-unit" data-testid="text-today-garbage-kg">
            {tNode("factory-stock.kg8", { garbageKg: formatLabelNum(garbageKg) })}
          </span>
        </div>
        <div className="bales-modern-stat">
          <span className="bales-modern-stat-icon wipers">
            <Shirt className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="bales-modern-stat-label">{t("factory-stock.wipers")}</span>
          <span className="bales-modern-stat-value" data-testid="text-today-wipers-qty">
            {wipersQty}
          </span>
          <span className="bales-modern-stat-unit" data-testid="text-today-wipers-kg">
            {tNode("factory-stock.kg9", { wipersKg: formatLabelNum(wipersKg) })}
          </span>
        </div>
      </div>
    </>
  );
}

function BalesSection({ totalBales }: { totalBales: number }) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <Badge
      variant="secondary"
      data-testid="badge-total-bales"
      className="bales-modern-kpi-value border-0 bg-transparent px-0 py-0 text-foreground shadow-none"
    >
      {tNode("factory-stock.bales4", { totalBales })}
    </Badge>
  );
}
