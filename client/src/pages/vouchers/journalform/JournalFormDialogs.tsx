import { CreateAccountModal } from "@/components/vouchers/CreateAccountModal";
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
import type { useJournalFormModel } from "./useJournalFormModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

type Model = ReturnType<typeof useJournalFormModel>;

export function JournalFormDialogs({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const {
    showCreateAccountModal,
    setShowCreateAccountModal,
    setCreateAccountContext,
    selectedCompany,
    handleAccountCreated,
    modeApiRequest,
    waPendingPrompt,
    setWaPendingPrompt,
    sendWaStatementMutation,
  } = model;

  return (
    <>
      <CreateAccountModal
        open={showCreateAccountModal}
        onClose={() => {
          setShowCreateAccountModal(false);
          setCreateAccountContext(null);
        }}
        companyId={selectedCompany?.id || 0}
        onAccountCreated={handleAccountCreated}
        apiRequestFn={modeApiRequest}
      />

      <AlertDialog
        open={!!waPendingPrompt}
        onOpenChange={(open) => {
          if (!open) setWaPendingPrompt(null);
        }}
      >
        <AlertDialogContent data-testid="dialog-whatsapp-prompt">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("vouchers.sendStatementViaWhatsapp")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tNode("vouchers.aWhatsappStatementIs", { month: <strong>{waPendingPrompt?.month}</strong> })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-whatsapp-skip" onClick={() => setWaPendingPrompt(null)}>
              {t("vouchers.skipForNow")}
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="button-whatsapp-send"
              disabled={sendWaStatementMutation.isPending}
              onClick={() => waPendingPrompt && sendWaStatementMutation.mutate(waPendingPrompt)}
            >
              {sendWaStatementMutation.isPending ? t("vouchers.sending") : t("vouchers.sendNow")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
