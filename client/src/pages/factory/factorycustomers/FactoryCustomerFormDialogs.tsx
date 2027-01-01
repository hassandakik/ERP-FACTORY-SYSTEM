import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useId } from "react";
import { Clock, Pencil, User } from "lucide-react";
import { MoneyInput } from "@/components/ui/decimal-input";
import type { Customer, CustomerFormData } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { Label } from "@/components/ui/label";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormNumberField, FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

interface FactoryCustomerFormDialogsProps {
  isCreateOpen: boolean;
  editingCustomer: Customer | null;
  formData: CustomerFormData;
  setFormData: (data: CustomerFormData) => void;
  saving: boolean;
  createPending: boolean;
  updatePending: boolean;
  onCloseCreate: () => void;
  onCloseEdit: () => void;
  onCreate: () => void;
  onUpdate: () => void;
}

const STANDARD_TERMS = ["30", "45", "60", "90"];

/** "Add Customer" and "Edit Customer" dialogs of the Factory customers directory (split out of FactoryCustomers.tsx). */
export function FactoryCustomerFormDialogs({
  isCreateOpen,
  editingCustomer,
  formData,
  setFormData,
  saving,
  createPending,
  updatePending,
  onCloseCreate,
  onCloseEdit,
  onCreate,
  onUpdate,
}: FactoryCustomerFormDialogsProps) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const openingBalanceId = useId();
  const terms = formData.paymentTermsDays;
  const customTerms = !!terms && !STANDARD_TERMS.includes(terms);
  const createForm = useLinkedDialogForm({ ...formData, terms: terms || "none" });
  const editForm = useLinkedDialogForm({ ...formData, terms: customTerms ? "custom" : terms || "none" });
  const set = (field: keyof CustomerFormData) => (value: string) => setFormData({ ...formData, [field]: value });

  const nameAndPhone = (form: typeof createForm, testIdPrefix: string) => (
    <>
      <FormTextField
        control={form.control}
        name="legalName"
        label={uiLabel("name")}
        onValueChange={set("legalName")}
        inputProps={{ placeholder: t("factory-sales.customerName") }}
        testId={`${testIdPrefix}-name`}
      />
      <FormTextField
        control={form.control}
        name="phone"
        label={t("factory-sales.phone")}
        onValueChange={set("phone")}
        inputProps={{ placeholder: t("factory-sales.phoneNumber") }}
        testId={`${testIdPrefix}-phone`}
      />
    </>
  );
  const paymentTerms = (
    form: typeof createForm,
    options: { testId: string; daysTestId: string; daysPlaceholder: string; hint: string; allowCustom: boolean }
  ) => (
    <div>
      <FormSelectField
        control={form.control}
        name="terms"
        label={
          <span className="flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            {t("factory-sales.paymentTerms")}
          </span>
        }
        onValueChange={(value) => set("paymentTermsDays")(value === "none" || value === "custom" ? "" : value)}
        placeholder={t("factory-sales.noPaymentTerms")}
        options={[
          { value: "none", label: t("factory-sales.noPaymentTerms") },
          { value: "30", label: t("factory-sales.net30Days") },
          { value: "45", label: t("factory-sales.net45Days") },
          { value: "60", label: t("factory-sales.net60Days") },
          { value: "90", label: t("factory-sales.net90Days") },
          ...(options.allowCustom ? [{ value: "custom", label: t("factory-sales.custom") }] : []),
        ]}
        testId={options.testId}
      />
      {customTerms && (
        <FormNumberField
          control={form.control}
          name="paymentTermsDays"
          label={<span className="sr-only">{t("factory-sales.customPaymentTermsIn")}</span>}
          onValueChange={set("paymentTermsDays")}
          inputProps={{ min: 1, placeholder: options.daysPlaceholder }}
          className="mt-2"
          testId={options.daysTestId}
        />
      )}
      <p className="text-xs text-muted-foreground mt-1">{options.hint}</p>
    </div>
  );

  return (
    <>
      <FormDialog
        open={isCreateOpen}
        onOpenChange={(open) => {
          if (!open) onCloseCreate();
        }}
        form={createForm}
        title={
          <span className="flex items-center gap-2">
            <User className="h-5 w-5" />
            {t("factory-sales.addCustomer")}
          </span>
        }
        description={t("factory-sales.aUniqueCustomerCode")}
        onSubmit={onCreate}
        submit={{
          disabled: !formData.legalName.trim(),
          label: t("factory-sales.createCustomer"),
          pendingLabel: t("factory-sales.creating2"),
          testId: "button-submit-customer",
        }}
        pending={createPending || saving}
        cancel={{ label: uiLabel("cancel"), testId: "button-cancel-create" }}
        otherErrors="caller"
      >
        {nameAndPhone(createForm, "input-customer")}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor={openingBalanceId}>{uiLabel("openingBalance")}</Label>
            <MoneyInput
              step="0.01"
              value={formData.openingBalance}
              onChange={(e) => set("openingBalance")(e.target.value)}
              placeholder="0.00"
              id={openingBalanceId}
              data-testid="input-customer-opening-balance"
            />
          </div>
          <FormSelectField
            control={createForm.control}
            name="openingBalanceSide"
            label={uiLabel("side")}
            onValueChange={set("openingBalanceSide")}
            options={[
              { value: "Dr", label: uiLabel("debit") },
              { value: "Cr", label: uiLabel("credit") },
            ]}
            testId="select-balance-side"
          />
        </div>
        {paymentTerms(createForm, {
          testId: "select-payment-terms",
          daysTestId: "input-custom-payment-terms",
          daysPlaceholder: t("factory-sales.days"),
          hint: t("factory-sales.aWhatsappReminderWill"),
          allowCustom: false,
        })}
      </FormDialog>

      <FormDialog
        open={!!editingCustomer}
        onOpenChange={(open) => {
          if (!open) onCloseEdit();
        }}
        form={editForm}
        title={
          <span className="flex items-center gap-2">
            <Pencil className="h-5 w-5" />
            {t("factory-sales.editCustomer")}
          </span>
        }
        description={
          editingCustomer ? t("factory-sales.editing2", { legalName: String(editingCustomer.legalName) }) : ""
        }
        onSubmit={onUpdate}
        submit={{
          disabled: !formData.legalName.trim(),
          label: uiLabel("save"),
          pendingLabel: t("factory-sales.saving"),
          testId: "button-submit-edit-customer",
        }}
        pending={updatePending || saving}
        cancel={{ label: uiLabel("cancel"), testId: "button-cancel-edit" }}
        otherErrors="caller"
        contentClassName="max-h-[85vh] overflow-y-auto"
      >
        {nameAndPhone(editForm, "input-edit-customer")}
        {paymentTerms(editForm, {
          testId: "select-edit-payment-terms",
          daysTestId: "input-edit-custom-payment-terms",
          daysPlaceholder: t("factory-sales.numberOfDays"),
          hint: t("factory-sales.aWhatsappReminderIs"),
          allowCustom: true,
        })}
      </FormDialog>
    </>
  );
}
