import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";

type SuppliersModel = ReturnType<typeof useFactorySuppliersModel>;

const moveSchema = z.object({ targetSupplierId: requiredChoice() });

export function FactorySuppliersMoveContainerDialog({ model }: { model: SuppliersModel }) {
  const form = useFormDialogForm(moveSchema, { targetSupplierId: "" });
  const close = () => {
    model.setMoveContainerDialog((previous) => ({ ...previous, open: false }));
    model.setMoveTargetSupplierId("");
  };
  return (
    <FormDialog
      open={model.moveContainerDialog.open}
      onOpenChange={(open) => !open && close()}
      form={form}
      title="Move Container"
      description={
        <>
          Moving <span className="font-semibold text-foreground">{model.moveContainerDialog.containerRef}</span> to a
          new supplier shifts the outstanding balance immediately. Payments already recorded under the current supplier
          are not moved automatically.
        </>
      }
      onSubmit={async (values) => {
        if (!model.moveContainerDialog.containerId) return;
        await model.moveContainerMutation.mutateAsync({
          containerId: model.moveContainerDialog.containerId,
          targetSupplierId: parseInt(values.targetSupplierId),
        });
      }}
      pending={model.moveContainerMutation.isPending}
      pendingLabel="Moving…"
      submitLabel="Move Container"
      otherErrors="caller"
      contentClassName="max-w-sm"
    >
      <FormSelectField
        control={form.control}
        name="targetSupplierId"
        label="Target supplier"
        placeholder="Select target supplier…"
        options={model.activeSuppliers
          .filter((supplier) => supplier.id !== model.statementSupplierId)
          .map((supplier) => ({ value: String(supplier.id), label: supplier.name }))}
      />
    </FormDialog>
  );
}
