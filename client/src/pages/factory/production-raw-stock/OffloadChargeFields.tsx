/**
 * Charge-entry section of the OffloadDialog: freight, other charges, the
 * repeatable extra-charge rows, and the duty details.
 *
 * Extracted from OffloadDialog.tsx during the P1 god-file split. Purely
 * presentational over the form state returned by useOffloadFormState.
 */

import { FACTORY_CHARGE_CURRENCIES } from "@shared/currencyCatalog";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { ChargeRateNote } from "./ChargeRateNote";
import { AccountCombobox } from "./ProductionRawStockHelpers";
import type { OffloadFormFields, OffloadLedgerAccount, OffloadSupplierOption } from "./offloadDialogTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

const CURRENCY_TRIGGER = {
  className: "w-24",
  get "aria-label"() {
    return factoryRawText("factory-raw.currency");
  },
};
const DUTY_INPUT = {
  type: "number",
  get "aria-label"() {
    return factoryRawText("factory-raw.dutyAmountUsd");
  },
};
const DUTY_PENDING = {
  get "aria-label"() {
    return factoryRawText("factory-raw.dutyPaymentPending");
  },
};
const REMOVE_CHARGE = {
  className: "h-8 w-8 text-muted-foreground hover:text-destructive",
  get "aria-label"() {
    return factoryRawText("factory-raw.remove");
  },
};

