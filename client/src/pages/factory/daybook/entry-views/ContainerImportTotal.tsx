import { formatMoneyDisplay, formatUsd } from "@/lib/moneyDisplay";
import { formatProjectedUsd, type UsdReportProjection } from "@/lib/usdReportProjection";
import type { resolveContainerImportTotals } from "./containerImportAmounts";

export function ContainerImportTotal({
  totals,
  projection,
}: {
  totals: ReturnType<typeof resolveContainerImportTotals>;
  projection: UsdReportProjection;
}) {
  const { currencyCode, native, bookedUsd } = totals;
  return (
    <>
      <div>
        {currencyCode === "USD" ? formatUsd(native, 0, 2) : formatMoneyDisplay(native, { currency: currencyCode })}
      </div>
      {currencyCode !== "USD" && bookedUsd !== null && (
        <div className="text-xs text-muted-foreground font-normal">{formatUsd(bookedUsd, 0, 2)}</div>
      )}
      {projection.currencyCode !== "USD" && projection.currencyCode !== currencyCode && bookedUsd !== null && (
        <div className="text-xs text-muted-foreground font-normal">
          View equivalent: {formatProjectedUsd(projection, bookedUsd, 0, 2)}
        </div>
      )}
      {currencyCode !== "USD" && bookedUsd === null && (
        <div className="text-xs text-muted-foreground font-normal">Historical USD amount unavailable</div>
      )}
    </>
  );
}
