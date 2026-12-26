import type { DaybookEntry } from "./types";
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import { daybookViewAmount, formatDaybookOriginal, formatDaybookViewAmount } from "./daybookViewMoney";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function DaybookRowMoney({ entry, projection }: { entry: DaybookEntry; projection?: UsdReportProjection }) {
  const { tNode } = useModuleTranslation(factoryBooksCatalog);
  return (
    <span className="whitespace-nowrap font-mono text-sm tabular-nums">
      {formatDaybookOriginal(entry.amountCurrency, entry.currencyCode)}
      {projection && normalizeAccountingCurrencyAlias(entry.currencyCode) !== projection.currencyCode && (
        <span className="block text-xs text-muted-foreground">
          {tNode("factory-books.view2", {
            daybookViewAmount: formatDaybookViewAmount(daybookViewAmount(entry, projection), projection),
          })}
        </span>
      )}
    </span>
  );
}
