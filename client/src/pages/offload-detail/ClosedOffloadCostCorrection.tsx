import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormCheckboxField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { confirmAction } from "@/components/ConfirmHost";
import type { OffloadDetailData } from "./OffloadDetailChargeRow";
import { ClosedOffloadCostCorrectionFields } from "./ClosedOffloadCostCorrectionFields";
import { useClosedOffloadCostCorrection } from "./useClosedOffloadCostCorrection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog } from "@/i18n/catalog/offload-detail";

export function ClosedOffloadCostCorrection({ offload }: { offload: OffloadDetailData }) {
  const { t } = useModuleTranslation(offloadDetailCatalog);
  const { data, open, setOpen, form, stock, m, startReview } = useClosedOffloadCostCorrection(offload);
  if (!offload.managementCostCorrection?.charges.length && !open) return null;
  if (!data) return null;
  return (
    <>
      <Button variant="outline" onClick={startReview}>
        {uiLabel("correctLockedLandedCost")}
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        form={form}
        title={t("offload-detail.correctLandedCost", { containerNumber: offload.containerNumber })}
        description={t("offload-detail.originalOffload")}
        submit={{ label: t("offload-detail.postCorrection") }}
        pending={m.isPending}
        onSubmit={async (values) => {
          if (
            await confirmAction({
              title: t("offload-detail.postCorrection"),
              description: t("offload-detail.postThisLandedCost"),
            })
          )
            m.mutate(values);
        }}
      >
        <ClosedOffloadCostCorrectionFields form={form} data={data} stock={stock} />
        <FormTextareaField control={form.control} name="reason" label={t("offload-detail.reasonAllocation")} required />
        <FormCheckboxField control={form.control} name="reviewed" label={t("offload-detail.iVerifiedRemaining")} />
      </FormDialog>
    </>
  );
}
