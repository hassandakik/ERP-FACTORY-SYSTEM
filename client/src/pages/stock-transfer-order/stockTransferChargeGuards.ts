// While charges or a draft are pending, a charged order cannot be saved as a revision.
import { stockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import type { useToast } from "@/hooks/use-toast";
import type { ExistingStockTransfer } from "../stocktransferorder/types";
import type { StockTransferCharge } from "./stockTransferCharges";

interface RevisionWorkflows {
  handleSaveAsRevision: () => Promise<void>;
  confirmSaveAsRevision: () => Promise<void>;
}

export function stockTransferChargeGuards<W extends RevisionWorkflows>({
  draft: { charges, hasDraft },
  existingTransfer,
  toast,
  workflows,
}: {
  draft: { charges: readonly StockTransferCharge[]; hasDraft: boolean };
  existingTransfer: ExistingStockTransfer | undefined;
  toast: ReturnType<typeof useToast>["toast"];
  workflows: W;
}) {
  const hasChargedHistory = !!(existingTransfer?.chargeLifecycleStatus || existingTransfer?.chargeVoucherId);
  const pendingCharges = charges.length > 0 || hasDraft || hasChargedHistory;
  const chargedSaveBlocked =
    hasDraft ||
    (hasChargedHistory && (!existingTransfer?.chargeRevision || existingTransfer.chargeLifecycleStatus === "reversed"));
  const guardDraft = (action: () => Promise<void>) => async () => {
    if (pendingCharges) {
      toast({
        title: stockTransferChargeText("resolveDraft"),
        description: stockTransferChargeText("noRevision"),
        variant: "destructive",
      });
      return;
    }
    await action();
  };
  return {
    pendingCharges,
    chargedSaveBlocked,
    workflows: {
      ...workflows,
      handleSaveAsRevision: guardDraft(workflows.handleSaveAsRevision),
      confirmSaveAsRevision: guardDraft(workflows.confirmSaveAsRevision),
    },
  };
}
