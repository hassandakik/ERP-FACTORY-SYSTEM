import { labelSet } from "@/i18n/labelSet";
// Extracted from ./FactoryDaybookDialogs.tsx
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { FactoryDaybookModel } from "./useFactoryDaybookModel";
import { daybookEntryEditSchema } from "./daybookEntryEdit";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, factoryBooksText } from "@/i18n/catalog/factory-books";

export const COST_EDIT_TX_LABELS: Record<string, string> = labelSet(
  {
    OFFLOAD_RAW_STOCK: "factory-books.totalInclusiveCostBase",
    FREIGHT: "factory-books.freightCharge",
    COMMISSION: "factory-books.commission",
    DUTY: "factory-books.duty",
    OTHER_CHARGE: "factory-books.otherChargeAdditionalCharge",
  },
  factoryBooksText
);

export function EditEntryDialog({ model }: { model: FactoryDaybookModel }) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const { editEntry } = model;
  const isVoucherBacked = editEntry?.referenceTable === "vouchers" || (editEntry?.id ?? 0) < 0;
  const startValues = {
    description: editEntry?.description ?? "",
    txDate: editEntry?.txDate ?? "",
    amountCurrency: editEntry?.amountCurrency ?? "",
    amountUsd: editEntry?.amountUsd ?? "",
  };
  const form = useFormDialogForm(daybookEntryEditSchema, startValues);
  return (
    <FormDialog
      open={editEntry !== null}
      onOpenChange={(open) => {
        if (!open) model.setEditEntry(null);
      }}
      form={form}
      title={t("factory-books.editDaybookEntry")}
      description={t("factory-books.modifyTheEntryDetails")}
      resetValues={startValues}
      onSubmit={(values) => model.wrapAdminAction(() => model.handleEditSubmit(values), t("factory-books.editEntry"))}
      pending={model.editMutation.isPending}
      submit={{
        label: t("factory-books.update"),
        pendingLabel: t("factory-books.updating"),
        testId: "button-submit-edit",
      }}
      otherErrors="caller"
      contentTestId="dialog-edit-daybook"
      cancel={{ testId: "button-cancel-edit" }}
    >
      {isVoucherBacked && (
        <div
          className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
          data-testid="note-voucher-sync"
        >
          {t("factory-books.savingWillUpdateThe")}
        </div>
      )}
      <FormTextareaField
        control={form.control}
        name="description"
        label={t("factory-books.description")}
        testId="input-edit-description"
      />
      <FormTextField
        control={form.control}
        name="txDate"
        label={t("factory-books.date")}
        testId="input-edit-tx-date"
        inputProps={{ type: "date" }}
      />
      {!isVoucherBacked && (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
          <FormNumberField
            control={form.control}
            name="amountCurrency"
            label={t("factory-books.amount", { currencyCode: String(editEntry?.currencyCode) })}
            testId="input-edit-amount-currency"
            inputProps={{ step: "0.01" }}
          />
          <FormNumberField
            control={form.control}
            name="amountUsd"
            label={t("factory-books.amountUsd")}
            testId="input-edit-amount-usd"
            inputProps={{ step: "0.01" }}
          />
        </div>
      )}
    </FormDialog>
  );
}
