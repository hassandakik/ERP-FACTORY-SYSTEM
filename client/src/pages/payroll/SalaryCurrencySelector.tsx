import Decimal from "decimal.js";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatUsd } from "@/lib/moneyDisplay";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function SalaryCurrencySelector({
  currency,
  amount,
  onChange,
}: {
  currency: "USD" | "ZMW";
  rate?: string;
  amount: string;
  onChange: (currency: "USD" | "ZMW", rate: string | undefined, amount: string) => void;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const fx = useCurrencyContext();
  const available = fx.displayCurrency === "ZMW" && fx.baseCurrency === "USD";
  if (!available) return null;
  const currentRate =
    fx.hasExchangeRate && !fx.isLoadingRate && Number.isFinite(fx.exchangeRate) && Number(fx.exchangeRate) > 0
      ? String(fx.exchangeRate)
      : undefined;
  const lockedRate = currentRate;
  const validAmount = /^\d+(\.\d*)?$/.test(amount);
  const preview =
    lockedRate && validAmount
      ? currency === "ZMW"
        ? formatUsd(new Decimal(amount).div(lockedRate).toFixed(2))
        : "K" + new Decimal(amount).times(lockedRate).toFixed(2)
      : null;
  return (
    <div className="space-y-1">
      <Select
        value={currency}
        onValueChange={(value) => {
          const next = value === "ZMW" ? "ZMW" : "USD";
          if (next === currency || (next === "ZMW" && !currentRate)) return;
          const conversionRate = currentRate;
          const converted =
            validAmount && conversionRate
              ? (next === "ZMW"
                  ? new Decimal(amount).times(conversionRate)
                  : new Decimal(amount).div(conversionRate)
                ).toFixed(2)
              : "";
          onChange(next, next === "ZMW" ? currentRate : undefined, converted);
        }}
      >
        <SelectTrigger data-testid="select-monthly-salary-currency" aria-label={t("payroll.monthlySalaryCurrency")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="USD">{t("payroll.usdUsDollar")}</SelectItem>
          <SelectItem value="ZMW" disabled={!currentRate}>
            {t("payroll.zmwKwacha")}
          </SelectItem>
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        {lockedRate
          ? preview
            ? t("payroll.fxEquivalent", { rate: String(lockedRate), amount: preview })
            : t("payroll.fxRate", { rate: String(lockedRate) })
          : t("payroll.setApprovedExchange")}
        {currency === "ZMW" && ` ${t("payroll.kwachaSalaryStays")}`}
      </p>
      {currency === "ZMW" && !currentRate && <p className="text-xs text-destructive">{t("payroll.approvedRate")}</p>}
    </div>
  );
}
