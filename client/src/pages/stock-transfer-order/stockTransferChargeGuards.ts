// While charges or a draft are pending, a charged order cannot be saved as a revision.
import { stockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import type { useToast } from "@/hooks/use-toast";
import type { ExistingStockTransfer } from "./types";
import type { StockTransferCharge } from "./stockTransferCharges";

export function matchesSavedDraft(
  transfer: ExistingStockTransfer | undefined,
  charges: readonly StockTransferCharge[]
) {
  return (
    transfer?.chargeLifecycleStatus === "draft" && !transfer.chargeVoucherId && matchesSavedCharges(transfer, charges)
  );
}

export function matchesSavedCharges(transfer: ExistingStockTransfer, charges: readonly StockTransferCharge[]) {
  const saved = transfer.charges;
  if (!transfer.chargeRevision || !saved?.length || saved.length !== charges.length) return false;
  return charges.every((row, i) => {
    const original = saved[i];
    return (
      original &&
      row.description === original.description &&
      row.currency === original.currency &&
      row.amount === original.amount &&
      row.fxRateToUsd === original.fxRateToUsd &&
      row.debitAccountId === String(original.debitAccountId) &&
      row.creditAccountId === String(original.creditAccountId)
    );
  });
}

interface RevisionWorkflows {
  handleSaveAsRevision: () => Promise<void>;
  confirmSaveAsRevision: (note: string) => Promise<void>;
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
  const pendingCharges =
    hasDraft || ((charges.length > 0 || hasChargedHistory) && !matchesSavedDraft(existingTransfer, charges));
  const chargedSaveBlocked = hasDraft || (hasChargedHistory && !existingTransfer?.chargeRevision);
  const guardDraft =
    <A extends unknown[]>(action: (...args: A) => Promise<void>) =>
    async (...args: A) => {
      if (pendingCharges) {
        toast({
          title: stockTransferChargeText("resolveDraft"),
          description: stockTransferChargeText("noRevision"),
          variant: "destructive",
        });
        return;
      }
      await action(...args);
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
