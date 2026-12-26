import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

type SuppliersModel = ReturnType<typeof useFactorySuppliersModel>;

const moveSchema = z.object({ targetSupplierId: requiredChoice() });

export function FactorySuppliersMoveContainerDialog({ model }: { model: SuppliersModel }) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  const form = useFormDialogForm(moveSchema, { targetSupplierId: "" });
  const close = () => {
    model.setMoveContainerDialog((previous) => ({ ...previous, open: false }));
  };
  return (
    <FormDialog
      open={model.moveContainerDialog.open}
      onOpenChange={(open) => !open && close()}
      form={form}
      title={t("factory-suppliers.moveContainer")}
      description={
        <>
          {tNode("factory-suppliers.movingToANew", {
            containerRef: (
              <span className="font-semibold text-foreground">{model.moveContainerDialog.containerRef}</span>
            ),
          })}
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
      pendingLabel={t("factory-suppliers.moving")}
      submitLabel={t("factory-suppliers.moveContainer")}
      otherErrors="caller"
      contentClassName="max-w-sm"
    >
      <FormSelectField
        control={form.control}
        name="targetSupplierId"
        label={t("factory-suppliers.targetSupplier")}
        placeholder={t("factory-suppliers.selectTargetSupplier")}
        options={model.activeSuppliers
          .filter((supplier) => supplier.id !== model.statementSupplierId)
          .map((supplier) => ({ value: String(supplier.id), label: supplier.name }))}
      />
    </FormDialog>
  );
}
