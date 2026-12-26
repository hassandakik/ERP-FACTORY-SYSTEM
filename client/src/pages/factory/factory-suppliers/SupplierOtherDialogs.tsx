import { Package } from "lucide-react";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

type FactorySuppliersModel = ReturnType<typeof useFactorySuppliersModel>;

const openingCommissionSchema = z.object({
  amount: numberText(),
  currencyCode: z.string(),
  personName: z.string(),
  notes: z.string(),
});

interface SupplierOtherDialogsProps {
  editObComm: null | { rawStockId: number; amount: string; currencyCode: string; personName: string; notes: string };
  setEditObComm: FactorySuppliersModel["setEditObComm"];
  updateObCommissionMutation: FactorySuppliersModel["updateObCommissionMutation"];
  wrapAdminAction: (fn: () => void, title: string) => void;
}

export function SupplierOtherDialogs({
  editObComm,
  setEditObComm,
  updateObCommissionMutation,
  wrapAdminAction,
}: SupplierOtherDialogsProps) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const startValues = {
    amount: editObComm?.amount ?? "",
    currencyCode: editObComm?.currencyCode ?? "",
    personName: editObComm?.personName ?? "",
    notes: editObComm?.notes ?? "",
  };
  const form = useFormDialogForm(openingCommissionSchema, startValues);
  return (
    <FormDialog
      open={!!editObComm}
      onOpenChange={(open) => {
        if (!open) setEditObComm(null);
      }}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <Package className="h-5 w-5" />
          {t("factory-suppliers.editObCommission")}
        </span>
      }
      resetValues={startValues}
      onSubmit={(values) =>
        wrapAdminAction(
          () =>
            editObComm &&
            updateObCommissionMutation.mutate({
              rawStockId: editObComm.rawStockId,
              commissionAmount: values.amount,
              commissionCurrencyCode: values.currencyCode,
              commissionPersonName: values.personName,
              // The statement does not return the saved notes, so an empty box means "unchanged".
              commissionNotes: values.notes || undefined,
            }),
          t("factory-suppliers.saveCommission")
        )
      }
      pending={updateObCommissionMutation.isPending}
      submitLabel={t("factory-suppliers.save")}
      pendingLabel={t("factory-suppliers.saving")}
      otherErrors="caller"
      contentClassName="max-w-sm"
    >
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
        <FormNumberField
          control={form.control}
          name="amount"
          label={t("factory-suppliers.amount2")}
          required
          inputProps={{ step: "0.01" }}
        />
        <FormTextField
          control={form.control}
          name="currencyCode"
          label={t("factory-suppliers.currency")}
          transform={(value) => value.toUpperCase()}
          inputProps={{ maxLength: 10 }}
        />
      </div>
      <FormTextField
        control={form.control}
        name="personName"
        label={t("factory-suppliers.personBroker")}
        inputProps={{ placeholder: t("factory-suppliers.nameOptional") }}
      />
      <FormTextField
        control={form.control}
        name="notes"
        label={t("factory-suppliers.notes")}
        inputProps={{ placeholder: t("factory-suppliers.notesOptional") }}
      />
    </FormDialog>
  );
}
