import { STOCK_TRANSFER_PATHS } from "@/lib/api/stockTransferPaths";
import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { getErrorDetails } from "@shared/errorUtils";
import { API } from "@/lib/api/endpoints";
import { queryClient } from "@/lib/queryClient";
import { vouchersText } from "@/i18n/catalog/vouchers";
import type { StockTransferFormData } from "../stocktransferform/types";
import type { computeTransferRevisionDiff } from "./transferRevisionDiff";
import type { StateSetter, TransferFormServices, TransferRevision } from "./transferFormTypes";
import type { TransferRevisionsInput } from "./useTransferRevisions";

/** Saves the edited lines of a saved transfer as a revision, with a note. */
export function useSaveTransferRevision({
  source,
  stockTransferForm,
  submit,
  isPOS,
  voucherIdToEdit,
  transferRevisions,
  computeTransferRevisionItems,
  setTransferRevisionsExpanded,
}: TransferRevisionsInput & {
  transferRevisions: TransferRevision[];
  computeTransferRevisionItems: () => ReturnType<typeof computeTransferRevisionDiff>;
  setTransferRevisionsExpanded: StateSetter<boolean>;
}) {
  const { lastKnownTransferIdRef, modeApiRequest, savingTransferRevisionRef, stockTransferToEdit, toast } = source;
  const [transferRevisionDialogOpen, setTransferRevisionDialogOpen] = useState(false);
  const [transferRevisionNote, setTransferRevisionNote] = useState("");
  const [isTransferSavingRevision, setIsTransferSavingRevision] = useState(false);

  const handleTransferSaveAsRevision = () => {
    if (!voucherIdToEdit || !stockTransferToEdit?.id) return;
    setTransferRevisionDialogOpen(true);
  };

  const currentTransferId = () => stockTransferToEdit?.id ?? lastKnownTransferIdRef.current;
  const refuse = (title: string, description: string) => toast({ title, description, variant: "destructive" });

  const confirmTransferSaveAsRevision = async () => {
    const transferId = currentTransferId();
    if (!voucherIdToEdit || !transferId) {
      refuse(vouchersText("vouchers.revisionNotSaved"), vouchersText("vouchers.theSavedStockTransfer"));
      return;
    }
    const revisionItems = computeTransferRevisionItems();
    if (revisionItems.length === 0) {
      refuse(vouchersText("vouchers.noChanges"), vouchersText("vouchers.noDifferencesFoundCompared"));
      setTransferRevisionDialogOpen(false);
      return;
    }
    setIsTransferSavingRevision(true);
    savingTransferRevisionRef.current = true;
    try {
      // POS users are only allowed to submit a pending revision for review.
      // Do not submit the transfer itself first: that update endpoint is
      // intentionally restricted to non-POS users and would reject the
      // revision flow before the pending revision can be saved.
      if (!isPOS && !(await submitValidTransfer(stockTransferForm, submit))) return;
      const savedCount = await postTransferRevision(modeApiRequest, transferId, voucherIdToEdit, {
        note: transferRevisionNote.trim() || null,
        items: revisionItems,
        optional: isPOS,
      });
      setTransferRevisionNote("");
      setTransferRevisionDialogOpen(false);
      setTransferRevisionsExpanded(true);
      toast(revisionSavedMessage(savedCount ?? transferRevisions.length + 1));
    } catch (error) {
      const reason = getErrorDetails(error).optionalMessage;
      refuse(vouchersText("vouchers.revisionNotSaved"), reason || vouchersText("vouchers.theTransferWasUpdated"));
    } finally {
      savingTransferRevisionRef.current = false;
      setIsTransferSavingRevision(false);
    }
  };

  return {
    transferRevisionDialogOpen,
    setTransferRevisionDialogOpen,
    transferRevisionNote,
    setTransferRevisionNote,
    isTransferSavingRevision,
    handleTransferSaveAsRevision,
    confirmTransferSaveAsRevision,
  };
}

/** Submits the transfer itself; false when the form was not valid and nothing was sent. */
async function submitValidTransfer(
  form: UseFormReturn<StockTransferFormData>,
  submit: (data: StockTransferFormData) => Promise<void>
) {
  let submitted = false;
  await form.handleSubmit(async (data) => {
    submitted = true;
    await submit(data);
  })();
  return submitted;
}

/** Records the revision and reloads its lists; answers how many revisions there are now, if known. */
async function postTransferRevision(
  modeApiRequest: TransferFormServices["modeApiRequest"],
  transferId: number,
  voucherId: number,
  revision: { note: string | null; items: ReturnType<typeof computeTransferRevisionDiff>; optional: boolean }
) {
  const revisionsPath = STOCK_TRANSFER_PATHS.revisions(transferId);
  await modeApiRequest("POST", revisionsPath, revision);
  const listKey = [API.stockTransfers.root.path, transferId, "revisions"];
  await Promise.all([
    queryClient.refetchQueries({ queryKey: listKey }),
    queryClient.refetchQueries({ queryKey: [revisionsPath] }),
    queryClient.refetchQueries({ queryKey: [STOCK_TRANSFER_PATHS.revisionsOfVoucher(voucherId)] }),
  ]);
  return queryClient.getQueryData<TransferRevision[]>(listKey)?.length;
}

function revisionSavedMessage(nextRevNum: number) {
  return {
    title: vouchersText("vouchers.revisionSaved"),
    description: vouchersText("vouchers.revRecordedAndTransfer", { nextRevNum }),
  };
}
