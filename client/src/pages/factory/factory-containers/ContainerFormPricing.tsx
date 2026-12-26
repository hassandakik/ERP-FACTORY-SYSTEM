import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./ContainerFormBody.tsx
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatNumber } from "@/lib/formatNumber";
import type { ContainerFormBodyProps } from "./ContainerFormBody";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  factoryContainersCatalog,
  factoryContainersText,
  FactoryContainersMessage,
} from "@/i18n/catalog/factory-containers";

export function ContainerFormPricing({
  formData,
  setFormData,
  fxRate,
  currency,
  setCurrency,
  fxRateSource,
  fxEffectiveDate,
  setFxRateSource,
  setFxRate,
  fxIsSuggestion,
  ledgerAccounts,
}: {
  formData: ContainerFormBodyProps["formData"];
  setFormData: ContainerFormBodyProps["setFormData"];
  fxRate: ContainerFormBodyProps["fxRate"];
  currency: ContainerFormBodyProps["currency"];
  setCurrency: ContainerFormBodyProps["setCurrency"];
  fxRateSource: ContainerFormBodyProps["fxRateSource"];
  fxEffectiveDate: ContainerFormBodyProps["fxEffectiveDate"];
  setFxRateSource: ContainerFormBodyProps["setFxRateSource"];
  setFxRate: ContainerFormBodyProps["setFxRate"];
  fxIsSuggestion: ContainerFormBodyProps["fxIsSuggestion"];
  ledgerAccounts: ContainerFormBodyProps["ledgerAccounts"];
}) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <p className="text-sm font-semibold">{t("factory-containers.moneyCommission")}</p>
        <Separator className="flex-1" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label>{t("factory-containers.totalKg")}</Label>
          <Input
            type="text"
            inputMode="decimal"
            value={formData.totalKg}
            onChange={(e) => setFormData((f) => ({ ...f, totalKg: e.target.value }))}
            placeholder="0.000"
            data-testid="input-container-total-kg"
          />
        </div>
        <div>
          <Label>{t("factory-containers.ratePerKg")}</Label>
          <Input
            type="text"
            inputMode="decimal"
            value={formData.ratePerKg}
            onChange={(e) => setFormData((f) => ({ ...f, ratePerKg: e.target.value }))}
            placeholder="0.0000000"
            data-testid="input-container-rate"
          />
        </div>
      </div>
      {(() => {
        const rate = parseFloat(formData.ratePerKg || "0");
        const kg = parseFloat(formData.totalKg || "0");
        if (!rate || !kg || isNaN(rate) || isNaN(kg)) return null;
        const total = rate * kg;
        const fx = parseFloat(fxRate || "0");
        const totalUsd = currency !== "USD" && fx > 0 ? total * fx : null;
        const SYMBOLS: Record<string, string> = { USD: "$", EUR: "€", AUD: "A$", GBP: "£", LBP: "LL" };
        const sym = SYMBOLS[currency] ?? currency + " ";
        return (
          <div
            className="rounded-md bg-muted/50 border px-3 py-2 text-sm space-y-0.5"
            data-testid="text-edit-container-value-preview"
          >
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">{t("factory-containers.estimatedTotalValue")}</span>
              <span className="font-semibold font-mono tabular-nums">
                {sym}
                {total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                {currency !== "USD" && (
                  <span className="text-xs text-muted-foreground font-normal ms-1"> {currency}</span>
                )}
                <span className="text-xs text-muted-foreground font-normal ms-1.5">
                  {tNode("factory-containers.kg3", {
                    rate: rate.toLocaleString("en-US", { maximumFractionDigits: 7 }),
                    kg: kg.toLocaleString("en-US", { maximumFractionDigits: 2 }),
                  })}
                </span>
              </span>
            </div>
            {totalUsd !== null && (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground text-xs">{t("factory-containers.inUsd")}</span>
                <span className="font-mono tabular-nums text-xs text-muted-foreground">
                  ${totalUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
                  <span className="ms-1.5 opacity-70">
                    ({sym}
                    {total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} × {fx} FX)
                  </span>
                </span>
              </div>
            )}
          </div>
        );
      })()}
      {renderCurrencyFields({
        currency,
        setCurrency,
        fxRateSource,
        fxEffectiveDate,
        setFxRateSource,
        fxRate,
        setFxRate,
      })}
      {currency !== "USD" && fxRateSource === "auto" && fxIsSuggestion && (
        <p className="text-xs text-warning-soft-foreground" data-testid="container-auto-fx-suggestion">
          {t("factory-containers.thisIsASuggested")}
        </p>
      )}
      {currency !== "USD" && fxRate && parseFloat(fxRate) > 0 && (
        <div className="text-sm text-muted-foreground">
          {tNode("factory-containers.t1Usd1Usd", {
            currency,
            fxRate: formatNumber(parseFloat(fxRate)),
            value: formatNumber(1 / parseFloat(fxRate)),
          })}
          {formData.ratePerKg && <RateKgUsdSection formData={formData} fxRate={fxRate} />}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label>{t("factory-containers.commissionAmount")}</Label>
          <ContainerCommissionSection formData={formData} setFormData={setFormData} />
        </div>
        <div>
          <Label>{t("factory-containers.commissionCurrency")}</Label>
          <CommissionCurrencySelect formData={formData} setFormData={setFormData} />
        </div>
      </div>
      <div>
        <Label>
          {t("factory-containers.erpCommissionAccount")}{" "}
          <span className="text-muted-foreground text-xs font-normal">{t("factory-containers.optional")}</span>
        </Label>
        <UnifiedAccountPicker
          options={ledgerAccounts
            .filter((account) => account.isPostingLeaf !== false)
            .map((account) => ({ value: String(account.id), name: String(account.name ?? "") }))}
          value={formData.commissionAccountId || ""}
          onChange={(val) => setFormData((f) => ({ ...f, commissionAccountId: val }))}
          placeholder={t("factory-containers.noneLeaveEmpty")}
          testId={"select-commission-account"}
          allowClear
        />
        <p className="text-xs text-muted-foreground mt-1">{t("factory-containers.commissionFlowsIntoThe")}</p>
      </div>
    </div>
  );
}

function ContainerCommissionSection({
  formData,
  setFormData,
}: {
  formData: ContainerFormBodyProps["formData"];
  setFormData: ContainerFormBodyProps["setFormData"];
}) {
  return (
    <NumericInput
      value={formData.commissionAmount}
      onChange={(e) => setFormData((f) => ({ ...f, commissionAmount: e.target.value }))}
      placeholder="0.00"
      data-testid="input-container-commission"
    />
  );
}

function RateKgUsdSection({
  formData,
  fxRate,
}: {
  formData: ContainerFormBodyProps["formData"];
  fxRate: ContainerFormBodyProps["fxRate"];
}) {
  const { tNode } = useModuleTranslation(factoryContainersCatalog);
  return (
    <span>
      {" "}
      {tNode("factory-containers.rateKgUsd", {
        value: formatNumber(parseFloat(formData.ratePerKg) * parseFloat(fxRate)),
      })}
    </span>
  );
}

function CommissionCurrencySelect({
  formData,
  setFormData,
}: {
  formData: ContainerFormBodyProps["formData"];
  setFormData: ContainerFormBodyProps["setFormData"];
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Select
      value={formData.commissionCurrencyCode}
      onValueChange={(val) => setFormData((f) => ({ ...f, commissionCurrencyCode: val }))}
    >
      <SelectTrigger aria-label={t("factory-containers.commissionCurrency")} data-testid="select-commission-currency">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {["USD", "EUR", "AUD", "GBP", "LBP"].map((c) => (
          <SelectItem key={c} value={c}>
            {c}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function renderCurrencyFields({
  currency,
  setCurrency,
  fxRateSource,
  fxEffectiveDate,
  setFxRateSource,
  fxRate,
  setFxRate,
}: Pick<
  Parameters<typeof ContainerFormPricing>[0],
  "currency" | "setCurrency" | "fxRateSource" | "fxEffectiveDate" | "setFxRateSource" | "fxRate" | "setFxRate"
>) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <Label>
          <FactoryContainersMessage k="factory-containers.currency" />
        </Label>
        <Select value={currency} onValueChange={setCurrency}>
          <SelectTrigger
            aria-label={factoryContainersText("factory-containers.currency")}
            data-testid="select-container-currency"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {["USD", "EUR", "AUD", "LBP", "GBP"].map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <div className="flex items-center justify-between mb-1">
          <Label>
            <FactoryContainersMessage
              k="factory-containers.fxRate2"
              params={{
                value:
                  currency !== "USD" ? (
                    fxRateSource === "auto" ? (
                      <FactoryContainersMessage
                        k="factory-containers.auto"
                        params={{ value: String(fxEffectiveDate ? ` — ${fxEffectiveDate}` : "") }}
                      />
                    ) : (
                      <FactoryContainersMessage k="factory-containers.manual" />
                    )
                  ) : (
                    ""
                  ),
              }}
            />
          </Label>
          {currency !== "USD" && <ToggleFxSourceButton setFxRateSource={setFxRateSource} fxRateSource={fxRateSource} />}
        </div>
        <NumericInput
          value={fxRate}
          onChange={(e) => setFxRate(e.target.value)}
          disabled={currency === "USD" || fxRateSource === "auto"}
          readOnly={currency !== "USD" && fxRateSource === "auto"}
          placeholder="1"
          data-testid="input-container-fx-rate"
        />
      </div>
    </div>
  );
}

function ToggleFxSourceButton({
  setFxRateSource,
  fxRateSource,
}: {
  setFxRateSource: (v: "auto" | "manual") => void;
  fxRateSource: "auto" | "manual";
}) {
  return (
    <button
      type="button"
      className="text-xs text-muted-foreground underline"
      onClick={() => setFxRateSource(fxRateSource === "auto" ? "manual" : "auto")}
      data-testid="button-toggle-fx-source"
    >
      {fxRateSource === "auto" ? (
        <FactoryContainersMessage k="factory-containers.switchToManual" />
      ) : (
        <FactoryContainersMessage k="factory-containers.switchToAuto" />
      )}
    </button>
  );
}
