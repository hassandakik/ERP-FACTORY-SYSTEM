import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { ViewUsdText } from "@/components/ViewUsd";
import { Plus, X } from "lucide-react";
import { AccountCombobox, LocationCombobox } from "./OffloadDialogComboboxes";
import { OffloadCalculationSummary } from "./OffloadCalculationSummary";
import type { SpOffloadDialogModel, SpOffloadDialogView } from "./SpOffloadDialogModel";
import { chargePaymentAccountKey, withChargePaymentAccount } from "./spOffloadPosting";
import type { ChargeLine } from "./spOffloadDialogTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadCatalog } from "@/i18n/catalog/offload";

function blankCharge(chargeType: string, description: string, amountUsd: string): ChargeLine {
  return {
    chargeType,
    description,
    amountUsd,
    prepaidChargeId: "",
    creditBankAccountId: "",
    creditLedgerAccountId: "",
    parentAgentAccountId: "",
  };
}

export function FreshStartOffloadFields({ sp, costs }: { sp: SpOffloadDialogModel; costs: SpOffloadDialogView }) {
  const { t } = useModuleTranslation(offloadCatalog);
  function updateFixedCharge(kind: "duty" | "transport", description: string, amount: string) {
    sp.setChargeLines((rows) => {
      const existing = rows.find((row) => row.chargeType === kind);
      if (!existing) return [...rows, blankCharge(kind, description, amount)];
      return rows.map((row) => (row.chargeType === kind ? { ...row, amountUsd: amount } : row));
    });
  }
  function accountPicker(charge: ChargeLine, index: number, testId: string) {
    return (
      <AccountCombobox
        value={chargePaymentAccountKey(charge)}
        onValueChange={(value) =>
          sp.setChargeLines((rows) => rows.map((row, i) => (i === index ? withChargePaymentAccount(row, value) : row)))
        }
        accounts={sp.fundingOptions}
        disabled={!Number(charge.amountUsd) || index < 0}
        placeholder={t("offload.selectAccount")}
        testId={testId}
      />
    );
  }
  const locations = sp.locationsList
    .filter((location) => location.active !== false && !location.deletedAt)
    .map((location) => ({ id: Number(location.id), name: location.name }));
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="sp-offload-date" className="text-sm font-medium">
          {t("offload.offloadDate")}
        </Label>
        <Input
          id="sp-offload-date"
          type="date"
          value={sp.offloadDate}
          onChange={(e) => sp.setOffloadDate(e.target.value)}
          data-testid="input-sp-offload-date"
        />
      </div>
      <fieldset disabled={sp.offloadMutation.isPending} className="rounded-lg border bg-muted/30 p-4 space-y-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {t("offload.landedCharges")}
        </p>
        <p className="text-sm text-muted-foreground">{t("offload.enterNewLocalCharges")}</p>
        {(["duty", "transport"] as const).map((kind) => {
          const label = kind === "duty" ? t("offload.duties") : t("offload.transportFees");
          const index = sp.chargeLines.findIndex((row) => row.chargeType === kind);
          const charge = sp.chargeLines[index] ?? blankCharge(kind, label, "0");
          const amount = charge.amountUsd;
          return (
            <div className="space-y-1.5" key={kind}>
              <Label className="text-sm font-medium">{label}</Label>
              <div className="grid grid-cols-2 gap-2">
                <NumericInput
                  min="0"
                  step="0.01"
                  value={amount}
                  placeholder={t("offload.amount")}
                  aria-label={label}
                  onChange={(e) => updateFixedCharge(kind, label, e.target.value)}
                  data-testid={kind === "duty" ? "input-sp-duties" : "input-sp-transport"}
                />
                {accountPicker(charge, index, "select-sp-" + kind + "-account")}
              </div>
            </div>
          );
        })}
        <LocalChargeFields accountPicker={accountPicker} costs={costs} sp={sp} />
        {(sp.accountsError || sp.statusError) && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {t("offload.somePaymentAccountsCould")}
          </ErrorText>
        )}
        {costs.invoiceCharges.length > 0 && (
          <div className="border-t pt-2 space-y-1 text-xs" data-testid="sp-invoice-charges">
            <p className="text-muted-foreground">{t("offload.alreadyIncludedInGoods")}</p>
            {costs.invoiceCharges.map((charge) => (
              <div key={charge.kind} className="flex justify-between gap-2">
                <span>{charge.description}</span>
                <ViewUsdText value={charge.amountUsd} />
              </div>
            ))}
          </div>
        )}
      </fieldset>
      <div className="space-y-1.5">
        <Label className="text-sm font-medium">{t("offload.destinationLocation")}</Label>
        <LocationCombobox
          value={sp.selectedLocationId}
          onValueChange={sp.setSelectedLocationId}
          locations={locations}
          placeholder={t("offload.selectALocation2")}
          testId="select-sp-offload-location"
        />
        {sp.locationsError && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {t("offload.locationsCouldNotBe")}
          </ErrorText>
        )}
      </div>
      <OffloadCalculationSummary
        totalBales={costs.totalQty}
        m={{
          manualCharges: costs.manualCharges,
          poChargesTotal: costs.invoiceChargesTotal,
          totalCharges: costs.invoiceChargesTotal + costs.manualCharges,
          additionalCostPerBale:
            costs.totalQty > 0 ? (costs.invoiceChargesTotal + costs.manualCharges) / costs.totalQty : 0,
        }}
      />
      <OffloadCostTotals costs={costs} />
    </>
  );
}

