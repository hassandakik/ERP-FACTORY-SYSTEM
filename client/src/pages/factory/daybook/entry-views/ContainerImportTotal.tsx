import { formatMoneyDisplay, formatUsd } from "@/lib/moneyDisplay";
import { formatProjectedUsd, type UsdReportProjection } from "@/lib/usdReportProjection";
import type { resolveContainerImportTotals } from "./containerImportAmounts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function ContainerImportTotal({
  totals,
  projection,
}: {
  totals: ReturnType<typeof resolveContainerImportTotals>;
  projection: UsdReportProjection;
}) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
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
          {tNode("factory-books.viewEquivalent", { projection: formatProjectedUsd(projection, bookedUsd, 0, 2) })}
        </div>
      )}
      {currencyCode !== "USD" && bookedUsd === null && (
        <div className="text-xs text-muted-foreground font-normal">
          {t("factory-books.historicalUsdAmountUnavailable")}
        </div>
      )}
    </>
  );
}
