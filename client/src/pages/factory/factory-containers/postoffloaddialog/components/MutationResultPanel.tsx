/**
 * MutationResultPanel — extracted sub-component.
 *
 * Extracted from PostOffloadDialog.tsx during the Phase 4 god-file split.
 */
import { CheckCircle2 } from "lucide-react";
import { formatNumber } from "@/lib/format";
import type { MutationResult } from "../types";
import { formatUsd } from "@/lib/moneyDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";

export function MutationResultPanel({ result }: { result: MutationResult }) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const oldRate = result.supplierLockedRateBefore || result.supplierLockedRateOldExact;
  const newRate = result.supplierLockedRateAfter || result.supplierLockedRateNewExact;
  const supDelta = result.supplierInventoryValueDeltaUsd;
  const fraction =
    typeof result.remainingFraction === "number"
      ? result.remainingFraction
      : result.remainingFraction
        ? parseFloat(result.remainingFraction)
        : null;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 p-3 rounded-md bg-success-soft text-success-soft-foreground text-sm">
        <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
        <p className="font-semibold">{result.message}</p>
      </div>

      <div className="rounded-md border text-sm divide-y">
        <MetricSection />
        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 px-3 sm:grid-cols-3 sm:gap-2 [&>*]:min-w-0 [&>*]:wrap-anywhere [&>:first-child]:col-span-2 sm:[&>:first-child]:col-span-1 py-2">
          <span className="text-muted-foreground">{t("factory-containers.containerCostKgUsd")}</span>
          <span className="text-end font-mono">{formatUsd(result.oldContainerCostPerKgUsd, 6)}</span>
          <span className="text-end font-mono font-semibold text-success-soft-foreground">
            {formatUsd(result.newContainerCostPerKgUsd, 6)}
          </span>
        </div>
        {oldRate && (
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 px-3 sm:grid-cols-3 sm:gap-2 [&>*]:min-w-0 [&>*]:wrap-anywhere [&>:first-child]:col-span-2 sm:[&>:first-child]:col-span-1 py-2">
            <span className="text-muted-foreground">{t("factory-containers.supplierLockedRate")}</span>
            <span className="text-end font-mono">{formatUsd(parseFloat(oldRate), 8)}</span>
            <span className="text-end font-mono font-semibold">
              {newRate ? `${formatUsd(parseFloat(newRate), 8)}` : "—"}
            </span>
          </div>
        )}
        {supDelta && result.supplierRemainingKg != null && (
          <div className="px-3 py-2 bg-muted/30 text-xs text-muted-foreground space-y-0.5">
            <div className="flex justify-between">
              <span>{t("factory-containers.supplierRemaining")}</span>
              <span className="font-mono">
                {tNode("factory-containers.kg6", { supplierRemainingKg: formatNumber(result.supplierRemainingKg) })}
              </span>
            </div>
            <div className="flex justify-between">
              <span>{t("factory-containers.inventoryValueApplied")}</span>
              <span className="font-mono">{formatUsd(parseFloat(supDelta), 2)}</span>
            </div>
            {fraction != null && fraction < 0.9999 && result.fullContainerValueDeltaUsd && (
              <div className="mt-1 text-warning-soft-foreground">
                {tNode("factory-containers.onlyOfThisContainer", { value: (fraction * 100).toFixed(0) })}
              </div>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 px-3 sm:grid-cols-3 sm:gap-2 [&>*]:min-w-0 [&>*]:wrap-anywhere [&>:first-child]:col-span-2 sm:[&>:first-child]:col-span-1 py-2 text-muted-foreground">
          <span>{t("factory-containers.rawStockRowsUpdated")}</span>
          <span className="text-end">—</span>
          <span className="text-end font-mono">{result.rawStockRowsUpdated ?? 0}</span>
        </div>
        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 px-3 sm:grid-cols-3 sm:gap-2 [&>*]:min-w-0 [&>*]:wrap-anywhere [&>:first-child]:col-span-2 sm:[&>:first-child]:col-span-1 py-2 text-muted-foreground">
          <span>{t("factory-containers.balesUpdated")}</span>
          <span className="text-end">—</span>
          <span className="text-end font-mono">{result.affectedBalesCount}</span>
        </div>
      </div>

      {result.affectedBatches.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">{t("factory-containers.affectedMixBatches")}</p>
          <div className="border rounded-md divide-y text-sm">
            <div className="grid grid-cols-3 gap-x-2 gap-y-0.5 px-3 sm:grid-cols-[2fr_1fr_1fr_1fr] sm:gap-2 [&>*]:min-w-0 [&>*]:wrap-anywhere [&>:first-child]:col-span-3 sm:[&>:first-child]:col-span-1 py-1.5 text-xs text-muted-foreground font-medium bg-muted/30">
              <span>{t("factory-containers.batch")}</span>
              <span className="text-end">{t("factory-containers.oldCostKg")}</span>
              <span className="text-end">{t("factory-containers.newCostKg")}</span>
              <span className="text-end">{t("factory-containers.wtFromContainer")}</span>
            </div>
            {result.affectedBatches.map((b) => (
              <div
                key={b.batchId}
                className="grid grid-cols-3 gap-x-2 gap-y-0.5 px-3 sm:grid-cols-[2fr_1fr_1fr_1fr] sm:gap-2 [&>*]:min-w-0 [&>*]:wrap-anywhere [&>:first-child]:col-span-3 sm:[&>:first-child]:col-span-1 py-2 items-center"
              >
                <span className="font-mono font-medium flex items-center gap-1.5 flex-wrap">
                  {b.batchCode}
                  {b.wasCompleted && (
                    <span className="text-xs bg-warning-soft text-warning-soft-foreground px-1.5 py-0.5 rounded-sm whitespace-nowrap">
                      {t("factory-containers.completed")}
                    </span>
                  )}
                </span>
                <span className="text-end font-mono text-muted-foreground">{formatUsd(b.oldCostPerKg, 4)}</span>
                <span className="text-end font-mono font-semibold">{formatUsd(b.newCostPerKg, 4)}</span>
                <span className="text-end font-mono text-muted-foreground">
                  {tNode("factory-containers.kg7", { weightKgFromContainer: formatNumber(b.weightKgFromContainer) })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function MetricSection() {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 px-3 sm:grid-cols-3 sm:gap-2 [&>*]:min-w-0 [&>*]:wrap-anywhere [&>:first-child]:col-span-2 sm:[&>:first-child]:col-span-1 py-1.5 text-xs text-muted-foreground font-medium bg-muted/30">
      <span>{t("factory-containers.metric")}</span>
      <span className="text-end">{t("factory-containers.previous")}</span>
      <span className="text-end">{t("factory-containers.new")}</span>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