function OffloadCostTotals({ costs }: { costs: SpOffloadDialogView }) {
  const { t } = useModuleTranslation(offloadCatalog);
  return (
    <div className="rounded-lg border bg-muted/30 p-4 space-y-2 text-sm">
      <div className="flex justify-between">
        <span>{t("offload.goodsOtw")}</span>
        <ViewUsdText value={costs.invoiceTotal} />
      </div>
      <div className="flex justify-between">
        <span>{t("offload.newLocalCharges")}</span>
        <ViewUsdText value={costs.manualCharges} />
      </div>
      <div className="flex justify-between font-semibold border-t pt-2">
        <span>{t("offload.finalStockCost")}</span>
        <ViewUsdText value={costs.totalFinalCost} />
      </div>
    </div>
  );
}

function LocalChargeFields({
  accountPicker,
  costs,
  sp,
}: {
  accountPicker: (charge: ChargeLine, index: number, testId: string) => React.JSX.Element;
  costs: SpOffloadDialogView;
  sp: SpOffloadDialogModel;
}) {
  const { t } = useModuleTranslation(offloadCatalog);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-sm font-medium text-muted-foreground">{t("offload.additionalCharges")}</Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={costs.addCharge}
          disabled={sp.chargeLines.filter((row) => row.chargeType === "other").length >= 48}
          className="gap-1.5 h-7 text-xs"
          data-testid="button-sp-add-charge"
        >
          <Plus className="h-3 w-3" /> {t("offload.add")}
        </Button>
      </div>
      {sp.chargeLines.map(
        (charge, index) =>
          charge.chargeType === "other" && (
            <div key={index} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-start">
              <Input
                placeholder={t("offload.description")}
                aria-label={t("offload.chargeDescription")}
                value={charge.description}
                onChange={(e) => costs.updateCharge(index, "description", e.target.value)}
                className="col-span-2 sm:col-span-4"
              />
              <NumericInput
                min="0"
                step="0.01"
                placeholder={t("offload.amount")}
                aria-label={t("offload.chargeAmount")}
                value={charge.amountUsd}
                onChange={(e) => costs.updateCharge(index, "amountUsd", e.target.value)}
                className="col-span-1 sm:col-span-3"
              />
              <div className="col-span-2 sm:col-span-4">{accountPicker(charge, index, "select-sp-extra-" + index)}</div>
              <Button
                aria-label={t("offload.removeCharge")}
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => costs.removeCharge(index)}
                className="col-span-1 justify-self-end sm:col-span-1"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )
      )}
    </div>
  );
}
