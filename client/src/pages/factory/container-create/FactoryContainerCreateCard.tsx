import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryContainerCreate.tsx
import { Info } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatNumber } from "@/lib/format";
import { useFactoryContainerCreateState } from "./useFactoryContainerCreateState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";

export function FactoryContainerCreateCard({
  commissionAmt2,
  commissionCcy,
  commissionFxRate,
  commissionFxRateDate,
  commissionFxRateLoading,
  currency,
  formData,
  fxRate,
  fxRateLoading,
  linkedBroker,
  ratePerKg,
  setCurrency,
  setFormData,
  setRatePerKg,
  setTotalKg,
  totalKg,
}: Pick<
  ReturnType<typeof useFactoryContainerCreateState>,
  | "commissionAmt2"
  | "commissionCcy"
  | "commissionFxRate"
  | "commissionFxRateDate"
  | "commissionFxRateLoading"
  | "currency"
  | "formData"
  | "fxRate"
  | "fxRateLoading"
  | "linkedBroker"
  | "ratePerKg"
  | "setCurrency"
  | "setFormData"
  | "setRatePerKg"
  | "setTotalKg"
  | "totalKg"
>) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const renderCommissionFxRateLoading = () => (
    <div className="text-xs text-muted-foreground -mt-1">
      {commissionFxRateLoading
        ? t("factory-containers.fetchingUsdRate", { commissionCcy: String(commissionCcy) })
        : parseFloat(commissionFxRate) > 0
          ? t("factory-containers.t1Usd", {
              commissionCcy: String(commissionCcy),
              commissionFxRate: String(
                parseFloat(commissionFxRate)
                  .toFixed(8)
                  .replace(/\.?0+$/, "")
              ),
              value: String(
                commissionCcy === currency.toUpperCase()
                  ? ` ${t("factory-containers.usingContainerRate")}`
                  : commissionFxRateDate
                    ? ` · ${commissionFxRateDate}`
                    : ""
              ),
            })
          : t("factory-containers.noUsdRateAvailable", { commissionCcy: String(commissionCcy) })}
    </div>
  );
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{t("factory-containers.moneyCommission")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <TotalKgSection totalKg={totalKg} setTotalKg={setTotalKg} ratePerKg={ratePerKg} setRatePerKg={setRatePerKg} />

        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
          <div>
            <Label>{t("factory-containers.currency")}</Label>
            <Select value={currency} onValueChange={(val) => setCurrency(val)}>
              <SelectTrigger aria-label={t("factory-containers.currency")} data-testid="select-container-currency">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="USD">USD</SelectItem>
                <SelectItem value="EUR">EUR</SelectItem>
                <SelectItem value="AUD">AUD</SelectItem>
                <SelectItem value="LBP">LBP</SelectItem>
                <SelectItem value="GBP">GBP</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {currency !== "USD" && (
          <div className="text-xs text-muted-foreground">
            {fxRateLoading
              ? t("factory-containers.fetchingCurrentExchangeRate")
              : parseFloat(fxRate) > 0
                ? t("factory-containers.t1UsdAutoRate", {
                    currency: String(currency),
                    fxRate: String(formatNumber(parseFloat(fxRate))),
                  })
                : t("factory-containers.exchangeRateUnavailableCosts")}
          </div>
        )}

        <Separator />

        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
          <div>
            <Label>{t("factory-containers.commissionAmount")}</Label>
            <NumericInput
              value={formData.commissionAmount}
              onChange={(e) => setFormData({ ...formData, commissionAmount: e.target.value })}
              placeholder="0.00"
              data-testid="input-container-commission"
            />
          </div>
          <div>
            <Label>{t("factory-containers.commissionCurrency")}</Label>
            <Select
              value={formData.commissionCurrencyCode}
              onValueChange={(val) => setFormData({ ...formData, commissionCurrencyCode: val })}
            >
              <SelectTrigger
                aria-label={t("factory-containers.commissionCurrency")}
                data-testid="select-commission-currency"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="USD">USD</SelectItem>
                <SelectItem value="EUR">EUR</SelectItem>
                <SelectItem value="AUD">AUD</SelectItem>
                <SelectItem value="GBP">GBP</SelectItem>
                <SelectItem value="LBP">LBP</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {commissionAmt2 > 0 && commissionCcy !== "USD" && renderCommissionFxRateLoading()}

        <div>
          <Label>
            {t("factory-containers.commissionNotes")}{" "}
            <span className="text-muted-foreground text-xs font-normal">{t("factory-containers.optional")}</span>
          </Label>
          <Input
            value={formData.commissionNotes}
            onChange={(e) => setFormData({ ...formData, commissionNotes: e.target.value })}
            placeholder={t("factory-containers.eGCommissionFor")}
            data-testid="input-commission-notes"
          />
        </div>

        {linkedBroker && parseFloat(formData.commissionAmount || "0") > 0 && (
          <div className="rounded-md bg-muted/50 px-3 py-2 text-sm flex items-start gap-2 text-muted-foreground">
            <Info className="h-4 w-4 mt-0.5 shrink-0 text-brand-soft-foreground" />
            <span>
              {tNode("factory-containers.aCommissionAccountFor", {
                name: <strong className="text-foreground">{linkedBroker.name}</strong>,
              })}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function TotalKgSection({
  totalKg,
  setTotalKg,
  ratePerKg,
  setRatePerKg,
}: {
  totalKg: string;
  setTotalKg: Dispatch<SetStateAction<string>>;
  ratePerKg: string;
  setRatePerKg: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
      <div>
        <Label>{t("factory-containers.totalKg")}</Label>
        <NumericInput
          value={totalKg}
          onChange={(e) => setTotalKg(e.target.value)}
          placeholder="0.000"
          data-testid="input-container-total-kg"
        />
      </div>
      <div>
        <Label>{t("factory-containers.ratePerKg")}</Label>
        <NumericInput
          value={ratePerKg}
          onChange={(e) => setRatePerKg(e.target.value)}
          placeholder="0.0000000"
          step="0.0000001"
          data-testid="input-container-rate"
        />
      </div>
    </div>
  );
}
