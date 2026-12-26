import { labelSet } from "@/i18n/labelSet";
// Extracted from ./SupplierPaymentFxDialogs.tsx
import { z } from "zod";
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ArrowRightLeft, Globe } from "lucide-react";
import { SupplierWithBalance } from "./factorySupplierTypes";
import type { FxConversionForm, FxSourceType } from "@/pages/factory/factory-suppliers/useFactorySuppliersModelTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";

type FactorySuppliersModel = ReturnType<typeof useFactorySuppliersModel>;

export interface SupplierPaymentFxDialogsProps {
  paymentDialogSupplier: SupplierWithBalance | null;
  setPaymentDialogSupplier: (val: SupplierWithBalance | null) => void;
  paymentForm: FactorySuppliersModel["paymentForm"];
  allSuppliers: SupplierWithBalance[];
  ledgerAccounts: FactorySuppliersModel["ledgerAccounts"];
  paymentMutation: FactorySuppliersModel["paymentMutation"];
  formatNum: (val: string) => string;

  fxConversionOpen: boolean;
  setFxConversionOpen: (val: boolean) => void;
  fxConversionForm: FactorySuppliersModel["fxConversionForm"];
  fxSourceType: "supplier" | "commission" | "both";
  fxConversionMutation: FactorySuppliersModel["fxConversionMutation"];
  wrapAdminAction: (fn: () => void, title: string) => void;
}

const fxConversionSchema = z.object({
  sourceType: z.enum(["supplier", "commission", "both"]),
  amount: numberText({ positive: true }),
  fxRateToUsd: numberText({ positive: true }),
  date: z.string(),
  notes: z.string(),
});

const SOURCE_LABELS: Record<FxSourceType, string> = labelSet(
  {
    supplier: "factory-suppliers.supplierBalance",
    commission: "factory-suppliers.commission",
    both: "factory-suppliers.both",
  },
  factorySuppliersText
);
const SOURCES = ["supplier", "commission", "both"] as const;

/** The balance each source can settle, which is also the amount it proposes. */
function availableFrom(source: FxSourceType, conversion: FxConversionForm) {
  const supplier = parseFloat(conversion.supplierBalance || "0");
  const commission = parseFloat(conversion.commissionBalance || "0");
  if (source === "supplier") return supplier.toFixed(2);
  if (source === "commission") return commission.toFixed(2);
  return (supplier + commission).toFixed(2);
}

function conversionTitle(conversion: FxConversionForm, isSelf: boolean) {
  const { selectedCurrency } = conversion;
  if (selectedCurrency !== "USD")
    return isSelf
      ? factorySuppliersText("factory-suppliers.settleUsd", { selectedCurrency: String(selectedCurrency) })
      : factorySuppliersText("factory-suppliers.settleToBroker", { selectedCurrency: String(selectedCurrency) });
  if (parseFloat(conversion.commissionBalance || "0") > 0)
    return isSelf
      ? factorySuppliersText("factory-suppliers.settleCommission")
      : factorySuppliersText("factory-suppliers.transferCommissionToBroker");
  return isSelf
    ? factorySuppliersText("factory-suppliers.settleFreight")
    : factorySuppliersText("factory-suppliers.transferFreightToBroker");
}

