// Extracted from ./EditAccountDialog.tsx
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AccountsLegacyModel } from "./useAccountsLegacyModel";

export function EditAccountDialogSection3({
  model,
  deleteLedgerMutation,
  updateLedgerMutation,
}: {
  model: { model: AccountsLegacyModel }["model"];
  deleteLedgerMutation: { model: AccountsLegacyModel }["model"]["deleteLedgerMutation"];
  updateLedgerMutation: { model: AccountsLegacyModel }["model"]["updateLedgerMutation"];
}) {
  return (
    <div className="flex justify-between gap-2 pt-1">
      <Button
        type="button"
        variant="destructive"
        size="sm"
        onClick={() => model.setShowDeleteAccountConfirm(true)}
        disabled={deleteLedgerMutation.isPending}
        data-testid="button-alter-delete"
      >
        <Trash2 className="w-3.5 h-3.5 mr-1.5" />
        Delete
      </Button>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={model.closeEditAccountDialog}
          data-testid="button-alter-cancel"
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={updateLedgerMutation.isPending} data-testid="button-alter-save">
          {updateLedgerMutation.isPending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
