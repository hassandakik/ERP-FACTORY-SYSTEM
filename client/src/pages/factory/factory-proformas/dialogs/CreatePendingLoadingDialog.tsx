/**
 * CreatePendingLoadingDialog — extracted from FactoryProformas.tsx during the Phase 4 split,
 * built on FormDialog (validated form, pending-safe submit, discard prompt).
 */
import { useEffect } from "react";
import { z } from "zod";

import type { useFactoryProformasModel } from "../../factoryproformas/useFactoryProformasModel";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";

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
      title="Create Pending Loading"
      description={
        <>
          A new loading will be created from <strong>{createLoadingProforma?.name}</strong>. Bales matching each
          proforma line will be automatically reserved from the selected location.
        </>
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
      pendingLabel="Creating..."
      submitLabel="Create Loading"
      submitDisabled={!locations.some((loc) => String(loc.id) === locationId)}
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-confirm-create-loading"
      cancelTestId="button-cancel-create-loading"
    >
      <FormSelectField
        control={form.control}
        name="locationId"
        label="Warehouse Location"
        required
        testId="select-loading-location"
        placeholder="Select a location..."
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
