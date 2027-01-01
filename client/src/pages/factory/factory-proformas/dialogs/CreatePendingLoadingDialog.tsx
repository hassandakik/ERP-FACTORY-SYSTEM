/**
 * CreatePendingLoadingDialog — extracted from FactoryProformas.tsx during the Phase 4 split,
 * built on FormDialog (validated form, pending-safe submit, discard prompt).
 */
import { useEffect } from "react";
import { z } from "zod";

import type { useFactoryProformasModel } from "../useFactoryProformasModel";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type FactoryProformasModel = ReturnType<typeof useFactoryProformasModel>;

const loadingSchema = z.object({ locationId: requiredChoice() });

export function CreatePendingLoadingDialog({
  createLoadingLocationId,
  createLoadingMutation,
  createLoadingProforma,
  locations,
  setCreateLoadingLocationId,
  setCreateLoadingProforma,
}: {
  createLoadingLocationId: FactoryProformasModel["createLoadingLocationId"];
  createLoadingMutation: FactoryProformasModel["createLoadingMutation"];
  createLoadingProforma: FactoryProformasModel["createLoadingProforma"];
  locations: FactoryProformasModel["locations"];
  setCreateLoadingLocationId: FactoryProformasModel["setCreateLoadingLocationId"];
  setCreateLoadingProforma: FactoryProformasModel["setCreateLoadingProforma"];
}) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const form = useFormDialogForm(loadingSchema, { locationId: "" });
  const open = !!createLoadingProforma;
  // The page preselects the only location once the list loads.
  useEffect(() => {
    if (open && createLoadingLocationId) form.setValue("locationId", createLoadingLocationId, { shouldValidate: true });
  }, [open, createLoadingLocationId, form]);
  const locationId = form.watch("locationId");

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setCreateLoadingProforma(null);
          setCreateLoadingLocationId("");
        }
      }}
      form={form}
      title={t("factory-sales.createPendingLoading")}
      description={
        <>{tNode("factory-sales.aNewLoadingWill", { name: <strong>{createLoadingProforma?.name}</strong> })}</>
      }
      resetValues={() => ({ locationId: createLoadingLocationId })}
      onSubmit={async (values) => {
        if (!createLoadingProforma) return;
        await createLoadingMutation.mutateAsync({
          proformaId: createLoadingProforma.id,
          locationId: values.locationId,
        });
      }}
      pending={createLoadingMutation.isPending}
      submit={{
        pendingLabel: t("factory-sales.creating"),
        label: t("factory-sales.createLoading"),
        disabled: !locations.some((loc) => String(loc.id) === locationId),
        testId: "button-confirm-create-loading",
      }}
      otherErrors="caller"
      contentClassName="max-w-md"
      cancel={{ testId: "button-cancel-create-loading" }}
    >
      <FormSelectField
        control={form.control}
        name="locationId"
        label={t("factory-sales.warehouseLocation")}
        required
        testId="select-loading-location"
        placeholder={t("factory-sales.selectALocation")}
        disabled={locations.length <= 1}
        options={locations.map((loc) => ({
          value: loc.id.toString(),
          label: `${loc.name} ${loc.code ? `(${loc.code})` : ""}`,
          testId: `select-location-option-${loc.id}`,
        }))}
      />
    </FormDialog>
  );
}
