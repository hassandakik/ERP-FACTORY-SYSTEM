import { STOCK_TRANSFER_PATHS } from "@/lib/api/stockTransferPaths";
import type { MutableRefObject } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import type { StateSetter, TransferFormServices, TransferRevision } from "./transferFormTypes";
import { refreshLists } from "@/lib/refreshGroups";

export interface TransferRevisionApprovalInput extends Pick<TransferFormServices, "modeApiRequest"> {
  hydratedVoucherIdRef: MutableRefObject<number | null>;
  lastKnownTransferIdRef: MutableRefObject<number | null>;
  pendingTransferRevisions: readonly TransferRevision[];
  setApproveRevisionTarget: StateSetter<TransferRevision | null>;
  setTransferRevisionsExpanded: StateSetter<boolean>;
  voucherIdToEdit: number | null;
}

/** Approves the pending revisions, then reloads the transfer the form is showing. */
export function useTransferRevisionApproval({
  hydratedVoucherIdRef,
  lastKnownTransferIdRef,
  modeApiRequest,
  pendingTransferRevisions,
  setApproveRevisionTarget,
  setTransferRevisionsExpanded,
  voucherIdToEdit,
}: TransferRevisionApprovalInput) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const applied = pendingTransferRevisions.length;
  return useSaveAction({
    mutationFn: async (revisionId: number) => {
      return modeApiRequest("POST", STOCK_TRANSFER_PATHS.approveRevision(revisionId), {});
    },
    invalidate: [[API.vouchers.root.path, voucherIdToEdit]],
    // The form is refilled when the new lines arrive; its header must be as new as they are.
    waitForRefresh: true,
    success: {
      title: applied > 1 ? t("vouchers.revisionsApproved", { applied }) : t("vouchers.revisionApproved"),
      description: t("vouchers.quantitiesHaveBeenUpdated"),
    },
    onSaved: () => {
      setApproveRevisionTarget(null);
      setTransferRevisionsExpanded(true);
      hydratedVoucherIdRef.current = null;
      refreshLists([
        [API.stockTransfers.root.path, lastKnownTransferIdRef.current, "revisions"],
        [API.stockTransfers.root.path, voucherIdToEdit],
        [API.stockTransfers.list.path],
      ]);
    },
    errorTitle: t("vouchers.approvalFailed"),
  });
}
