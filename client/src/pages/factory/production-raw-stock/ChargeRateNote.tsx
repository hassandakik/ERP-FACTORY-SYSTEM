import { NumericInput } from "@/components/ui/numeric-input";
import { formatNumber } from "@/lib/formatNumber";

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
  if (currency === "USD") return null;
  if (loading) return <p className="text-xs text-muted-foreground">Fetching current exchange rate…</p>;
  if (!manual) {
    return (
      <p className="text-xs text-muted-foreground">
        {`1 ${currency} = ${formatNumber(parseFloat(rate) || 0)} USD${posting}`}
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
          placeholder="Rate"
          aria-label={label}
          className="h-8 w-28"
        />
        <span>USD</span>
      </div>
      <p className="text-xs text-destructive-soft-foreground">
        The exchange rate could not be loaded. Type it to convert this charge to USD.
      </p>
    </div>
  );
}
