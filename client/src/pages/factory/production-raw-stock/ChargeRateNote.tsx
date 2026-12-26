import { NumericInput } from "@/components/ui/numeric-input";
import { formatNumber } from "@/lib/formatNumber";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

/** The exchange rate of a non-USD offload charge, with a box to type it in when it could not be loaded. */
export function ChargeRateNote({
  currency,
  rate,
  loading,
  manual,
  onRateChange,
  label,
  posting = "",
}: {
  currency: string;
  rate: string;
  loading: boolean;
  /** The rate could not be loaded, so the user types it. */
  manual: boolean;
  onRateChange: (rate: string) => void;
  /** Names the box for assistive technology. */
  label: string;
  posting?: string;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  if (currency === "USD") return null;
  if (loading) return <p className="text-xs text-muted-foreground">{t("factory-raw.fetchingCurrentExchangeRate")}</p>;
  if (!manual) {
    return (
      <p className="text-xs text-muted-foreground">
        {t("factory-raw.t1Usd", {
          currency: String(currency),
          rate: String(formatNumber(parseFloat(rate) || 0)),
          posting: String(posting),
        })}
      </p>
    );
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 text-xs">
        <span>1 {currency} =</span>
        <NumericInput
          step="any"
          min="0"
          value={rate}
          onChange={(event) => onRateChange(event.target.value)}
          placeholder={t("factory-raw.rate")}
          aria-label={label}
          className="h-8 w-28"
        />
        <span>USD</span>
      </div>
      <p className="text-xs text-destructive-soft-foreground">{t("factory-raw.theExchangeRateCould")}</p>
    </div>
  );
}