function CurrencySelect(props: { value: string; onChange: (currency: string) => void; disabled?: boolean }) {
  return (
    <Select value={props.value} onValueChange={props.onChange} disabled={props.disabled}>
      <SelectTrigger {...CURRENCY_TRIGGER}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {FACTORY_CHARGE_CURRENCIES.map((code) => (
          <SelectItem key={code} value={code}>
            {code}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface OffloadChargeActions {
  setFreight: (value: string) => void;
  setFreightAccountId: (value: string) => void;
  setFreightCurrencyCode: (value: string) => void;
  setFreightFxRate: (value: string) => void;
  setOtherCharges: (value: string) => void;
  setOtherChargesAccountId: (value: string) => void;
  setOtherChargesCurrencyCode: (value: string) => void;
  setOtherChargesFxRate: (value: string) => void;
  setDutyAmount: (value: string) => void;
  setDutyPending: (value: boolean) => void;
  handleAddAdditionalCharge: () => void;
  handleRemoveAdditionalCharge: (id: string) => void;
  handleUpdateAdditionalCharge: (id: string, field: string, value: string) => void;
}

interface OffloadChargeFieldsProps {
  fields: OffloadFormFields;
  actions: OffloadChargeActions;
  ledgerAccounts: OffloadLedgerAccount[];
  factorySuppliers: OffloadSupplierOption[];
}

export function OffloadChargeFields({ fields, actions, ledgerAccounts, factorySuppliers }: OffloadChargeFieldsProps) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const {
    setFreight,
    setFreightAccountId,
    setFreightCurrencyCode,
    setFreightFxRate,
    setOtherCharges,
    setOtherChargesAccountId,
    setOtherChargesCurrencyCode,
    setOtherChargesFxRate,
    setDutyAmount,
    setDutyPending,
    handleAddAdditionalCharge,
    handleRemoveAdditionalCharge,
    handleUpdateAdditionalCharge,
  } = actions;
  return (
    <>
      <Separator />
      <div className="grid grid-cols-2 gap-6">
        <div className="space-y-4">
          <h3 className="font-semibold text-sm">{t("factory-raw.freightOtherCharges")}</h3>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <div className="space-y-2">
              <Label>{t("factory-raw.freightCost")}</Label>
              <NumericInput
                step="0.01"
                value={fields.freight}
                onChange={(e) => setFreight(e.target.value)}
                disabled={fields.freightFromContainer}
                placeholder="0.00"
              />
            </div>
            <div className="space-y-2">
              <Label>{t("factory-raw.currency")}</Label>
              <CurrencySelect
                value={fields.freightCurrencyCode}
                onChange={setFreightCurrencyCode}
                disabled={fields.freightFromContainer}
              />
            </div>
          </div>
          <ChargeRateNote
            currency={fields.freightCurrencyCode}
            rate={fields.freightFxRate}
            loading={fields.freightFxRateLoading}
            manual={fields.freightFxRateManual}
            onRateChange={setFreightFxRate}
            label={t("factory-raw.freightExchangeRate")}
            posting={` ${t("factory-raw.freightWillBePostedTo")}`}
          />
          <div className="space-y-2">
            <Label>{t("factory-raw.freightAccount")}</Label>
            <AccountCombobox
              value={fields.freightAccountId}
              onValueChange={setFreightAccountId}
              accounts={ledgerAccounts}
              suppliers={factorySuppliers}
            />
          </div>

          <Separator />

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <div className="space-y-2">
              <Label>{t("factory-raw.otherCharges")}</Label>
              <NumericInput
                step="0.01"
                value={fields.otherCharges}
                onChange={(e) => setOtherCharges(e.target.value)}
                disabled={fields.otherChargesFromContainer}
                placeholder="0.00"
              />
            </div>
            <div className="space-y-2">
              <Label>{t("factory-raw.currency")}</Label>
              <CurrencySelect
                value={fields.otherChargesCurrencyCode}
                onChange={setOtherChargesCurrencyCode}
                disabled={fields.otherChargesFromContainer}
              />
            </div>
          </div>
          <ChargeRateNote
            currency={fields.otherChargesCurrencyCode}
            rate={fields.otherChargesFxRate}
            loading={fields.otherChargesFxRateLoading}
            manual={fields.otherChargesFxRateManual}
            onRateChange={setOtherChargesFxRate}
            label={t("factory-raw.otherChargesExchangeRate")}
            posting={` ${t("factory-raw.otherChargesWillBePosted")}`}
          />
          <div className="space-y-2">
            <Label>{t("factory-raw.otherChargesAccount")}</Label>
            <AccountCombobox
              value={fields.otherChargesAccountId}
              onValueChange={setOtherChargesAccountId}
              accounts={ledgerAccounts}
              suppliers={factorySuppliers}
              disabled={fields.otherChargesFromContainer}
            />
          </div>

          <Separator />

          {/* ── Extra Charges (multiple rows) ── */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-muted-foreground">{t("factory-raw.extraCharges")}</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 text-xs"
                onClick={handleAddAdditionalCharge}
              >
                <Plus className="h-3 w-3" />
                {t("factory-raw.add")}
              </Button>
            </div>
            {fields.additionalCharges.length > 0 && (
              <div className="space-y-3">
                {fields.additionalCharges.map((charge) => (
                  <div key={charge.id} className="rounded-md border p-3 space-y-2 bg-muted/20">
                    <div className="grid grid-cols-[1fr_auto_auto] gap-2 items-center">
                      <Input
                        placeholder={t("factory-raw.description")}
                        value={charge.description}
                        onChange={(e) => handleUpdateAdditionalCharge(charge.id, "description", e.target.value)}
                      />
                      <CurrencySelect
                        value={charge.currencyCode}
                        onChange={(v) => handleUpdateAdditionalCharge(charge.id, "currencyCode", v)}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        {...REMOVE_CHARGE}
                        onClick={() => handleRemoveAdditionalCharge(charge.id)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                    <NumericInput
                      step="0.01"
                      placeholder={t("factory-raw.amount")}
                      value={charge.amount}
                      onChange={(e) => handleUpdateAdditionalCharge(charge.id, "amount", e.target.value)}
                    />
                    <ChargeRateNote
                      currency={charge.currencyCode}
                      rate={charge.fxRate}
                      loading={charge.fxRateLoading}
                      manual={charge.fxRateManual}
                      onRateChange={(value) => handleUpdateAdditionalCharge(charge.id, "fxRate", value)}
                      label={t("factory-raw.extraChargeExchangeRate")}
                    />
                    <AccountCombobox
                      value={charge.ledgerAccountId}
                      onValueChange={(v) => handleUpdateAdditionalCharge(charge.id, "ledgerAccountId", v)}
                      accounts={ledgerAccounts}
                      suppliers={factorySuppliers}
                      placeholder={t("factory-raw.selectAccount")}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="font-semibold text-sm">{t("factory-raw.dutyDetails")}</h3>
          <div className="space-y-2">
            <Label>{t("factory-raw.dutyAmountUsd")}</Label>
            <Input
              {...DUTY_INPUT}
              step="0.01"
              value={fields.dutyAmount}
              onChange={(e) => setDutyAmount(e.target.value)}
            />
          </div>
          <div className="flex items-center space-x-2">
            <Switch {...DUTY_PENDING} checked={fields.dutyPending} onCheckedChange={setDutyPending} />
            <Label>{t("factory-raw.dutyPaymentPending")}</Label>
          </div>
        </div>
      </div>
    </>
  );
}
