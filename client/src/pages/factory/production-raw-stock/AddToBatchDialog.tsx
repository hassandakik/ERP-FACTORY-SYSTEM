import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { numberText, requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { ViewUsd } from "@/components/ViewUsd";
import { formatNumber } from "@/lib/format";
import type { MixBatchRow } from "./MixBatchList";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText, FactoryRawMessage } from "@/i18n/catalog/factory-raw";

interface AddToBatchPayload {
  batchId: number;
  supplierId: number;
  weightKg: string;
  costPerKg: string;
}

const addToBatchSchema = z.object({ batchId: requiredChoice(), weightKg: numberText(), costPerKg: numberText() });
const EMPTY_VALUES = { batchId: "", weightKg: "", costPerKg: "" };

interface MutationLike<TVars> {
  isPending: boolean;
  mutate: (vars: TVars) => void;
}

export interface AddToBatchSource {
  supplierId: number;
  supplierName: string;
  costPerKg: string;
  remainingKg: string;
}

interface AddToBatchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  addToBatchSource: AddToBatchSource | null;
  mixBatches: MixBatchRow[];
  addToBatchMutation: MutationLike<AddToBatchPayload>;
  wrapAdminAction: (action: () => void, title: string) => void;
}

/** Batches that can still take raw stock. */
const OPEN_STATUSES = ["ACTIVE", "OPEN", "CARRY_FORWARD"];

export function AddToBatchDialog({
  open,
  onOpenChange,
  addToBatchSource,
  mixBatches,
  addToBatchMutation,
  wrapAdminAction,
}: AddToBatchDialogProps) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const form = useFormDialogForm(addToBatchSchema, EMPTY_VALUES);

  if (!addToBatchSource) return null;

  const activeBatches = mixBatches?.filter((b) => OPEN_STATUSES.includes(b.status)) ?? [];
  const freeKg = formatNumber(parseFloat(addToBatchSource.remainingKg));

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={t("factory-raw.addToBatch")}
      description={t("factory-raw.stockFromKgFree", {
        supplierName: String(addToBatchSource.supplierName),
        freeKg: String(freeKg),
      })}
      resetValues={EMPTY_VALUES}
      onSubmit={(values) =>
        wrapAdminAction(
          () =>
            addToBatchMutation.mutate({
              ...values,
              batchId: parseInt(values.batchId),
              supplierId: addToBatchSource.supplierId,
            }),
          t("factory-raw.addToBatch")
        )
      }
      pending={addToBatchMutation.isPending}
      submit={{
        label: t("factory-raw.addToBatch"),
        pendingLabel: t("factory-raw.adding"),
        testId: "button-confirm-add-to-batch",
      }}
      otherErrors="caller"
      contentClassName="max-w-md"
    >
      <FormSelectField
        control={form.control}
        name="batchId"
        label={t("factory-raw.targetBatch")}
        required
        testId="select-add-to-batch-target"
        placeholder={t("factory-raw.selectBatch")}
        options={batchOptions(activeBatches)}
      />
      <FormNumberField
        control={form.control}
        name="weightKg"
        label={t("factory-raw.weightToAddKg")}
        required
        testId="input-add-to-batch-kg"
        inputProps={{ step: "0.001", placeholder: t("factory-raw.maxKg", { freeKg: String(freeKg) }) }}
      />
      <FormNumberField
        control={form.control}
        name="costPerKg"
        label={t("factory-raw.costKgUsd")}
        required
        testId="input-add-to-batch-cost"
        inputProps={{ step: "0.0001" }}
      />
    </FormDialog>
  );
}

function batchOptions(activeBatches: MixBatchRow[]) {
  if (activeBatches.length === 0)
    return [{ value: "__none__", label: factoryRawText("factory-raw.noActiveBatches"), disabled: true }];
  return activeBatches.map((b) => ({
    value: b.id.toString(),
    label: (
      <>
        <FactoryRawMessage
          k="factory-raw.kg"
          params={{ name: b.name || b.batchCode, remainingKg: formatNumber(parseFloat(b.remainingKg)) }}
        />{" "}
        <ViewUsd value={b.costPerKg} precision={4} />
        /kg
      </>
    ),
  }));
}
