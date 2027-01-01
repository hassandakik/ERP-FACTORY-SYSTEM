// Extracted from ./ProductionBonusCheckoutPanel.tsx; built on FormDialog.
import type { Dispatch, SetStateAction } from "react";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField } from "@/components/form-dialog/FormDialogFields";
import { FORM_MESSAGES } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { Offer } from "@/pages/factory/productiontargets/ProductionBonusCheckoutPanelSummarizeByWorker";
import type { useProductionBonusCheckoutPanelState } from "./useProductionBonusCheckoutPanelState";

type PanelState = ReturnType<typeof useProductionBonusCheckoutPanelState>;

const rateSchema = z.object({
  rate: z
    .string()
    .trim()
    .refine((value) => /^\d+(?:\.\d{1,4})?$/.test(value) && Number(value) > 0, FORM_MESSAGES.positive),
});

export function ProductionBonusRateDialog({
  editingRate,
  setEditingRate,
  t,
  newRate,
  saveRate,
}: {
  editingRate: Offer | null;
  setEditingRate: Dispatch<SetStateAction<Offer | null>>;
  t: PanelState["t"];
  newRate: string;
  saveRate: PanelState["saveRate"];
}) {
  const form = useFormDialogForm(rateSchema, { rate: "" });
  return (
    <FormDialog
      open={Boolean(editingRate)}
      onOpenChange={(open) => {
        if (!open) setEditingRate(null);
      }}
      form={form}
      title={t("rateTitle")}
      description={
        <>
          {t("rateHint")} {editingRate?.workerName}.
        </>
      }
      resetValues={() => ({ rate: newRate })}
      onSubmit={(values) => saveRate.mutateAsync(values.rate)}
      pending={saveRate.isPending}
      submit={{ label: t("saveRate") }}
      cancel={{ label: t("cancel") }}
      otherErrors="caller"
    >
      <FormNumberField
        control={form.control}
        name="rate"
        label={t("perExtra")}
        inputProps={{ min: "0.0001", max: "10000", step: "0.0001" }}
      />
    </FormDialog>
  );
}
