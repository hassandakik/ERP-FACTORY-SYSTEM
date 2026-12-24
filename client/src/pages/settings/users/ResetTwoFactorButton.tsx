import { useState } from "react";
import { ShieldOff } from "lucide-react";
import { getErrorDetails } from "@shared/errorUtils";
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
import { Button } from "@/components/ui/button";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { usePasswordConfirmedAction } from "@/hooks/use-password-confirmed-action";
import { useToast } from "@/hooks/use-toast";
import { translateTwoFactorSettings } from "@/i18n/twoFactorSettingsTranslations";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";

/**
 * Settings -> Users drawer: removes another user's authenticator app and
 * recovery codes when they lost their phone. The server checks the admin may
 * manage that user, asks for a fresh password and raises an account alert.
 */
export function ResetTwoFactorButton({ userId, username }: { userId: string; username: string }) {
  const language = useApplicationLanguageCode();
  const t = (key: Parameters<typeof translateTwoFactorSettings>[0], values?: Record<string, string>) =>
    translateTwoFactorSettings(key, language, values);
  const { toast } = useToast();
  const { requestPasswordConfirmation, PasswordConfirmationDialog } = usePasswordConfirmedAction();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);

  const reset = async () => {
    setPending(true);
    try {
      await apiRequest("DELETE", `${API.auth.adminUsers.path}/${encodeURIComponent(userId)}/two-factor`);
      toast({ description: t("adminResetDone") });
    } catch (error) {
      const { code, optionalMessage } = getErrorDetails(error);
      if (code === "SESSION_PASSWORD_CONFIRMATION_REQUIRED") {
        requestPasswordConfirmation(() => void reset(), t("adminReset"));
      } else if (code === "TWO_FACTOR_NOT_ENROLLED") {
        toast({ description: t("adminResetNotEnrolled") });
      } else {
        toast({ description: optionalMessage ?? t("failed"), variant: "destructive" });
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="gap-2"
        onClick={() => setConfirming(true)}
        disabled={pending}
        data-testid="button-reset-two-factor"
      >
        <ShieldOff className="h-3.5 w-3.5" />
        {t("adminReset")}
      </Button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("adminResetTitle", { name: username })}</AlertDialogTitle>
            <AlertDialogDescription>{t("adminResetBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-reset-two-factor">{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirming(false);
                void reset();
              }}
              data-testid="button-confirm-reset-two-factor"
            >
              {t("adminReset")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {PasswordConfirmationDialog}
    </>
  );
}
