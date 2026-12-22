import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./OffloadDetail.tsx
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatNumber } from "./OffloadDetailChargeRow";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { type OffloadDetailItemsAndCharges } from "./OffloadDetailItemsAndCharges";

export function OffloadGrandSummary({
  offload,
  copy,
  itemsTotal,
  navigate,
}: Pick<Parameters<typeof OffloadDetailItemsAndCharges>[0], "offload" | "copy" | "itemsTotal" | "navigate">) {
  const formatAmount = useCompactDisplayUsdFormatter();
  return (
    <div className="border rounded-md p-4 flex items-center justify-between bg-muted/20">
      <div>
        <p className="text-sm text-muted-foreground">{copy.originalGrand}</p>
        <p className="text-2xl font-semibold font-mono mt-0.5">
          {formatAmount(Number(offload.postedLandedValue ?? itemsTotal))}
        </p>
        {offload.linkedReceipt &&
          offload.liveLandedValue != null &&
          Math.abs(Number(offload.liveLandedValue) - itemsTotal) >= 0.005 && (
            <p className="mt-2 text-sm">Current landed total: {formatAmount(Number(offload.liveLandedValue))}</p>
          )}
      </div>
      <Button
        variant="outline"
        onClick={() => navigate(`/containers/${offload.containerId}`)}
        data-testid="button-goto-container"
      >
        <ExternalLink className="w-4 h-4 me-2" />
        Open Container
      </Button>
    </div>
  );
}

export function OffloadChargeSummaryRows({
  offload,
  displayOffloadTotal,
  formatAmount,
}: Pick<Parameters<typeof OffloadDetailItemsAndCharges>[0], "offload" | "displayOffloadTotal"> & {
  formatAmount: ReturnType<typeof useCompactDisplayUsdFormatter>;
}) {
  return (
    <>
      <tr className="bg-muted/30 font-semibold border-t-2">
        <td className="p-3">{uiLabel("totalCharges")}</td>
        <td className="p-3 text-end font-mono">{formatAmount(displayOffloadTotal)}</td>
      </tr>
      <tr className="text-muted-foreground">
        <td className="p-3 text-sm">
          Cost / Bale&nbsp;
          <span className="font-mono text-xs text-muted-foreground">
            ({formatAmount(displayOffloadTotal)} ÷ {formatNumber(Number(offload.totalBales))} bales)
          </span>
        </td>
        <td className="p-3 text-end font-mono font-semibold text-warning-soft-foreground">
          {Number(offload.totalBales) > 0
            ? formatAmount(Math.round((displayOffloadTotal / Number(offload.totalBales)) * 100) / 100)
            : formatAmount(0)}{" "}
          / bale
        </td>
      </tr>
    </>
  );
}
