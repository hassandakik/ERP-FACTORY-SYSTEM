/**
 * BalesHistoryOverview — extracted presentational sub-component (inventory
 * overview card + date stats strip). Read-only: no business writes.
 *
 * Extracted from BalesHistory.tsx during the god-file split.
 */
import type { ReactNode } from "react";
import { Boxes, Download, PackageCheck, Shirt, Trash2, Weight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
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
      <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border bg-card p-3 shadow-xs sm:gap-6 sm:p-4">
        <StockTotal
          icon={<Boxes className="h-4 w-4" aria-hidden="true" />}
          caption={t("factory-stock.bales2")}
          testId="badge-total-bales"
        >
          {tNode("factory-stock.bales4", { totalBales })}
        </StockTotal>
        <StockTotal
          icon={<Weight className="h-4 w-4" aria-hidden="true" />}
          caption={t("factory-stock.totalWeight")}
          testId="badge-total-weight"
        >
          {tNode("factory-stock.kg6", { totalWeight: formatLabelNum(totalWeight) })}
        </StockTotal>
        <Button
          size="sm"
          className="max-sm:w-full"
          onClick={() => setShowExportDialog(true)}
          data-testid="button-export-stock-register"
        >
          <Download className="h-3.5 w-3.5 me-1.5" />
          {t("factory-stock.exportRegister")}
        </Button>
      </div>

      {/* ── Date stats strip ── */}
      <div className="grid min-w-0 items-center gap-3 rounded-xl border bg-card px-3 py-2 shadow-xs sm:flex sm:flex-wrap sm:gap-5 sm:px-4">
        <Input
          type="date"
          value={summaryDate}
          onChange={(e) => setDateFilter(e.target.value || todayStr)}
          className="h-8 w-36 text-xs max-sm:h-11 max-sm:w-full max-sm:text-base dark:[color-scheme:dark]"
          data-testid="input-summary-date"
          aria-label={t("factory-stock.baleSummaryDate")}
        />
        <DayStat
          icon={<PackageCheck className="h-4 w-4" aria-hidden="true" />}
          tone="bg-success-soft text-success-soft-foreground"
          label={t("factory-stock.inStock")}
          testId="text-today"
          quantity={regularQty}
          weight={tNode("factory-stock.kg7", { regularKg: formatLabelNum(regularKg) })}
        />
        <DayStat
          icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
          tone="bg-destructive-soft text-destructive-soft-foreground"
          label={t("factory-stock.garbage")}
          testId="text-today-garbage"
          quantity={garbageQty}
          weight={tNode("factory-stock.kg8", { garbageKg: formatLabelNum(garbageKg) })}
        />
        <DayStat
          icon={<Shirt className="h-4 w-4" aria-hidden="true" />}
          tone="bg-warning-soft text-warning-soft-foreground"
          label={t("factory-stock.wipers")}
          testId="text-today-wipers"
          quantity={wipersQty}
          weight={tNode("factory-stock.kg9", { wipersKg: formatLabelNum(wipersKg) })}
        />
      </div>
    </>
  );
}

/** One of the two all-stock totals: an icon, the figure and what it counts. */
function StockTotal(props: { icon: ReactNode; caption: string; testId: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-soft-foreground">
        {props.icon}
      </span>
      <div>
        <div className="text-lg font-bold leading-tight tabular-nums" data-testid={props.testId}>
          {props.children}
        </div>
        <div className="text-xs text-muted-foreground">{props.caption}</div>
      </div>
    </div>
  );
}

/** Bales and weight of one kind of stock on the chosen day. */
function DayStat(props: {
  icon: ReactNode;
  tone: string;
  label: string;
  testId: string;
  quantity: number;
  weight: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", props.tone)}>{props.icon}</span>
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground max-sm:flex-1">
        {props.label}
      </span>
      <span className="font-bold tabular-nums" data-testid={`${props.testId}-qty`}>
        {props.quantity}
      </span>
      <span className="whitespace-nowrap text-xs text-muted-foreground tabular-nums" data-testid={`${props.testId}-kg`}>
        {props.weight}
      </span>
    </div>
  );
}
