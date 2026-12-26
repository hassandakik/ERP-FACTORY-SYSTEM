import { STOCK_TRANSFER_PATHS } from "@/lib/api/stockTransferPaths";
import type { MutableRefObject } from "react";
import { useMutation } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import { queryClient } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import type { StateSetter, TransferFormServices, TransferRevision } from "./transferFormTypes";
import { saveErrorToast } from "@/lib/saveErrorToast";

export interface TransferRevisionApprovalInput extends TransferFormServices {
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
  toast,
  voucherIdToEdit,
}: TransferRevisionApprovalInput) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return useMutation({
    mutationFn: async (revisionId: number) => {
      return modeApiRequest("POST", STOCK_TRANSFER_PATHS.approveRevision(revisionId), {});
    },
    onSuccess: async () => {
      const applied = pendingTransferRevisions.length;
      toast({
        title: applied > 1 ? t("vouchers.revisionsApproved", { applied }) : t("vouchers.revisionApproved"),
        description: t("vouchers.quantitiesHaveBeenUpdated"),
      });
      setApproveRevisionTarget(null);
      setTransferRevisionsExpanded(true);
      // The form is refilled when the new lines arrive; its header must be as new as they are.
      await queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path, voucherIdToEdit] });
      hydratedVoucherIdRef.current = null;
      void queryClient.invalidateQueries({
        queryKey: [API.stockTransfers.root.path, lastKnownTransferIdRef.current, "revisions"],
      });
      void queryClient.invalidateQueries({ queryKey: [API.stockTransfers.root.path, voucherIdToEdit] });
      void queryClient.invalidateQueries({ queryKey: [API.stockTransfers.list.path] });
    },
    onError: saveErrorToast(toast, { title: t("vouchers.approvalFailed") }),
  });
}