export function SupplierFxConversionDialog({
  fxConversionOpen,
  setFxConversionOpen,
  fxConversionForm,
  fxSourceType,
  wrapAdminAction,
  fxConversionMutation,
}: Pick<
  SupplierPaymentFxDialogsProps,
  | "fxConversionOpen"
  | "setFxConversionOpen"
  | "fxConversionForm"
  | "fxSourceType"
  | "wrapAdminAction"
  | "fxConversionMutation"
>) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  const { selectedCurrency } = fxConversionForm;
  const isUsd = selectedCurrency === "USD";
  const isSelf = fxConversionForm.toSupplierId === fxConversionForm.fromSupplierId;
  const startValues = {
    sourceType: fxSourceType,
    amount: fxConversionForm.amount,
    fxRateToUsd: fxConversionForm.fxRateToUsd,
    date: fxConversionForm.date,
    notes: fxConversionForm.notes,
  };
  const form = useFormDialogForm(fxConversionSchema, startValues);
  const sourceType = form.watch("sourceType");
  return (
    <FormDialog
      open={fxConversionOpen}
      onOpenChange={(open) => {
        if (!open) setFxConversionOpen(false);
      }}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <ArrowRightLeft className="h-4 w-4" />
          {conversionTitle(fxConversionForm, isSelf)}
        </span>
      }
      description={<FxConversionDescription fxConversionForm={fxConversionForm} isSelf={isSelf} />}
      resetValues={startValues}
      onSubmit={(values) =>
        wrapAdminAction(
          () => fxConversionMutation.mutate({ ...fxConversionForm, ...values }),
          t("factory-suppliers.recordFxConversion")
        )
      }
      pending={fxConversionMutation.isPending}
      submitLabel={isUsd ? t("factory-suppliers.recordTransfer") : t("factory-suppliers.recordSettlement")}
      pendingLabel={t("factory-suppliers.recording")}
      otherErrors="caller"
      submitTestId="button-submit-fx-conversion"
    >
      <div>
        <Label className="text-xs text-muted-foreground mb-1 block">{t("factory-suppliers.settlementSource")}</Label>
        <div className="flex gap-2">
          {SOURCES.map((value) => (
            <Button
              key={value}
              type="button"
              variant={sourceType === value ? "default" : "outline"}
              size="sm"
              onClick={() => {
                form.setValue("sourceType", value, { shouldDirty: true });
                form.setValue("amount", availableFrom(value, fxConversionForm), {
                  shouldDirty: true,
                  shouldValidate: true,
                });
              }}
              data-testid={`fx-source-${value}`}
            >
              {SOURCE_LABELS[value]}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2 p-3 rounded-md bg-muted/50">
        <Globe className="h-4 w-4 text-muted-foreground shrink-0" />
        <span className="text-sm font-medium">
          {tNode("factory-suppliers.balanceBeingSettled", { selectedCurrency })}
        </span>
      </div>
      <FormNumberField
        control={form.control}
        name="amount"
        label={t("factory-suppliers.amount", { selectedCurrency: String(selectedCurrency) })}
        required
        testId="input-fx-amount"
        inputProps={{ step: "any", min: "0", placeholder: "0.00" }}
      />
      {isUsd ? (
        <FxConversionDirection />
      ) : (
        <FormNumberField
          control={form.control}
          name="fxRateToUsd"
          label={t("factory-suppliers.exchangeRateUsdPer", { selectedCurrency: String(selectedCurrency) })}
          required
          testId="input-fx-rate"
          inputProps={{
            step: "any",
            min: "0",
            placeholder: t("factory-suppliers.eG110", { selectedCurrency: String(selectedCurrency) }),
          }}
        />
      )}
      <div className="grid grid-cols-2 gap-3">
        <FormTextField
          control={form.control}
          name="date"
          label={t("factory-suppliers.entryDate")}
          testId="input-fx-date"
          inputProps={{ type: "date" }}
        />
      </div>
      <FormTextField
        control={form.control}
        name="notes"
        label={t("factory-suppliers.notes")}
        testId="input-fx-notes"
        inputProps={{ placeholder: t("factory-suppliers.conversionNote") }}
      />
    </FormDialog>
  );
}

function FxConversionDirection() {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="flex items-center gap-2 p-3 rounded-md bg-muted/50 text-sm text-muted-foreground">
      <span>
        {tNode("factory-suppliers.rateDirectTransferNo", {
          span: <span className="font-medium text-foreground">{t("factory-suppliers.t1Usd1Usd")}</span>,
        })}
      </span>
    </div>
  );
}

function FxConversionDescription({
  fxConversionForm,
  isSelf,
}: {
  fxConversionForm: FxConversionForm;
  isSelf: boolean;
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <>
      {fxConversionForm.selectedCurrency === "USD"
        ? parseFloat(fxConversionForm.commissionBalance || "0") > 0
          ? isSelf
            ? t("factory-suppliers.directSettlementRecordsThis")
            : t("factory-suppliers.directTransferMovesThis")
          : isSelf
            ? t("factory-suppliers.directSettlementRecordsThis2")
            : t("factory-suppliers.directTransferMovesThis2")
        : isSelf
          ? t("factory-suppliers.internalSettlementRecordsThe")
          : t("factory-suppliers.internalSettlementRecordsThe2")}
    </>
  );
}
