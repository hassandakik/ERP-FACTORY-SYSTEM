// Extracted from ./EditAccountDialog.tsx
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AccountsLegacyModel } from "./useAccountsLegacyModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function EditAccountDialogActions({
  model,
  deleteLedgerMutation,
  updateLedgerMutation,
}: {
  model: { model: AccountsLegacyModel }["model"];
  deleteLedgerMutation: { model: AccountsLegacyModel }["model"]["deleteLedgerMutation"];
  updateLedgerMutation: { model: AccountsLegacyModel }["model"]["updateLedgerMutation"];
}) {
  const { t } = useModuleTranslation(accountsCatalog);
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
        <Trash2 className="w-3.5 h-3.5 me-1.5" />
        {t("accounts.deleteLabel")}
      </Button>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={model.closeEditAccountDialog}
          data-testid="button-alter-cancel"
        >
          {t("accounts.cancel")}
        </Button>
        <Button
          type="submit"
          size="sm"
          isLoading={updateLedgerMutation.isPending && t("accounts.saving")}
          data-testid="button-alter-save"
        >
          {t("accounts.save")}
        </Button>
      </div>
    </div>
  );
}
