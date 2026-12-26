import { useState, useEffect, useRef } from "react";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { useCurrencyContext, Currency } from "@/contexts/CurrencyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { currencyCatalog } from "@/i18n/catalog/currency";

interface ExchangeRateInputProps {
  value: number | null;
  onChange: (canonicalRate: number | null) => void;
  selectedCurrency: Currency;
  disabled?: boolean;
  showLabel?: boolean;
  className?: string;
}

export function ExchangeRateInput({
  value,
  onChange,
  selectedCurrency,
  disabled = false,
  showLabel = true,
  className = "",
}: ExchangeRateInputProps) {
  const { exchangeRate: dailyRate, baseCurrency } = useCurrencyContext();
  const rateLabel = selectedCurrency === baseCurrency ? baseCurrency : selectedCurrency;

  const [inputValue, setInputValue] = useState<string>("");
  const hasUserModified = useRef(false);
  const isInitialized = useRef(false);

  useEffect(() => {
    // Do not keep an input initialized with Mali's CFA rate when moving to
    // Zambia. The active company rate is obtained separately by the context.
    isInitialized.current = false;
    hasUserModified.current = false;
    setInputValue("");
  }, [baseCurrency, rateLabel]);

  useEffect(() => {
    if (!isInitialized.current && !hasUserModified.current) {
      if (value !== null && value > 0) {
        setInputValue(value.toString());
        isInitialized.current = true;
      } else if (dailyRate && dailyRate > 0) {
        setInputValue(dailyRate.toString());
        onChange(dailyRate);
        isInitialized.current = true;
      }
    }
  }, [dailyRate, onChange, value]);

  useEffect(() => {
    if (value !== null && value > 0 && !hasUserModified.current) {
      setInputValue(value.toString());
    }
  }, [value]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setInputValue(raw);
    hasUserModified.current = true;

    if (raw === "" || raw === ".") {
      onChange(null);
      return;
    }

    const numValue = Number(raw);
    if (!Number.isFinite(numValue) || numValue <= 0) {
      onChange(null);
      return;
    }

    onChange(numValue);
  };

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {showLabel && <Label className="text-xs text-muted-foreground whitespace-nowrap">1 {baseCurrency} =</Label>}
      <ExchangeRateField
        inputValue={inputValue}
        handleInputChange={handleInputChange}
        disabled={disabled}
        dailyRate={dailyRate}
      />
      {showLabel && <span className="text-xs text-muted-foreground">{rateLabel}</span>}
    </div>
  );
}

function ExchangeRateField({
  inputValue,
  handleInputChange,
  disabled,
  dailyRate,
}: {
  inputValue: string;
  handleInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  disabled: boolean;
  dailyRate: number | null;
}) {
  const { t } = useModuleTranslation(currencyCatalog);
  return (
    <NumericInput
      value={inputValue}
      onChange={handleInputChange}
      disabled={disabled}
      className="w-24 text-end"
      placeholder={dailyRate?.toString() || t("currency.rate")}
      step="any"
      min="0"
      data-testid="input-exchange-rate"
    />
  );
}
