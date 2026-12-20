// The per-company local draft of a Stock Transfer Order and its charges.
import { useState } from "react";
import type { StockTransferCharge } from "./stockTransferCharges";
import { DRAFT_KEY, hasRestorableStockTransferDraft, stockTransferDraftKey } from "../stocktransferorder/utils";

export function useStockTransferDraftState(companyId: number | null | undefined, editVoucherId: number | null) {
  const [autosaveStatus, setAutosaveStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const draftKey = stockTransferDraftKey(companyId, editVoucherId);
  const [charges, setCharges] = useState<StockTransferCharge[]>([]);
  const [hasDraft, setHasDraft] = useState(() => {
    try {
      if (!draftKey) return false;
      const legacy = editVoucherId === null ? localStorage.getItem(DRAFT_KEY) : null;
      return hasRestorableStockTransferDraft(localStorage.getItem(draftKey) ?? legacy);
    } catch {
      return false;
    }
  });
  return { charges, setCharges, draftKey, autosaveStatus, setAutosaveStatus, hasDraft, setHasDraft };
}
