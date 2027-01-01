import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import { POSCustomerOpeningFields } from "./POSCustomerOpeningFields";
import type { usePOSCustomersState } from "./usePOSCustomersState";

/** A new customer; the opening balance is not for a cashier. */
export function POSCustomerCreateDialog({
  createMutation,
  form,
  isCreateOpen,
  isPosCashier,
  onSubmit,
  setIsCreateOpen,
}: Pick<
  ReturnType<typeof usePOSCustomersState>,
  "createMutation" | "form" | "isCreateOpen" | "isPosCashier" | "onSubmit" | "setIsCreateOpen"
>) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <FormDialog
      open={isCreateOpen}
      onOpenChange={setIsCreateOpen}
      form={form}
      // Closing keeps what was typed until it is saved.
      resetValues={() => form.getValues()}
      confirmDiscard={false}
      onSubmit={onSubmit}
      otherErrors="caller"
      pending={createMutation.isPending}
      title={t("pos.pOSCustomers.createNewCustomer")}
      submit={{ label: t("pos.createCustomer"), pendingLabel: t("pos.creating"), testId: "button-submit-customer" }}
      cancel={{ label: t("pos.pOSCustomers.cancel"), testId: "button-cancel" }}
      contentClassName="max-w-md"
    >
      <FormTextField
        control={form.control}
        name="legalName"
        label={t("pos.pOSCustomers.customerName")}
        inputProps={{ placeholder: t("pos.pOSCustomers.enterCustomerName") }}
        testId="input-legal-name"
      />
      <FormTextField
        control={form.control}
        name="phone"
        label={t("pos.pOSCustomers.phoneNumber")}
        inputProps={{ placeholder: "+1234567890" }}
        testId="input-phone"
      />
      {!isPosCashier && <POSCustomerOpeningFields control={form.control} />}
    </FormDialog>
  );
}
