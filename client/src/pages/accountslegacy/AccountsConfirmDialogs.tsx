/**
 * The two destructive confirmations on the Accounts Overview page: deleting a
 * ledger account and bulk-deleting selected statement vouchers.
 *
 * Split out of AccountsLegacy.tsx unchanged, wording and test ids included.
 */
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { AccountsLegacyModel } from "./useAccountsLegacyModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function AccountsConfirmDialogs({ model }: { model: AccountsLegacyModel }) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  const { alterSelectedAccount, selectedVoucherIds } = model;
  return (
    <>
      <AlertDialog open={model.showDeleteAccountConfirm} onOpenChange={model.setShowDeleteAccountConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tNode("accounts.delete", { name: alterSelectedAccount?.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("accounts.permanentlyDeleteLedger")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("accounts.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (alterSelectedAccount?.accountId) {
                  model.deleteLedgerMutation.mutate(alterSelectedAccount.accountId);
                }
                model.setShowDeleteAccountConfirm(false);
              }}
            >
              {t("accounts.deleteLabel")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={model.showBulkDeleteConfirm} onOpenChange={model.setShowBulkDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tNode("accounts.deleteVoucherS", { size: selectedVoucherIds.size })}</AlertDialogTitle>
            <AlertDialogDescription>{t("accounts.permanentlyDelete")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-bulk-delete">{t("accounts.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              data-testid="button-confirm-bulk-delete"
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => model.bulkDeleteMutation.mutate(Array.from(selectedVoucherIds))}
            >
              {t("accounts.deleteLabel")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
