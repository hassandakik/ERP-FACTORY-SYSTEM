import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { canSetDailyExchangeRate, openDailyRateEditor } from "@/lib/exchangeRateEditors";
import { DollarSign, Pencil } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { currencyCatalog } from "@/i18n/catalog/currency";

/** Toggle the currently selected company's base/display currency pair. */
export function CurrencyToggle() {
  const { t } = useModuleTranslation(currencyCatalog);
  const { selectedCurrency, toggleCurrency, baseCurrency, displayCurrency, exchangeRate, hasExchangeRate } =
    useCurrencyContext();
  const { data: currentUser } = useQuery(authenticatedUserQueryOptions());
  if (!displayCurrency || baseCurrency === displayCurrency) return null;
  const canChangeRate = canSetDailyExchangeRate(currentUser?.role, currentUser?.posViewOnly);

  const rateDescription =
    hasExchangeRate && exchangeRate
      ? t("currency.rate1", { baseCurrency, exchangeRate: exchangeRate.toLocaleString(), displayCurrency })
      : t("currency.noExchangeRateSet", { baseCurrency, displayCurrency });

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={toggleCurrency}
        className="font-mono text-xs"
        data-testid="button-currency-toggle"
        title={rateDescription}
        aria-label={t("currency.currencySwitch", {
          selectedCurrency,
          baseCurrency,
          displayCurrency,
        })}
      >
        <DollarSign className="h-3 w-3 me-1" />
        {selectedCurrency}
      </Button>
      {canChangeRate && (
        <Button
          variant="outline"
          size="sm"
          onClick={openDailyRateEditor}
          className="font-mono text-xs"
          data-testid="button-change-daily-rate"
          title={t("currency.changeTodaysRate", {
            baseCurrency,
            displayCurrency,
          })}
          aria-label={t("currency.changeTodaysExchange", {
            baseCurrency,
            displayCurrency,
          })}
        >
          <Pencil className="h-3 w-3 me-1" />
          {hasExchangeRate && exchangeRate ? exchangeRate.toLocaleString() : t("currency.rate")}
        </Button>
      )}
    </>
  );
}
