import type { DaybookEntry } from "./types";
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import { daybookViewAmount, formatDaybookOriginal, formatDaybookViewAmount } from "./daybookViewMoney";

export function DaybookRowMoney({ entry, projection }: { entry: DaybookEntry; projection?: UsdReportProjection }) {
  return (
    <span className="whitespace-nowrap font-mono text-sm tabular-nums">
      {formatDaybookOriginal(entry.amountCurrency, entry.currencyCode)}
      {projection &&
        normalizeAccountingCurrencyAlias(entry.currencyCode) !== projection.currencyCode && (
          <span className="block text-xs text-muted-foreground">
            View:{" "}
            {formatDaybookViewAmount(daybookViewAmount(entry, projection), projection)}
          </span>
        )}
    </span>
  );
}
