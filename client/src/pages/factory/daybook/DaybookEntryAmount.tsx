import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import {
  daybookViewAmount,
  formatDaybookOriginal,
  formatDaybookViewAmount,
  type DaybookMoney,
} from "./daybookViewMoney";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

/** Read-only presentation. Always keep the original transaction amount visible. */
export function DaybookEntryAmount({ entry }: { entry: DaybookMoney }) {
  const { tNode } = useModuleTranslation(factoryBooksCatalog);
  const { selectedCurrency } = useCurrencyContext();
  const projection = useUsdReportProjection();
  const originalCode = normalizeAccountingCurrencyAlias(entry.currencyCode);
  const original = formatDaybookOriginal(entry.amountCurrency ?? "", originalCode);
  const sameCurrency = originalCode === selectedCurrency;
  const displayed = sameCurrency ? original : formatDaybookViewAmount(daybookViewAmount(entry, projection), projection);

  return (
    <div className="space-y-1">
      <p className="text-lg font-bold font-mono" data-testid="factory-daybook-view-amount">
        {displayed}
      </p>
      {!sameCurrency && (
        <p className="text-xs font-mono text-muted-foreground" data-testid="factory-daybook-original-amount">
          {tNode("factory-books.original", { original })}
        </p>
      )}
    </div>
  );
}
