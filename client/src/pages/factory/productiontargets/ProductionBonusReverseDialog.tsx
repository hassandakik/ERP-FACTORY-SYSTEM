// Extracted from ./ProductionBonusCheckoutPanel.tsx; built on FormDialog.
import type { Dispatch, SetStateAction } from "react";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { PaymentRow } from "@/pages/factory/productiontargets/ProductionBonusCheckoutPanelSummarizeByWorker";
import type { useProductionBonusCheckoutPanelState } from "./useProductionBonusCheckoutPanelState";

type PanelState = ReturnType<typeof useProductionBonusCheckoutPanelState>;

const reverseSchema = z.object({ reason: requiredText() });

export function ProductionBonusReverseDialog({
  reverse,
  setReverse,
  t,
  reverseMutation,
}: {
  reverse: PaymentRow | null;
  setReverse: Dispatch<SetStateAction<PaymentRow | null>>;
  t: PanelState["t"];
  reverseMutation: PanelState["reverseMutation"];
}) {
  const form = useFormDialogForm(reverseSchema, { reason: "" });
  return (
    <FormDialog
      open={Boolean(reverse)}
      onOpenChange={(open) => {
        if (!open) setReverse(null);
      }}
      form={form}
      title={t("reverseTitle")}
      description={t("reverseHint")}
      onSubmit={(values) => reverseMutation.mutateAsync(values.reason)}
      pending={reverseMutation.isPending}
      submitVariant="destructive"
      submitLabel={t("confirmReverse")}
      cancelLabel={t("cancel")}
      otherErrors="caller"
    >
      <FormTextField
        control={form.control}
        name="reason"
        label={t("reason")}
        required
        inputProps={{ placeholder: t("reasonHint") }}
      />
    </FormDialog>
  );
}
