// Extracted from ./ProductionBonusCheckoutPanel.tsx; single explicit confirmation.
import type { Dispatch, SetStateAction } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";

import type { PaymentRow } from "@/pages/factory/productiontargets/ProductionBonusCheckoutPanelSummarizeByWorker";
import type { useProductionBonusCheckoutPanelState } from "./useProductionBonusCheckoutPanelState";

type PanelState = ReturnType<typeof useProductionBonusCheckoutPanelState>;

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
  return (
    <ConfirmDialog
      open={Boolean(reverse)}
      onOpenChange={(open) => {
        if (!open && !reverseMutation.isPending) setReverse(null);
      }}
      title={t("reverseTitle")}
      description={t("reverseHint")}
      onConfirm={async () => {
        if (reverse) await reverseMutation.mutateAsync("Production bonus payment reversal confirmed by the operator");
      }}
      loading={reverseMutation.isPending}
      confirmDisabled={!reverse}
      tone="destructive"
      confirmText={t("confirmReverse")}
      cancelText={t("cancel")}
    />
  );
}
