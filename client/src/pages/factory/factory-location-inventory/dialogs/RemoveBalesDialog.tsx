/** RemoveBalesDialog — extracted from FactoryLocationInventory.tsx during the Phase 4 split. */
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { FORM_MESSAGES, numberText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { useFactoryLocationInventory } from "../../factorylocationinventory/FactoryLocationInventoryModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

type FactoryLocationInventoryModel = ReturnType<typeof useFactoryLocationInventory>;

// The sign-in is sent as typed: spaces can be part of a password.
const requiredAsTyped = () => z.string().min(1, FORM_MESSAGES.required);
const removeBalesSchema = z.object({
  qty: numberText({ positive: true, integer: true }),
  reason: z.string(),
  supervisorUsername: requiredAsTyped(),
  supervisorPassword: requiredAsTyped(),
});
const EMPTY_VALUES = { qty: "1", reason: "", supervisorUsername: "", supervisorPassword: "" };

export function RemoveBalesDialog({
  deleteDialogOpen,
  deleteProduct,
  removeBalesMutation,
  selectedLocation,
  setDeleteDialogOpen,
  setDeleteProduct,
}: Pick<
  FactoryLocationInventoryModel,
  | "deleteDialogOpen"
  | "deleteProduct"
  | "removeBalesMutation"
  | "selectedLocation"
  | "setDeleteDialogOpen"
  | "setDeleteProduct"
>) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const form = useFormDialogForm(removeBalesSchema, EMPTY_VALUES);
  const inStock = deleteProduct?.baleCount ?? 1;
  return (
    <FormDialog
      open={deleteDialogOpen}
      onOpenChange={(open) => {
        if (open) return;
        setDeleteDialogOpen(false);
        setDeleteProduct(null);
      }}
      form={form}
      title={t("factory-stock.removeBalesFromStock")}
      description={
        deleteProduct && (
          <>
            {tNode("factory-stock.removeBalesOfFrom", {
              productName: <strong>{deleteProduct.productName}</strong>,
              name: <strong>{selectedLocation?.name ?? t("factory-stock.selectedLocation")}</strong>,
              baleCount: <strong>{deleteProduct.baleCount}</strong>,
            })}
          </>
        )
      }
      resetValues={EMPTY_VALUES}
      onSubmit={async (values) => {
        if (!deleteProduct || !selectedLocation) return;
        await removeBalesMutation.mutateAsync({
          productId: deleteProduct.productId,
          locationId: selectedLocation.id,
          qty: parseInt(values.qty),
          supervisorUsername: values.supervisorUsername,
          supervisorPassword: values.supervisorPassword,
          reason: values.reason,
        });
      }}
      pending={removeBalesMutation.isPending}
      submitLabel={t("factory-stock.removeBaleS", { watch: String(form.watch("qty")) })}
      pendingLabel={t("factory-stock.removing")}
      submitVariant="destructive"
      otherErrors="caller"
      cancelTestId="button-delete-cancel"
      submitTestId="button-delete-confirm"
    >
      {!navigator.onLine && (
        <div className="rounded-md bg-warning-soft border border-warning-soft-border px-3 py-2 text-sm text-warning-soft-foreground">
          {t("factory-stock.youAreOfflineThis")}
        </div>
      )}
      <FormNumberField
        control={form.control}
        name="qty"
        label={t("factory-stock.quantityToRemove")}
        required
        testId="input-delete-qty"
        inputProps={{ min: 1, max: inStock }}
        onValueChange={(typed) => {
          // Never more than the location holds, as the field always did.
          if (parseInt(typed) > inStock) form.setValue("qty", String(inStock), { shouldValidate: true });
        }}
      />
      <FormTextField
        control={form.control}
        name="reason"
        label={t("factory-stock.reason")}
        testId="input-delete-reason"
        inputProps={{ placeholder: t("factory-stock.eGDamagedLost") }}
      />
      <FormTextField
        control={form.control}
        name="supervisorUsername"
        label={t("factory-stock.supervisorUsername")}
        required
        testId="input-delete-supervisor-user"
        inputProps={{ placeholder: t("factory-stock.adminOwnerManagerUsername") }}
      />
      <FormTextField
        control={form.control}
        name="supervisorPassword"
        label={t("factory-stock.supervisorPassword")}
        required
        testId="input-delete-supervisor-pass"
        inputProps={{ type: "password", placeholder: t("factory-stock.password") }}
      />
    </FormDialog>
  );
}
