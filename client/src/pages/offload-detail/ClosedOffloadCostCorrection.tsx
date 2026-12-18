import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormCheckboxField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { confirmAction } from "@/components/ConfirmHost";
import type { OffloadDetailData } from "./OffloadDetailChargeRow";
import { ClosedOffloadCostCorrectionFields } from "./ClosedOffloadCostCorrectionFields";
import { useClosedOffloadCostCorrection } from "./useClosedOffloadCostCorrection";

export function ClosedOffloadCostCorrection({ offload }: { offload: OffloadDetailData }) {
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
        title={`Correct landed cost — ${offload.containerNumber}`}
        description="Original offload and accounting entries remain unchanged. Enter the corrected charge and verify the units from this container that remain in each location. The balance is treated as sold cost; never enter an estimated allocation."
        submitLabel="Post correction"
        pending={m.isPending}
        onSubmit={async (values) => {
          if (
            await confirmAction({
              title: "Post correction",
              description: "Post this landed cost correction in the current period?",
            })
          )
            m.mutate(values);
        }}
      >
        <ClosedOffloadCostCorrectionFields form={form} data={data} stock={stock} />
        <FormTextareaField control={form.control} name="reason" label="Reason and allocation evidence" required />
        <FormCheckboxField
          control={form.control}
          name="reviewed"
          label="I have verified the remaining quantities across all locations and the actual charge difference. Unallocated units have been sold or consumed."
        />
      </FormDialog>
    </>
  );
}
