import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField } from "@/components/form-dialog/FormDialogFields";
import { numberText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog } from "@/i18n/catalog/baleproducts";

export interface WeightEditBale {
  id: number;
  referenceNumber: string;
  weightKg: number | string;
}

const weightSchema = z.object({ weightKg: numberText({ positive: true }) });

type WeightEditProps = { bale: WeightEditBale; onClose: () => void; onSuccess: () => void };

/** Mounted per bale, so a correction starts empty and never from the weight typed for the bale before it. */
export function BaleWeightEditDialog({
  bale,
  ...rest
}: Omit<WeightEditProps, "bale"> & { bale: WeightEditBale | null }) {
  return bale ? <WeightEditForm key={bale.id} bale={bale} {...rest} /> : null;
}

function WeightEditForm({ bale, onClose, onSuccess }: WeightEditProps) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const form = useFormDialogForm(weightSchema, { weightKg: "" });

  const mutation = useMutation({
    mutationFn: async ({ target, newWeight }: { target: WeightEditBale; newWeight: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const w = parseFloat(newWeight);
      if (isNaN(w) || w <= 0) throw new Error("Enter a valid positive weight.");
      return apiRequest("PATCH", `/api/factory/bales/${target.id}/weight`, { weightKg: w.toFixed(3) });
    },
    onSuccess: (_result, { target, newWeight }) => {
      toast({
        title: t("baleproducts.weightCorrected"),
        description: t("baleproducts.kgKgUpdatedBale", {
          referenceNumber: String(target.referenceNumber),
          weightKg: String(Number(target.weightKg).toFixed(3)),
          newWeight: String(parseFloat(newWeight).toFixed(3)),
        }),
      });
      onClose();
      onSuccess();
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: t("baleproducts.failed"), description: e.message, variant: "destructive" });
    },
  });

  return (
    <FormDialog
      open={!!bale}
      onOpenChange={(open) => !open && onClose()}
      form={form}
      title={t("baleproducts.correctBaleWeight")}
      onSubmit={(values) => mutation.mutateAsync({ target: bale, newWeight: values.weightKg })}
      pending={mutation.isPending}
      submitLabel="Save Weight"
      hideSubmit={!recordChanges.allowed}
      otherErrors="caller"
      contentClassName="max-w-sm"
      submitTestId="button-confirm-weight"
    >
      <div className="rounded-md bg-muted/50 px-3 py-2 text-sm space-y-1">
        <div className="text-muted-foreground">{t("baleproducts.reference")}</div>
        <div className="font-mono font-medium">{bale.referenceNumber}</div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">{t("baleproducts.currentWeightKg")}</Label>
          <div className="font-mono text-sm px-3 py-2 rounded-md border bg-muted/30">
            {Number(bale.weightKg).toFixed(3)}
          </div>
        </div>
        <FormNumberField
          control={form.control}
          name="weightKg"
          label={t("baleproducts.newWeightKg")}
          testId="input-new-weight"
          inputProps={{ min: "0.001", step: "0.001", placeholder: "e.g. 40.000", autoFocus: true }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{t("baleproducts.updatesBaleRecord")}</p>
    </FormDialog>
  );
}
