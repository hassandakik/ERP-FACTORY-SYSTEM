import { useEffect, useState } from "react";
import Decimal from "decimal.js";
import { useZmwVoucherRate } from "@/hooks/useZmwVoucherRate";
import { useCompany } from "@/contexts/CompanyContext";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { formatUsd } from "@/lib/moneyDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export type PayrollPaymentFx = { currency?: "USD" | "ZMW"; exchangeRate?: string };
export function usePayrollPaymentCurrency(date: string | undefined, open: boolean) {
  const { selectedCompany } = useCompany();
  const dated = useZmwVoucherRate(open ? date : undefined);
  const [choice, setChoice] = useState<"USD" | "ZMW">("USD");
  useEffect(() => {
    setChoice("USD");
  }, [selectedCompany?.id, open]);
  const currency = dated.isZmw ? choice : "USD";
  return {
    currency,
    setChoice,
    available: dated.isZmw,
    rate: dated.rate,
    blocked: currency === "ZMW" && dated.rate == null,
    payload: {
      currency,
      ...(currency === "ZMW" && dated.rate != null ? { exchangeRate: String(dated.rate) } : {}),
    } as PayrollPaymentFx,
  };
}
export function PayrollCurrencyControl({
  fx,
  amount,
  input,
}: {
  fx: ReturnType<typeof usePayrollPaymentCurrency>;
  amount: number | string;
  input: "usd" | "native";
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  if (!fx.available) return null;
  const n = Number(amount);
  const preview =
    fx.currency === "ZMW" && fx.rate != null && Number.isFinite(n)
      ? input === "usd"
        ? new Decimal(n).times(fx.rate).toFixed(2) + " ZMW"
        : formatUsd(new Decimal(n).div(fx.rate).toFixed(2))
      : null;
  return (
    <div className="space-y-2">
      <Label>{t("payroll.paymentCurrency")}</Label>
      <Select value={fx.currency} onValueChange={(v) => fx.setChoice(v === "ZMW" ? "ZMW" : "USD")}>
        <SelectTrigger aria-label={t("payroll.paymentCurrency")} data-testid="select-payroll-currency">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="USD">{t("payroll.usdUsDollar")}</SelectItem>
          <SelectItem value="ZMW">{t("payroll.zmwKwacha")}</SelectItem>
        </SelectContent>
      </Select>
      {fx.currency === "ZMW" && (
        <p className="text-sm text-muted-foreground">
          {fx.blocked
            ? t("payroll.approvedExchangeRateUnavailable")
            : preview
              ? t(input === "usd" ? "payroll.fxCashPaid" : "payroll.fxUsdEquivalent", {
                  rate: String(fx.rate),
                  amount: preview,
                })
              : t("payroll.fxRate", { rate: String(fx.rate) })}
        </p>
      )}
    </div>
  );
}
