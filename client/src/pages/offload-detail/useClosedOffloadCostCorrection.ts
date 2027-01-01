import { saveErrorToast } from "@/lib/saveErrorToast";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useState } from "react";
import { z } from "zod";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { OffloadDetailData } from "./OffloadDetailChargeRow";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailText, offloadDetailCatalog } from "@/i18n/catalog/offload-detail";
import { refreshLists } from "@/lib/refreshGroups";

const schema = z.object({
  voucher: z.string().min(1, { error: () => offloadDetailText("offload-detail.selectTheOriginalChargeVoucher") }),
  amount: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, { error: () => offloadDetailText("offload-detail.enterTheExactCorrectedAmount") }),
  reason: z
    .string()
    .trim()
    .min(3, { error: () => offloadDetailText("offload-detail.enterAtLeast3Characters") }),
  // A box left empty counts as none remaining.
  quantities: z.record(z.string(), z.string().optional()),
  reviewed: z
    .boolean()
    .refine((v) => v, { error: () => offloadDetailText("offload-detail.confirmTheVerifiedQuantities") }),
});
type Values = z.infer<typeof schema>;
const empty: Values = { voucher: "", amount: "", reason: "", quantities: {}, reviewed: false };

type CorrectionData = OffloadDetailData["managementCostCorrection"];
type CorrectionStock = NonNullable<CorrectionData>["stock"];

function buildCorrectionBody(data: CorrectionData, stock: CorrectionStock, values: Values) {
  const selected = data?.charges.find((c) => String(c.id) === values.voucher);
  if (!selected) throw Error(offloadDetailText("offload-detail.selectTheOriginalCharge"));
  return {
    managementCostCorrection: {
      voucherId: selected.id,
      newAmount: values.amount,
      expectedRevision: selected.revision,
      reason: values.reason,
      allocations: stock.map((r) => ({
        stockItemId: r.stockItemId,
        locationId: r.locationId,
        quantity: values.quantities[r.stockItemId + "_" + r.locationId] || "0",
      })),
    },
  };
}

/** Snapshot, form and posting mutation for correcting a locked offload's landed cost. */
export function useClosedOffloadCostCorrection(offload: OffloadDetailData) {
  const { t } = useModuleTranslation(offloadDetailCatalog);
  const [snapshot, setSnapshot] = useState<CorrectionData>();
  const data = snapshot ?? offload.managementCostCorrection;
  const [open, setOpen] = useState(false);
  const form = useFormDialogForm(schema, empty);
  const { toast } = useToast();
  const stock = data?.stock.filter((r) => r.locationId != null) ?? [];
  const m = useRecordChangeMutation({
    mutationFn: async (values: Values) => {
      const body = buildCorrectionBody(data, stock, values);
      const r = await apiRequest("POST", API.offloads.root.path + "/" + offload.id + "/toggle-optional", body);
      return r.json();
    },
    onSuccess: (r) => {
      setOpen(false);
      refreshLists([{}]);
      toast({
        title: r.changed ? t("offload-detail.landedCostCorrection") : t("offload-detail.noCostChange"),
        description: r.changed
          ? t("offload-detail.stockUsdSoldCost", { stockDelta: r.stockDelta, soldDelta: r.soldDelta })
          : t("offload-detail.noVoucherCreated"),
      });
    },
    onError: saveErrorToast(toast, { title: t("offload-detail.costCorrectionFailed") }),
  });
  const startReview = () => {
    setSnapshot(offload.managementCostCorrection);
    form.reset(empty);
    setOpen(true);
  };
  return { data, open, setOpen, form, stock, m, startReview };
}

export type ClosedOffloadCostCorrectionState = ReturnType<typeof useClosedOffloadCostCorrection>;
