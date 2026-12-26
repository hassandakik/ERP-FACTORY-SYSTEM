/** The per-container landed-cost breakdown popover used by the container cost report. */
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Info } from "lucide-react";
import type { ReportContainer } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

function ContainerCostBreakdown({
  container,
  formatAmount,
}: {
  container: ReportContainer;
  formatAmount: (value: number) => string;
}) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  const money = (value: string) => formatAmount(parseFloat(value || "0"));
  const breakdown = container.chargeBreakdown;
  const lines = [
    [t("analytics.goodsCost"), container.itemsTotal],
    [t("analytics.purchaseChargesFreightDocument"), container.chargesTotal],
    [t("analytics.purchaseGrandTotal2"), container.grandTotal],
    [t("analytics.duties"), breakdown.duties],
    [t("analytics.officeCharges"), breakdown.officeCharges],
    [t("analytics.transportFees"), breakdown.transportFees],
    [t("analytics.transferCharges"), breakdown.transferCharges],
    [
      container.linkedTrade ? t("analytics.recordedLocalReceiptCharges") : t("analytics.otherOffloadingCharges"),
      breakdown.additionalCharges,
    ],
    [t("analytics.offloadingExtrasTotal"), container.offloadingCharges],
  ] as const;
  return (
    <div className="space-y-2 text-sm">
      <div className="font-semibold">
        {tNode("analytics.containerCost", { containerNumber: container.containerNumber })}
      </div>
      <div className="space-y-1">
        {lines.map(([label, amount], index) => (
          <div
            key={label}
            className={`flex items-start justify-between gap-4 ${index === 2 || index === 8 ? "border-t pt-1 font-semibold" : ""}`}
          >
            <span className="text-muted-foreground">{label}</span>
            <span className="shrink-0 font-mono tabular-nums">{money(amount)}</span>
          </div>
        ))}
      </div>
      <div className="flex justify-between gap-4 border-t-2 pt-2 font-bold">
        <span>{t("analytics.totalContainerCost")}</span>
        <span className="font-mono tabular-nums">{money(container.totalContainerCost)}</span>
      </div>
    </div>
  );
}

export function CostBreakdownButton({
  container,
  formatAmount,
}: {
  container: ReportContainer;
  formatAmount: (value: number) => string;
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("analytics.viewCostBreakdown", { containerNumber: container.containerNumber })}
          className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
        >
          <span>{formatAmount(parseFloat(container.totalContainerCost || "0"))}</span>
          <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,350px)]">
        <ContainerCostBreakdown container={container} formatAmount={formatAmount} />
      </PopoverContent>
    </Popover>
  );
}
