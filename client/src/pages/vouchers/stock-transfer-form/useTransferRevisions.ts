import { loadTransferRevisions } from "@/api/stockTransfersApi";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { UseFormReturn } from "react-hook-form";
import { API } from "@/lib/api/endpoints";
import { vouchersText } from "@/i18n/catalog/vouchers";
import type { StockTransferFormData } from "../stocktransferform/types";
import { computeTransferRevisionDiff } from "./transferRevisionDiff";
import type { TransferRevision } from "./transferFormTypes";
import { usePendingTransferRevisions } from "./useTransferFormDerived";
import { useTransferRevisionApproval } from "./useTransferRevisionApproval";
import { useSaveTransferRevision } from "./useSaveTransferRevision";
import type { useStockTransferFormQueries } from "./useStockTransferFormQueries";

export interface TransferRevisionsInput {
  source: ReturnType<typeof useStockTransferFormQueries>;
  stockTransferForm: UseFormReturn<StockTransferFormData>;
  submit: (data: StockTransferFormData) => Promise<void>;
  isPOS: boolean;
  voucherIdToEdit: number | null;
}

/** The transfer's revision history, saving the edited lines as a revision, and approving pending ones. */
export function useTransferRevisions({
  source,
  stockTransferForm,
  submit,
  isPOS,
  voucherIdToEdit,
}: TransferRevisionsInput) {
  const { lastKnownTransferIdRef, locations, stockItems, stockTransferToEdit } = source;
  const [transferRevisionsExpanded, setTransferRevisionsExpanded] = useState(false);
  const [approveRevisionTarget, setApproveRevisionTarget] = useState<TransferRevision | null>(null);
  const stableTransferId = stockTransferToEdit?.id ?? lastKnownTransferIdRef.current;

  const transferRevisions = useSavedTransferRevisions(stableTransferId);
  const pendingTransferRevisions = usePendingTransferRevisions(transferRevisions);

  const approveRevisionMutation = useTransferRevisionApproval({
    ...source,
    pendingTransferRevisions,
    setApproveRevisionTarget,
    setTransferRevisionsExpanded,
    voucherIdToEdit,
  });

  const computeTransferRevisionItems = () =>
    computeTransferRevisionDiff(
      stockTransferToEdit?.items,
      stockItems,
      locations,
      stockTransferForm.getValues("entries")
    );

  const saving = useSaveTransferRevision({
    source,
    stockTransferForm,
    submit,
    isPOS,
    voucherIdToEdit,
    transferRevisions,
    computeTransferRevisionItems,
    setTransferRevisionsExpanded,
  });

  return {
    ...saving,
    stableTransferId,
    transferRevisions,
    pendingTransferRevisions,
    transferRevisionsExpanded,
    setTransferRevisionsExpanded,
    approveRevisionTarget,
    setApproveRevisionTarget,
    approveRevisionMutation,
    computeTransferRevisionItems,
  };
}

function useSavedTransferRevisions(transferId: number | null) {
  const { data: transferRevisions = [] } = useQuery<TransferRevision[]>({
    queryKey: [API.stockTransfers.root.path, transferId, "revisions"],
    queryFn: () => loadTransferRevisions(transferId, vouchersText("vouchers.failedToFetchRevisions")),
    enabled: !!transferId,
  });
  return transferRevisions;
}
