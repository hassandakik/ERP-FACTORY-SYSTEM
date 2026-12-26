// Asks whether to send the account's monthly statement after a saved voucher; owns the
// send mutation.
import type { Dispatch, SetStateAction } from "react";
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
import { useToast } from "@/hooks/use-toast";
import type { AppMode } from "@/lib/factoryApi";
import { getApiRequest } from "@/lib/factoryApi";
import type { WhatsAppPromptState } from "@/lib/whatsapp-prompt";
import { useSendWaStatementMutation } from "../vouchersPageSupport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function VoucherWhatsAppPromptDialog({
  prompt,
  setPrompt,
  appMode,
}: {
  prompt: WhatsAppPromptState;
  setPrompt: Dispatch<SetStateAction<WhatsAppPromptState>>;
  appMode: AppMode;
}) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const { toast } = useToast();
  const sendStatement = useSendWaStatementMutation({
    appMode,
    modeApiRequest: getApiRequest(appMode),
    toast,
    setWaPendingPrompt: setPrompt,
  });
  return (
    <AlertDialog
      open={!!prompt}
      onOpenChange={(open) => {
        if (!open) setPrompt(null);
      }}
    >
      <AlertDialogContent data-testid="dialog-whatsapp-prompt">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("vouchers.sendStatementViaWhatsapp")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("vouchers.aWhatsappStatementIs", { month: <strong>{prompt?.month}</strong> })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-whatsapp-skip" onClick={() => setPrompt(null)}>
            {t("vouchers.skipForNow")}
          </AlertDialogCancel>
          <AlertDialogAction
            data-testid="button-whatsapp-send"
            disabled={sendStatement.isPending}
            onClick={() => prompt && sendStatement.mutate(prompt)}
          >
            {sendStatement.isPending ? t("vouchers.sending") : t("vouchers.sendNow")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
