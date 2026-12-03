import Decimal from "decimal.js";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function SalaryCurrencySelector({ currency, rate, amount, onChange }: {
  currency: "USD" | "ZMW";
  rate?: string;
  amount: string;
  onChange: (currency: "USD" | "ZMW", rate: string | undefined, amount: string) => void;
}) {
  const fx = useCurrencyContext();
  const available = fx.displayCurrency === "ZMW" && fx.baseCurrency === "USD";
  if (!available) return null;
  const currentRate = fx.hasExchangeRate && !fx.isLoadingRate && Number.isFinite(fx.exchangeRate) && Number(fx.exchangeRate) > 0
    ? String(fx.exchangeRate) : undefined;
  const lockedRate = currency === "ZMW" ? rate : currentRate;
  const validAmount = /^\d+(\.\d*)?$/.test(amount);
  const preview = lockedRate && validAmount
    ? (currency === "ZMW" ? "$" + new Decimal(amount).div(lockedRate).toFixed(2)
      : "K" + new Decimal(amount).times(lockedRate).toFixed(2)) : null;
  return <div className="space-y-1">
    <Select value={currency} onValueChange={(value) => {
      const next = value === "ZMW" ? "ZMW" : "USD";
      if (next === currency || (next === "ZMW" && !currentRate)) return;
      const conversionRate = next === "ZMW" ? currentRate : rate;
      const converted = validAmount && conversionRate
        ? (next === "ZMW" ? new Decimal(amount).times(conversionRate) : new Decimal(amount).div(conversionRate)).toFixed(2)
        : "";
      onChange(next, next === "ZMW" ? currentRate : undefined, converted);
    }}>
      <SelectTrigger data-testid="select-monthly-salary-currency" aria-label="Monthly salary currency"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="USD">USD — US Dollar</SelectItem>
        <SelectItem value="ZMW" disabled={!currentRate}>ZMW — Kwacha</SelectItem>
      </SelectContent>
    </Select>
    <p className="text-xs text-muted-foreground">
      {lockedRate ? "1 USD = " + lockedRate + " ZMW" + (preview ? " · Equivalent: " + preview : "") : "Set an approved exchange rate to enter ZMW."}
      {currency === "ZMW" && " · Saved as USD for payroll."}
    </p>
    {currency === "ZMW" && currentRate !== rate && <p className="text-xs text-destructive">Rate changed or unavailable. Switch to USD and back to ZMW before saving.</p>}
  </div>;
}
