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

export function VoucherWhatsAppPromptDialog({
  prompt,
  setPrompt,
  appMode,
}: {
  prompt: WhatsAppPromptState;
  setPrompt: Dispatch<SetStateAction<WhatsAppPromptState>>;
  appMode: AppMode;
}) {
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
          <AlertDialogTitle>Send Statement via WhatsApp?</AlertDialogTitle>
          <AlertDialogDescription>
            A WhatsApp statement is configured for this account. Would you like to send the{" "}
            <strong>{prompt?.month}</strong> statement now, or skip and send it manually later?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-whatsapp-skip" onClick={() => setPrompt(null)}>
            Skip for Now
          </AlertDialogCancel>
          <AlertDialogAction
            data-testid="button-whatsapp-send"
            disabled={sendStatement.isPending}
            onClick={() => prompt && sendStatement.mutate(prompt)}
          >
            {sendStatement.isPending ? "Sending..." : "Send Now"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
