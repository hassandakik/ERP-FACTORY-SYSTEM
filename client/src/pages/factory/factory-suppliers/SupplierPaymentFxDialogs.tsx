// The supplier payment dialog, with the currency settlement dialog beside it.
import { z } from "zod";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormSelectField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText, requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { SupplierFxConversionDialog, type SupplierPaymentFxDialogsProps } from "./SupplierFxConversionDialog";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

const supplierPaymentSchema = z.object({
  supplierId: z.string(),
  date: z.string(),
  effectiveDate: z.string(),
  currencyCode: z.string(),
  amount: numberText(),
  fxRateToUsd: numberText({ optional: true }),
  paidFromAccountId: requiredChoice(),
  notes: z.string(),
});

const PAYMENT_CURRENCIES = ["USD", "EUR", "GBP"].map((code) => ({ value: code, label: code }));

function RecordPaymentDialog({
  paymentDialogSupplier,
  setPaymentDialogSupplier,
  paymentForm,
  allSuppliers,
  ledgerAccounts,
  paymentMutation,
  wrapAdminAction,
}: Pick<
  SupplierPaymentFxDialogsProps,
  | "paymentDialogSupplier"
  | "setPaymentDialogSupplier"
  | "paymentForm"
  | "allSuppliers"
  | "ledgerAccounts"
  | "paymentMutation"
  | "wrapAdminAction"
>) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const formatUsd = useDisplayUsdFormatter();
  const startValues = { ...paymentForm, supplierId: String(paymentForm.supplierId) };
  const form = useFormDialogForm(supplierPaymentSchema, startValues);
  const { currencyCode, amount, fxRateToUsd } = form.watch();
  const children = paymentDialogSupplier
    ? allSuppliers.filter((supplier) => supplier.parentId === paymentDialogSupplier.id)
    : [];
  return (
    <FormDialog
      open={!!paymentDialogSupplier}
      onOpenChange={(open) => {
        if (!open) setPaymentDialogSupplier(null);
      }}
      form={form}
      title={t("factory-suppliers.recordPayment")}
      description={
        paymentDialogSupplier
          ? t("factory-suppliers.payToBalance", {
              name: String(paymentDialogSupplier.name),
              totalValue: String(formatUsd(parseFloat(paymentDialogSupplier.totalValue), 2)),
            })
          : ""
      }
      resetValues={startValues}
      onSubmit={(values) =>
        wrapAdminAction(
          () => paymentMutation.mutate({ ...values, supplierId: parseInt(values.supplierId, 10) }),
          t("factory-suppliers.recordPayment")
        )
      }
      pending={paymentMutation.isPending}
      submitLabel={t("factory-suppliers.recordPayment")}
      pendingLabel={t("factory-suppliers.recording")}
      otherErrors="caller"
      submitTestId="button-submit-payment"
    >
      {paymentDialogSupplier && children.length > 0 && (
        <FormAccountField
          control={form.control}
          name="supplierId"
          label={t("factory-suppliers.payToAccount")}
          options={[paymentDialogSupplier, ...children].map((supplier) => ({
            value: String(supplier.id),
            name: supplier.name,
          }))}
          placeholder={t("factory-suppliers.selectAccount")}
          testId="select-payment-target"
        />
      )}
      <div className="grid grid-cols-2 gap-3">
        <FormTextField
          control={form.control}
          name="date"
          label={t("factory-suppliers.entryDate")}
          testId="input-payment-date"
          inputProps={{ type: "date" }}
        />
        <FormTextField
          control={form.control}
          name="effectiveDate"
          label={
            <>
              {t("factory-suppliers.effectiveDate")}{" "}
              <span className="text-muted-foreground">{t("factory-suppliers.optional")}</span>
            </>
          }
          inputProps={{ type: "date" }}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <FormSelectField
          control={form.control}
          name="currencyCode"
          label={t("factory-suppliers.currency")}
          testId="select-payment-currency"
          options={PAYMENT_CURRENCIES}
          onValueChange={(code) => {
            if (code === "USD") form.setValue("fxRateToUsd", "1", { shouldValidate: true });
          }}
        />
        <FormNumberField
          control={form.control}
          name="amount"
          label={t("factory-suppliers.amount3", { currencyCode: String(currencyCode) })}
          required
          testId="input-payment-amount"
          inputProps={{ step: "any" }}
        />
      </div>
      {currencyCode !== "USD" && (
        <div>
          <FormNumberField
            control={form.control}
            name="fxRateToUsd"
            label={t("factory-suppliers.fxRateAmountPer")}
            testId="input-payment-fx-rate"
            inputProps={{ step: "any" }}
          />
          {amount && fxRateToUsd && parseFloat(fxRateToUsd) > 0 && (
            <p className="text-sm font-medium mt-1.5 text-primary">
              = $
              {formatNumber(parseFloat(amount) / parseFloat(fxRateToUsd), {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{" "}
              USD
            </p>
          )}
        </div>
      )}
      <FormAccountField
        control={form.control}
        name="paidFromAccountId"
        label={t("factory-suppliers.paidFromAccount")}
        required
        options={(ledgerAccounts ?? []).map((account) => ({ value: String(account.id), name: account.name }))}
        placeholder={t("factory-suppliers.selectAccount")}
        testId="select-payment-account"
      />
      <FormTextField
        control={form.control}
        name="notes"
        label={t("factory-suppliers.notes")}
        testId="input-payment-notes"
      />
    </FormDialog>
  );
}

export function SupplierPaymentFxDialogs(props: SupplierPaymentFxDialogsProps) {
  return (
    <>
      <RecordPaymentDialog
        paymentDialogSupplier={props.paymentDialogSupplier}
        setPaymentDialogSupplier={props.setPaymentDialogSupplier}
        paymentForm={props.paymentForm}
        allSuppliers={props.allSuppliers}
        ledgerAccounts={props.ledgerAccounts}
        paymentMutation={props.paymentMutation}
        wrapAdminAction={props.wrapAdminAction}
      />
      <SupplierFxConversionDialog
        fxConversionOpen={props.fxConversionOpen}
        setFxConversionOpen={props.setFxConversionOpen}
        fxConversionForm={props.fxConversionForm}
        fxSourceType={props.fxSourceType}
        wrapAdminAction={props.wrapAdminAction}
        fxConversionMutation={props.fxConversionMutation}
      />
    </>
  );
}
